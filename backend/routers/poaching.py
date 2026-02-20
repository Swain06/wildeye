"""Poaching detection API: analyze image with YOLO, list/update alerts in MongoDB."""

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import ReturnDocument

from pydantic import BaseModel

from detection.poaching_detector import run_poaching_detection
from detection.schemas import Location, PoachingAlert, PoachingStatus

router = APIRouter(prefix="/api/poaching", tags=["Poaching Detection"])

COLLECTION = "poaching_alerts"


def get_db(request: Request) -> AsyncIOMotorDatabase:
    db = getattr(request.app.state, "db", None)
    if db is None:
        raise HTTPException(status_code=503, detail="Database not available")
    return db


@router.post("/analyze", response_model=PoachingAlert)
async def analyze_poaching(
    db: Annotated[AsyncIOMotorDatabase, Depends(get_db)],
    image: Annotated[UploadFile, File(description="Surveillance / camera trap image")],
    location_name: Annotated[str | None, Form()] = None,
    lat: Annotated[float | None, Form()] = None,
    lon: Annotated[float | None, Form()] = None,
    confidence: Annotated[float | None, Form()] = None,
):
    """Upload an image, run poaching detection (YOLO), save alert to MongoDB, return result."""
    location = Location(
        lat=lat if lat is not None else 0.0,
        lon=lon if lon is not None else 0.0,
        name=location_name or "Unknown",
    )
    # YOLO detection threshold: use 0.25 (same as Colab) so we get all detections.
    # Form "confidence" is the alert threshold (e.g. 75%) — only treat as "alert sent" when max_conf >= that.
    yolo_conf = 0.25
    alert_threshold_pct = confidence if confidence is not None else 0.0
    contents = await image.read()

    detected_objects, max_conf_pct = run_poaching_detection(
        image=contents,
        confidence=yolo_conf,
    )

    is_suspicious = len(detected_objects) > 0
    # Only mark "alert sent" if confidence meets the user's threshold (e.g. 75%)
    alert_sent = is_suspicious and (alert_threshold_pct <= 0 or max_conf_pct >= alert_threshold_pct)
    now_iso = datetime.utcnow().isoformat() + "Z"
    alert_id = f"PA-{datetime.utcnow().strftime('%Y%m%d%H%M%S')}"

    alert = PoachingAlert(
        id=alert_id,
        isSuspicious=is_suspicious,
        confidence=max_conf_pct if is_suspicious else 0.0,
        alertSent=alert_sent,
        detectedObjects=detected_objects,
        status="Pending",
        timestamp=now_iso,
        location=location,
        imageUrl=None,
    )

    doc = alert.model_dump()
    await db[COLLECTION].insert_one(doc)
    return alert


@router.get("/alerts", response_model=dict)
async def list_poaching_alerts(
    db: Annotated[AsyncIOMotorDatabase, Depends(get_db)],
    status: Annotated[str | None, Query(description="Filter by status; 'All' or omit for no filter")] = None,
    search: Annotated[str | None, Query(description="Search in alert ID and location name")] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    """List poaching alerts with optional status and text search, paginated."""
    filter_query: dict = {}
    if status and status != "All":
        filter_query["status"] = status
    if search and search.strip():
        strip = search.strip()
        filter_query["$or"] = [
            {"id": {"$regex": strip, "$options": "i"}},
            {"location.name": {"$regex": strip, "$options": "i"}},
        ]

    cursor = db[COLLECTION].find(filter_query).sort("timestamp", -1).skip(offset).limit(limit)
    total = await db[COLLECTION].count_documents(filter_query)
    items = []
    async for doc in cursor:
        doc.pop("_id", None)
        items.append(PoachingAlert(**doc))

    return {"items": items, "total": total}


class UpdateAlertStatusBody(BaseModel):
    status: PoachingStatus


@router.patch("/alerts/{alert_id}", response_model=PoachingAlert)
async def update_poaching_alert_status(
    db: Annotated[AsyncIOMotorDatabase, Depends(get_db)],
    alert_id: str,
    body: UpdateAlertStatusBody,
):
    """Update a poaching alert's status (e.g. Pending → Reviewed, Confirmed, False Positive)."""
    result = await db[COLLECTION].find_one_and_update(
        {"id": alert_id},
        {"$set": {"status": body.status}},
        return_document=ReturnDocument.AFTER,
    )
    if not result:
        raise HTTPException(status_code=404, detail="Alert not found")
    result.pop("_id", None)
    return PoachingAlert(**result)
