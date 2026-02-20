"""Fire risk prediction API: from dataset model (xlsx/CSV-trained RF) or from image (CNN .pth)."""

from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile
from motor.motor_asyncio import AsyncIOMotorDatabase

from detection.schemas import FirePrediction, FireHotspot, FireRiskLevel, Location
from detection.wildfire_predictor import predict_from_image

try:
    from detection.fire_risk_predictor import (
        build_features,
        is_model_available as is_dataset_model_available,
        predict_fire_risk,
    )
except Exception:
    is_dataset_model_available = lambda: False
    build_features = None
    predict_fire_risk = None

router = APIRouter(prefix="/api/fire", tags=["Fire Prediction"])

FIRE_HOTSPOTS_COLLECTION = "fire_hotspots"


def get_db(request: Request) -> AsyncIOMotorDatabase:
    db = getattr(request.app.state, "db", None)
    if db is None:
        raise HTTPException(status_code=503, detail="Database not available")
    return db


RECOMMENDATIONS = {
    "Low": "Conditions are favorable. Continue routine monitoring.",
    "Medium": "Elevated risk detected. Increase patrol frequency and ensure firefighting equipment is ready.",
    "High": "High fire risk! Alert fire response teams and prepare for potential evacuation.",
    "Critical": "CRITICAL ALERT! Immediate action required. Activate all emergency protocols and notify authorities.",
}


def _probability_to_risk_level(probability: float) -> FireRiskLevel:
    if probability >= 0.75:
        return "Critical"
    if probability >= 0.5:
        return "High"
    if probability >= 0.3:
        return "Medium"
    return "Low"


def _make_forecast(base_prob: float) -> list[dict]:
    """7-day forecast: slight variation around base probability."""
    import random
    forecast = []
    p = base_prob
    for day in range(1, 8):
        p = max(0.05, min(0.95, p + (random.random() - 0.5) * 0.08))
        forecast.append({"day": day, "probability": round(p, 4)})
    return forecast


async def _save_hotspot(db: AsyncIOMotorDatabase, prediction: FirePrediction) -> str:
    """Persist a fire prediction as a hotspot; return its id."""
    now = datetime.now(timezone.utc).isoformat()
    doc = {
        "location": prediction.location.model_dump(),
        "riskLevel": prediction.riskLevel,
        "probability": prediction.probability,
        "timestamp": now,
    }
    result = await db[FIRE_HOTSPOTS_COLLECTION].insert_one(doc)
    return str(result.inserted_id)


