"""
Poaching detection using YOLO (Ultralytics).

Place the poaching model in backend/trained_models/ (e.g. PoachingDetection.pt).
Override via POACHING_MODEL_PATH env or pass to get_model/run_poaching_detection.

Usage (as in Colab): model.predict(source=image_path, conf=0.25, save=False)
"""

import io
import logging
import os
from pathlib import Path
from typing import Union

logger = logging.getLogger(__name__)

# Absolute path: backend/trained_models/PoachingDetection.pt
# Using __file__ ensures this works regardless of the working directory.
_THIS_DIR = Path(__file__).resolve().parent          # detection/
_BACKEND_DIR = _THIS_DIR.parent                      # backend/
DEFAULT_MODEL_PATH = _BACKEND_DIR / "trained_models" / "PoachingDetection.pt"

_poaching_model = None
_loaded_model_path: Path | None = None


def _resolve_path(model_path: Union[str, Path, None]) -> Path:
    """Resolve model path: env var → argument → default. Always returns an absolute Path."""
    if model_path is not None:
        p = Path(model_path)
    else:
        raw = os.environ.get("POACHING_MODEL_PATH", "")
        p = Path(raw.strip()) if raw.strip() else DEFAULT_MODEL_PATH

    # If the path is relative, resolve it relative to the backend directory
    if not p.is_absolute():
        p = _BACKEND_DIR / p

    return p.resolve()


def get_model(model_path: Union[str, Path, None] = None):
    """Load and cache the poaching YOLO model. Uses POACHING_MODEL_PATH env if model_path is None."""
    global _poaching_model, _loaded_model_path

    path = _resolve_path(model_path)

    if not path.exists():
        raise FileNotFoundError(
            f"Poaching model not found at {path}. "
            "Place your model in backend/trained_models/PoachingDetection.pt or set POACHING_MODEL_PATH."
        )

    # Reload if a different path is requested
    if _poaching_model is None or _loaded_model_path != path:
        from ultralytics import YOLO

        logger.info("Loading poaching YOLO model from %s", path)
        _poaching_model = YOLO(str(path))
        _loaded_model_path = path
        logger.info(
            "Poaching model loaded. Classes: %s",
            list(_poaching_model.names.values()) if hasattr(_poaching_model, "names") else "unknown",
        )

    return _poaching_model


def is_model_available(model_path: Union[str, Path, None] = None) -> bool:
    """Return True if the poaching model file exists."""
    return _resolve_path(model_path).exists()


def run_poaching_detection(
    image: Union[str, Path, bytes],
    confidence: float = 0.10,
    model_path: Union[str, Path, None] = None,
) -> tuple[list[str], float]:
    """
    Detect poaching-related objects in an image using YOLO.

    Args:
        image: Image as file path (str/Path), bytes, or PIL Image.
        confidence: Min confidence (0–1); detections below are dropped.
        model_path: Override path to .pt model.

    Returns:
        (detected_object_names: list[str], max_confidence_pct: float)
        If no detections, returns ([], 0.0).
    """
    model = get_model(model_path)

    # Log model classes on first run
    if hasattr(model, "names"):
        logger.info("Poaching model classes: %s", model.names)

    source = image
    if isinstance(image, bytes):
        from PIL import Image

        source = Image.open(io.BytesIO(image)).convert("RGB")
        logger.info("Image loaded from bytes, size=%s", source.size)

    logger.info("Running poaching detection with conf=%.3f", confidence)
    results = model.predict(source=source, conf=confidence, save=False, verbose=True)

    detected_names: list[str] = []
    max_conf_pct = 0.0

    if not results or len(results) == 0:
        logger.warning("Poaching detection: no results returned by model")
        return detected_names, max_conf_pct

    result = results[0]
    logger.info("Raw result boxes count: %d", len(result.boxes.xyxy) if result.boxes is not None else 0)

    if result.boxes is None or len(result.boxes.xyxy) == 0:
        logger.warning("Poaching detection: no bounding boxes detected (conf threshold=%.2f)", confidence)
        return detected_names, max_conf_pct

    conf = result.boxes.conf.cpu().numpy()
    cls_ids = result.boxes.cls.cpu().numpy().astype(int)

    # Log every single detection for debugging
    for i in range(len(conf)):
        cls_id = int(cls_ids[i])
        name = result.names.get(cls_id, f"class_{cls_id}")
        c = float(conf[i]) * 100.0
        bbox = result.boxes.xyxy[i].cpu().numpy().tolist()
        logger.info("  Detection #%d: class=%s (id=%d), conf=%.1f%%, bbox=%s", i, name, cls_id, c, bbox)

    seen: set[str] = set()
    for i in range(len(conf)):
        cls_id = int(cls_ids[i])
        name = result.names.get(cls_id, f"class_{cls_id}")
        if name not in seen:
            seen.add(name)
            detected_names.append(name)
        c = float(conf[i]) * 100.0
        if c > max_conf_pct:
            max_conf_pct = c

    logger.info(
        "Poaching detection RESULT: detected=%s, max_conf=%.1f%% (conf_threshold=%.2f)",
        detected_names,
        max_conf_pct,
        confidence,
    )

    return detected_names, round(max_conf_pct, 1)

