"""
Wildlife detection using YOLO (Ultralytics) — on-the-fly with pretrained model.

Uses Open Images V7 pretrained YOLOv8 (yolov8n-oiv7.pt). Ultralytics downloads it
automatically on first run; no custom weights file required.
Open Images V7 has 600 classes including: Tiger, Lion, Leopard, Cheetah, Jaguar,
Elephant, Giraffe, Zebra, Bear, Deer, Fox, Monkey, Panda, Rhinoceros, and many more.
We filter detections to animal classes only (big cats, mammals, birds, reptiles, etc.).

Optional: set WILDLIFE_MODEL_PATH to a custom .pt file to use that model; then all
classes from that model are returned (no animal filter).
"""

import io
import logging
import os
from pathlib import Path
from typing import Union

from detection.schemas import Detection, Location, WildlifeDetectionResult

logger = logging.getLogger(__name__)

# Open Images V7 pretrained model (600 classes, includes Tiger/Lion/Leopard/etc.)
PRETRAINED_MODEL = "yolov8n-oiv7.pt"
DEFAULT_CUSTOM_PATH = Path("trained_models/WildlifeDetection.pt")

# Open Images V7 (600 classes): animal class indices (0-based, from Ultralytics OIV7)
# Big cats: Cheetah 106, Jaguar 282, Leopard 307, Lion 313, Tiger 534
# Mammals: Alpaca 5, Animal 7, Antelope 9, Armadillo 11, Bat 28, Bear 33, Brown bear 69,
# Bull 71, Camel 81, Cat 96, Cattle 100, Deer 152, Dog 160, Dolphin 163, Elephant 179,
# Fox 206, Giraffe 215, Goat 219, Hamster 235, Harbor seal 239, Hedgehog 246,
# Hippopotamus 251, Horse 255, Kangaroo 288, Lynx 319, Monkey 340, Mouse 343, Mule 347,
# Ostrich 358, Otter 359, Panda 366, Pig 387, Polar bear 398, Porcupine 402, Rabbit 411,
# Raccoon 412, Red panda 418, Rhinoceros 422, Sea lion 443, Sheep 452, Squirrel 488,
# Tiger 534, Whale 581, Zebra 599
# Birds: Canary 84, Chicken 108, Eagle 176, Falcon 184, Goose 225, Owl 361, Penguin 379,
# Swan 508, Turkey 561, Woodpecker 597
# Reptiles/amphibians/fish/etc.: Crocodile 142, Fish 192, Frog 209, Goldfish 221,
# Lizard 315, Sea turtle 444, Seahorse 446, Shark 451, Snake 471, Tortoise 544,
# Turtle 562
# Invertebrates: Ant 8, Lobster 316, Oyster 362, Snail 470, Spider (check), etc.
OIV7_ANIMAL_CLASS_IDS = frozenset({
    5, 7, 8, 9, 11, 28, 33, 69, 71, 81, 84, 96, 100, 106, 108, 142, 152, 160, 163,
    176, 179, 184, 192, 206, 209, 215, 219, 221, 225, 235, 239, 246, 251, 255, 282,
    288, 307, 313, 315, 316, 319, 340, 343, 347, 358, 359, 361, 362, 366, 379, 387,
    398, 402, 411, 412, 418, 422, 443, 444, 446, 451, 452, 470, 471, 482, 488, 508,
    534, 544, 561, 562, 581, 597, 599,
})

DEFAULT_CONF = 0.25
DEFAULT_IMGSZ = 640

_model = None
_using_custom_model = None


def _get_custom_path() -> Path | None:
    raw = os.environ.get("WILDLIFE_MODEL_PATH")
    if not raw or not raw.strip():
        return None
    p = Path(raw.strip())
    return p if p.exists() else None


def get_model(model_path: Union[str, Path, None] = None):
    """
    Load and cache the wildlife YOLO model.
    - If model_path is provided and exists, load that .pt (custom model, all classes).
    - Else if WILDLIFE_MODEL_PATH env is set and file exists, load that.
    - Else load pretrained yolov8n-oiv7.pt (Open Images V7; we filter to animals).
    """
    global _model, _using_custom_model
    custom = None
    if model_path is not None:
        custom = Path(model_path) if Path(model_path).exists() else None
    if custom is None:
        custom = _get_custom_path()

    if custom is not None:
        if _model is None or _using_custom_model is False:
            from ultralytics import YOLO
            _model = YOLO(str(custom))
            _using_custom_model = True
            logger.info("Loaded custom wildlife YOLO from %s (all classes)", custom)
        return _model

    if _model is None or _using_custom_model is True:
        from ultralytics import YOLO
        _model = YOLO(PRETRAINED_MODEL)
        _using_custom_model = False
        logger.info("Loaded pretrained YOLO %s (Open Images V7, animal classes)", PRETRAINED_MODEL)
    return _model


def is_model_available(model_path: Union[str, Path, None] = None) -> bool:
    """True if we can run detection: custom file exists or pretrained will be used."""
    if model_path is not None and Path(model_path).exists():
        return True
    if _get_custom_path() is not None:
        return True
    return True


def run_detection(
    image: Union[str, Path, bytes],
    location: Location,
    model_path: Union[str, Path, None] = None,
    confidence_threshold: float = DEFAULT_CONF,
    imgsz: int = DEFAULT_IMGSZ,
) -> WildlifeDetectionResult:
    """
    Run wildlife detection on an image using YOLO.

    With pretrained Open Images V7: only animal classes are returned (Tiger, Lion,
    Leopard, Elephant, Giraffe, Zebra, Bear, Deer, Monkey, etc.). With a custom model
    (WILDLIFE_MODEL_PATH or model_path), all classes from that model are returned.
    """
    from datetime import datetime, timezone

    model = get_model(model_path)
    use_animal_filter = not _using_custom_model

    source = image
    if isinstance(image, bytes):
        from PIL import Image
        source = Image.open(io.BytesIO(image)).convert("RGB")

    results = model.predict(
        source=source,
        conf=confidence_threshold,
        imgsz=imgsz,
        save=False,
        augment=False,
        verbose=False,
    )

    now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    detections: list[Detection] = []

    if not results or len(results) == 0:
        return WildlifeDetectionResult(detections=[], timestamp=now_iso, location=location)

    result = results[0]
    if result.boxes is None or len(result.boxes.xyxy) == 0:
        return WildlifeDetectionResult(detections=[], timestamp=now_iso, location=location)

    xyxy = result.boxes.xyxy.cpu().numpy()
    conf = result.boxes.conf.cpu().numpy()
    cls_ids = result.boxes.cls.cpu().numpy().astype(int)

    for i in range(len(xyxy)):
        cls_id = int(cls_ids[i])
        if use_animal_filter and cls_id not in OIV7_ANIMAL_CLASS_IDS:
            continue
        species = result.names.get(cls_id, f"class_{cls_id}")
        confidence_pct = float(conf[i]) * 100.0
        x1, y1, x2, y2 = map(float, xyxy[i])
        det_id = f"DET-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}-{i}"

        detections.append(
            Detection(
                id=det_id,
                species=species,
                confidence=round(confidence_pct, 1),
                bbox=(x1, y1, x2, y2),
                timestamp=now_iso,
                location=location,
            )
        )

    return WildlifeDetectionResult(
        detections=detections,
        timestamp=now_iso,
        location=location,
    )