@router.get("/hotspots", response_model=dict)
async def list_fire_hotspots(
    db: Annotated[AsyncIOMotorDatabase, Depends(get_db)],
    riskLevel: Annotated[str | None, Query(description="Filter by risk: Low, Medium, High, Critical")] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    """List saved fire hotspots (from predictions)."""
    filter_query: dict = {}
    if riskLevel and riskLevel in ("Low", "Medium", "High", "Critical"):
        filter_query["riskLevel"] = riskLevel
    cursor = db[FIRE_HOTSPOTS_COLLECTION].find(filter_query).sort("timestamp", -1).skip(offset).limit(limit)
    total = await db[FIRE_HOTSPOTS_COLLECTION].count_documents(filter_query)
    items = []
    async for doc in cursor:
        doc["id"] = str(doc.pop("_id"))
        items.append(FireHotspot(**doc))
    return {"items": [h.model_dump() for h in items], "total": total}


@router.post("/predict", response_model=FirePrediction)
async def predict_fire_from_params(
    db: Annotated[AsyncIOMotorDatabase, Depends(get_db)],
    latitude: Annotated[float, Form()],
    longitude: Annotated[float, Form()],
    temperature: Annotated[float, Form()],
    humidity: Annotated[float, Form()],
    windSpeed: Annotated[float, Form()],
    ndvi: Annotated[float, Form()],
    month: Annotated[str, Form()],
    location_name: Annotated[str | None, Form()] = None,
    # Optional params matching firepredf.ipynb / xlsx dataset (defaults used if omitted)
    landcover: Annotated[int | None, Form()] = None,
    precip_mm: Annotated[float | None, Form()] = None,
    drought_index: Annotated[float | None, Form()] = None,
    distance_to_road_km: Annotated[float | None, Form()] = None,
    elevation_m: Annotated[float | None, Form()] = None,
    slope_deg: Annotated[float | None, Form()] = None,
    human_activity_idx: Annotated[float | None, Form()] = None,
    previous_fire: Annotated[int | None, Form()] = None,
    fire_probability_input: Annotated[float | None, Form()] = None,
):
    """
    Predict fire risk from environmental conditions.

    Uses the dataset-trained model (fire_model.joblib + fire_scaler.joblib from firepredf.ipynb)
    when available; otherwise falls back to rule-based logic.
    Frontend sends: latitude, longitude, temperature, humidity, windSpeed (km/h), ndvi, month.
    Optional: landcover, precip_mm, drought_index, distance_to_road_km, elevation_m, slope_deg,
    human_activity_idx, previous_fire, fire_probability_input (dataset feature).
    """
    location = Location(
        lat=latitude,
        lon=longitude,
        name=location_name or f"Location {latitude:.2f}, {longitude:.2f}",
    )

    # ── Rule-based score (physics-based, always runs) ──────────────────────────
    rule_score = 0.0

    # Temperature contribution (0–40 pts)
    if temperature > 40:
        rule_score += 40
    elif temperature > 35:
        rule_score += 30
    elif temperature > 30:
        rule_score += 20
    elif temperature > 25:
        rule_score += 10

    # Humidity contribution (0–35 pts) — inverse: low humidity = high risk
    if humidity < 20:
        rule_score += 35
    elif humidity < 35:
        rule_score += 25
    elif humidity < 50:
        rule_score += 15
    elif humidity < 70:
        rule_score += 5

    # Wind speed contribution (0–20 pts)
    if windSpeed > 40:
        rule_score += 20
    elif windSpeed > 25:
        rule_score += 12
    elif windSpeed > 15:
        rule_score += 6

    # NDVI contribution (0–10 pts) — low NDVI = dry vegetation = higher risk
    if ndvi < 0.2:
        rule_score += 10
    elif ndvi < 0.4:
        rule_score += 5

    # Month contribution — fire season (Feb–May) in India
    from detection.fire_risk_predictor import _month_name_to_int
    month_int = _month_name_to_int(month) if isinstance(month, str) else int(month)
    if month_int in (2, 3, 4, 5):      # peak fire season
        rule_score += 10
    elif month_int in (6, 7, 8, 9):    # monsoon — very low risk
        rule_score -= 15

    rule_score = max(0.0, min(100.0, rule_score))
    rule_prob = rule_score / 100.0  # 0–1

    # ── ML model (when available) ───────────────────────────────────────────────
    ml_prob: float | None = None
    if is_dataset_model_available() and build_features is not None and predict_fire_risk is not None:
        try:
            features = build_features(
                latitude=latitude,
                longitude=longitude,
                temperature=temperature,
                humidity=humidity,
                windSpeed=windSpeed,
                ndvi=ndvi,
                month=month,
                landcover=landcover if landcover is not None else 1,
                precip_mm=precip_mm if precip_mm is not None else 0.0,
                drought_index=drought_index if drought_index is not None else 0.3,
                distance_to_road_km=distance_to_road_km if distance_to_road_km is not None else 5.0,
                elevation_m=elevation_m if elevation_m is not None else 200.0,
                slope_deg=slope_deg if slope_deg is not None else 5.0,
                human_activity_idx=human_activity_idx if human_activity_idx is not None else 0.3,
                previous_fire=previous_fire if previous_fire is not None else 0,
                fire_probability=fire_probability_input,  # None → auto-derived from conditions
            )
            _, ml_prob = predict_fire_risk(features)
        except Exception as e:
            import logging
            logging.getLogger(__name__).warning("Dataset fire model failed, using rule-based only: %s", e)

    # ── Calibrated blend ────────────────────────────────────────────────────────
    # Weight: 60% rule-based (physics), 40% ML (if available).
    # This prevents a biased ML model from overriding clearly safe/dangerous conditions.
    if ml_prob is not None:
        probability = round(0.60 * rule_prob + 0.40 * ml_prob, 4)
    else:
        probability = round(rule_prob, 4)

    risk_level = _probability_to_risk_level(probability)
    forecast = _make_forecast(probability)
    result = FirePrediction(
        riskLevel=risk_level,
        probability=probability,
        forecast=forecast,
        recommendations=RECOMMENDATIONS[risk_level],
        location=location,
    )
    await _save_hotspot(db, result)
    return result



@router.post("/predict-image", response_model=FirePrediction)
async def predict_fire_from_image(
    db: Annotated[AsyncIOMotorDatabase, Depends(get_db)],
    image: Annotated[UploadFile, File(description="Forest/satellite image to classify")],
    latitude: Annotated[float | None, Form()] = None,
    longitude: Annotated[float | None, Form()] = None,
    location_name: Annotated[str | None, Form()] = None,
):
    """Predict wildfire risk from an image using the CNN model (WildfirePrediction.pth)."""
    location = Location(
        lat=latitude if latitude is not None else 0.0,
        lon=longitude if longitude is not None else 0.0,
        name=location_name or "Unknown",
    )

    contents = await image.read()
    has_risk, probability = predict_from_image(image=contents)

    risk_level = _probability_to_risk_level(probability)
    forecast = _make_forecast(probability)
    result = FirePrediction(
        riskLevel=risk_level,
        probability=probability,
        forecast=forecast,
        recommendations=RECOMMENDATIONS[risk_level],
        location=location,
    )
    await _save_hotspot(db, result)
    return result
