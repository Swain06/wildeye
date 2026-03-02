"""Poaching detection API: upload image, run YOLO poaching model, list/manage alerts."""

import logging
import threading
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile
from motor.motor_asyncio import AsyncIOMotorDatabase

from detection.poaching_detector import run_poaching_detection, is_model_available
from detection.notification_service import send_poaching_alert_email
from detection.schemas import Location, PoachingAlert, PoachingStatus

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/poaching", tags=["Poaching Detection"])

COLLECTION = "poaching_alerts"

# Always run YOLO at this threshold — low so we catch everything.
# The frontend's "confidence threshold" only controls when isSuspicious=True.
YOLO_DETECTION_CONF = 0.10


def get_db(request: Request) -> AsyncIOMotorDatabase:
    db = getattr(request.app.state, "db", None)
    if db is None:
        raise HTTPException(status_code=503, detail="Database not available")
    return db


@router.get("/model-info")
async def get_model_info():
    """Return info about the loaded poaching detection model (debug endpoint)."""
    from detection.poaching_detector import get_model, is_model_available
    if not is_model_available():
        return {"error": "Model not found"}
    try:
        model = get_model()
        return {
            "task": model.task,
            "num_classes": len(model.names),
            "class_names": model.names,
        }
    except Exception as e:
        return {"error": str(e)}


@router.post("/analyze", response_model=PoachingAlert)
async def create_poaching_analysis(
    db: Annotated[AsyncIOMotorDatabase, Depends(get_db)],
    image: Annotated[UploadFile, File(description="Surveillance image")],
    location_name: Annotated[str | None, Form()] = None,
    lat: Annotated[float | None, Form()] = None,
    lon: Annotated[float | None, Form()] = None,
    confidence: Annotated[float | None, Form()] = None,
):
    """Upload an image, run poaching detection (YOLO), save alert to MongoDB, return result."""
    if not is_model_available():
        raise HTTPException(
            status_code=503,
            detail="Poaching detection model not found. Place PoachingDetection.pt in backend/trained_models/",
        )

    location = Location(
        lat=lat if lat is not None else 0.0,
        lon=lon if lon is not None else 0.0,
        name=location_name or "Unknown",
    )
    contents = await image.read()
    image_filename = image.filename or "captured_image.jpg"

    # Always run YOLO at a low threshold to catch all objects
    detected_objects, max_conf = run_poaching_detection(
        image=contents,
        confidence=YOLO_DETECTION_CONF,
    )

    logger.info("Poaching analysis: detected=%s, max_conf=%.1f%%", detected_objects, max_conf)

    now = datetime.now(timezone.utc)
    is_suspicious = len(detected_objects) > 0

    alert = PoachingAlert(
        id=f"POA-{now.strftime('%Y%m%d%H%M%S')}-{hash(now.isoformat()) % 10000:04d}",
        isSuspicious=is_suspicious,
        confidence=max_conf,
        alertSent=False,
        detectedObjects=detected_objects,
        status="Pending",
        timestamp=now.isoformat().replace("+00:00", "Z"),
        location=location,
        imageUrl=None,
    )

    await db[COLLECTION].insert_one(alert.model_dump())

    # Send email notification in background if suspicious
    if is_suspicious:
        alert_dict = alert.model_dump()
        _image_bytes = contents          # captured image to attach
        _image_filename = image_filename

        def _send_email():
            sent = send_poaching_alert_email(
                alert_dict,
                image_bytes=_image_bytes,
                image_filename=_image_filename,
            )
            if sent:
                # Mark alertSent=True in DB (fire-and-forget)
                import asyncio
                from motor.motor_asyncio import AsyncIOMotorClient
                from config import settings as _s

                async def _update():
                    client = AsyncIOMotorClient(_s.MONGODB_URI)
                    _db = client[_s.MONGODB_DB]
                    await _db[COLLECTION].update_one(
                        {"id": alert_dict["id"]},
                        {"$set": {"alertSent": True}},
                    )
                    client.close()

                asyncio.run(_update())

        threading.Thread(target=_send_email, daemon=True).start()
        logger.info("Email notification queued for alert %s (image_attached=%s)", alert.id, bool(contents))

    return alert


@router.get("/alerts", response_model=dict)
async def list_poaching_alerts(
    db: Annotated[AsyncIOMotorDatabase, Depends(get_db)],
    status: Annotated[str | None, Query(description="Filter by status")] = None,
    search: Annotated[str | None, Query(description="Search in location name or detected objects")] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    """List poaching alerts with optional status and text search, paginated."""
    filter_query: dict = {}
    if status and status.strip():
        filter_query["status"] = status.strip()
    if search and search.strip():
        s = search.strip()
        filter_query["$or"] = [
            {"location.name": {"$regex": s, "$options": "i"}},
            {"detectedObjects": {"$regex": s, "$options": "i"}},
        ]

    cursor = db[COLLECTION].find(filter_query).sort("timestamp", -1).skip(offset).limit(limit)
    total = await db[COLLECTION].count_documents(filter_query)
    items = []
    async for doc in cursor:
        doc.pop("_id", None)
        items.append(PoachingAlert(**doc))

    return {"items": items, "total": total}


@router.patch("/alerts/{alert_id}", response_model=PoachingAlert)
async def update_poaching_alert_status(
    db: Annotated[AsyncIOMotorDatabase, Depends(get_db)],
    alert_id: str,
    body: dict,
):
    """Update the status of a poaching alert."""
    new_status = body.get("status")
    valid_statuses = ["Pending", "Reviewed", "Confirmed", "False Positive"]
    if new_status not in valid_statuses:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status. Must be one of: {valid_statuses}",
        )

    result = await db[COLLECTION].find_one_and_update(
        {"id": alert_id},
        {"$set": {"status": new_status}},
        return_document=True,
    )
    if not result:
        raise HTTPException(status_code=404, detail=f"Alert {alert_id} not found")

    result.pop("_id", None)
    return PoachingAlert(**result)
