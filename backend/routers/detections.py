"""Wildlife detection API: upload image, run YOLO, list/export history from MongoDB."""

import csv
import io
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import StreamingResponse
from motor.motor_asyncio import AsyncIOMotorDatabase

from detection import run_detection
from detection.schemas import Detection, Location, WildlifeDetectionResult

router = APIRouter(prefix="/api/detections", tags=["Wildlife Detection"])

COLLECTION = "detections"


def get_db(request: Request) -> AsyncIOMotorDatabase:
    db = getattr(request.app.state, "db", None)
    if db is None:
        raise HTTPException(status_code=503, detail="Database not available")
    return db


@router.post("", response_model=WildlifeDetectionResult)
async def create_detections(
    db: Annotated[AsyncIOMotorDatabase, Depends(get_db)],
    image: Annotated[UploadFile, File(description="Camera trap image")],
    location_name: Annotated[str | None, Form()] = None,
    lat: Annotated[float | None, Form()] = None,
    lon: Annotated[float | None, Form()] = None,
):
    """Upload an image, run wildlife detection (YOLO), save detections to MongoDB, return result."""
    location = Location(
        lat=lat if lat is not None else 0.0,
        lon=lon if lon is not None else 0.0,
        name=location_name or "Unknown",
    )
    contents = await image.read()
    result = run_detection(image=contents, location=location)

    # Persist each detection
    for det in result.detections:
        doc = det.model_dump()
        doc["bbox"] = list(doc["bbox"])  # tuple -> list for MongoDB
        await db[COLLECTION].insert_one(doc)

    return result


@router.get("", response_model=dict)
async def list_detections(
    db: Annotated[AsyncIOMotorDatabase, Depends(get_db)],
    species: Annotated[str | None, Query(description="Filter by species; use 'All' or omit for no filter")] = None,
    search: Annotated[str | None, Query(description="Search in location name and species")] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    """List detection history with optional species and text search, paginated."""
    filter_query: dict = {}
    if species and species != "All":
        filter_query["species"] = species
    if search and search.strip():
        strip = search.strip()
        filter_query["$or"] = [
            {"location.name": {"$regex": strip, "$options": "i"}},
            {"species": {"$regex": strip, "$options": "i"}},
        ]

    cursor = db[COLLECTION].find(filter_query).sort("timestamp", -1).skip(offset).limit(limit)
    total = await db[COLLECTION].count_documents(filter_query)
    items = []
    async for doc in cursor:
        doc.pop("_id", None)
        doc["bbox"] = tuple(doc["bbox"]) if isinstance(doc.get("bbox"), list) else doc.get("bbox")
        items.append(Detection(**doc))

    return {"items": items, "total": total}


@router.get("/export")
async def export_detections_csv(
    db: Annotated[AsyncIOMotorDatabase, Depends(get_db)],
    species: Annotated[str | None, Query()] = None,
    search: Annotated[str | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=5000)] = 2000,
):
    """Export filtered detections as CSV."""
    filter_query: dict = {}
    if species and species != "All":
        filter_query["species"] = species
    if search and search.strip():
        strip = search.strip()
        filter_query["$or"] = [
            {"location.name": {"$regex": strip, "$options": "i"}},
            {"species": {"$regex": strip, "$options": "i"}},
        ]

    cursor = db[COLLECTION].find(filter_query).sort("timestamp", -1).limit(limit)
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["ID", "Species", "Confidence", "Timestamp", "Location"])

    async for doc in cursor:
        loc = doc.get("location") or {}
        writer.writerow([
            doc.get("id", ""),
            doc.get("species", ""),
            f"{doc.get('confidence', 0):.1f}%",
            doc.get("timestamp", ""),
            loc.get("name", ""),
        ])

    filename = f"wildlife_detections_{datetime.utcnow().strftime('%Y-%m-%d')}.csv"
    return StreamingResponse(
        io.BytesIO(buffer.getvalue().encode("utf-8")),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


@router.get("/{detection_id}", response_model=Detection)
async def get_detection(
    db: Annotated[AsyncIOMotorDatabase, Depends(get_db)],
    detection_id: str,
):
    """Get a single detection by ID."""
    doc = await db[COLLECTION].find_one({"id": detection_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Detection not found")
    doc.pop("_id", None)
    doc["bbox"] = tuple(doc["bbox"]) if isinstance(doc.get("bbox"), list) else doc.get("bbox")
    return Detection(**doc)
