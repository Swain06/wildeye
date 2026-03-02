"""
Wildfire image classification using a PyTorch CNN (.pth).

Model file: trained_models/WildfirePrediction.pth (state_dict from Colab CNN).
Override via WILDFIRE_MODEL_PATH env.

Architecture and transform must match training (forestfire.py / Colab):
- Transform: Resize(128,128), ToTensor(), Normalize(0.5, 0.5, 0.5)
- CNNModel: conv_layers → fc_layers → 2 classes (0: NO WILDFIRE RISK, 1: WILDFIRE RISK)
"""

import io
import logging
import os
from pathlib import Path
from typing import Union

import torch
import torch.nn as nn

logger = logging.getLogger(__name__)

# Absolute path — resolved relative to this source file so it works regardless of CWD
_BACKEND_DIR = Path(__file__).resolve().parent.parent
DEFAULT_MODEL_PATH = _BACKEND_DIR / "trained_models" / "WildfirePrediction.pth"

_model = None
_transform = None
_device = None


def _get_device():
    global _device
    if _device is None:
        import torch
        _device = torch.device(
            "cuda" if torch.cuda.is_available() else
            "mps" if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available() else
            "cpu"
        )
        logger.info("Wildfire predictor device: %s", _device)
    return _device


def _get_transform():
    """Same as Colab: Resize(128,128), ToTensor(), Normalize(0.5, 0.5, 0.5)."""
    global _transform
    if _transform is None:
        from torchvision import transforms
        _transform = transforms.Compose([
            transforms.Resize((128, 128)),
            transforms.ToTensor(),
            transforms.Normalize([0.5, 0.5, 0.5], [0.5, 0.5, 0.5]),
        ])
    return _transform


class CNNModel(nn.Module):
    """Same architecture as Colab forestfire.py."""

    def __init__(self):
        super().__init__()
        self.conv_layers = nn.Sequential(
            nn.Conv2d(3, 32, 3, 1, 1),
            nn.ReLU(),
            nn.MaxPool2d(2, 2),
            nn.Conv2d(32, 64, 3, 1, 1),
            nn.ReLU(),
            nn.MaxPool2d(2, 2),
        )
        self.fc_layers = nn.Sequential(
            nn.Flatten(),
            nn.Linear(64 * 32 * 32, 128),
            nn.ReLU(),
            nn.Dropout(0.5),
            nn.Linear(128, 2),
        )

    def forward(self, x):
        x = self.conv_layers(x)
        x = self.fc_layers(x)
        return x


def _resolve_model_path(model_path) -> Path:
    if model_path is not None:
        p = Path(model_path)
    else:
        raw = os.environ.get("WILDFIRE_MODEL_PATH", "").strip()
        p = Path(raw) if raw else DEFAULT_MODEL_PATH
    if not p.is_absolute():
        p = _BACKEND_DIR / p
    return p.resolve()


def get_model(model_path: Union[str, Path, None] = None):
    """Load and cache the wildfire CNN. Uses WILDFIRE_MODEL_PATH env if model_path is None."""
    global _model
    path = _resolve_model_path(model_path)
    if not path.exists():
        raise FileNotFoundError(
            f"Wildfire model not found at {path}. "
            "Place WildfirePrediction.pth in backend/trained_models/ or set WILDFIRE_MODEL_PATH."
        )
    if _model is None:
        device = _get_device()
        _model = CNNModel().to(device)
        _model.load_state_dict(torch.load(path, map_location=device))
        _model.eval()
        logger.info("Loaded wildfire CNN from %s", path)
    return _model


def is_model_available(model_path: Union[str, Path, None] = None) -> bool:
    return _resolve_model_path(model_path).exists()


def _heuristic_predict(pil_img) -> tuple[bool, float]:
    """
    Detect wildfire risk from an image using visual color heuristics.

    Analyses fire-colored pixels (red/orange/yellow flames), smoke (grey
    desaturated regions), and atmospheric glow to produce a 0-1 risk score.
    Used as fallback when the CNN model file is not available.
    """
    import numpy as np

    img = pil_img.convert("RGB").resize((256, 256))
    arr = np.array(img, dtype=np.float32)  # (256, 256, 3)
    R, G, B = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    total = R.size

    # -- Fire / flame pixels (red-orange, R > G > B) --------------------------
    fire_mask = (R > 160) & (G > 60) & (B < 100) & (R > G) & (G > B) & ((R - B) > 80)
    fire_ratio = float(fire_mask.sum()) / total

    # -- Orange / ember pixels ------------------------------------------------
    orange_mask = (R > 200) & (G > 100) & (G < 180) & (B < 80)
    orange_ratio = float(orange_mask.sum()) / total

    # -- Atmospheric orange/red glow ------------------------------------------
    glow_mask = (R > 180) & (G > 80) & (G < 200) & (B < 120) & (R > G + 30)
    glow_ratio = float(glow_mask.sum()) / total

    # -- Smoke detection (grey, mid-brightness, low saturation) ---------------
    brightness = (R + G + B) / 3.0
    max_c = np.maximum(np.maximum(R, G), B)
    min_c = np.minimum(np.minimum(R, G), B)
    with np.errstate(invalid='ignore', divide='ignore'):
        saturation = np.where(max_c > 0, (max_c - min_c) / max_c, 0.0)
    smoke_mask = (saturation < 0.25) & (brightness > 100) & (brightness < 230)
    smoke_ratio = float(smoke_mask.sum()) / total

    # -- Burn scar (dark brownish charred areas) ------------------------------
    burn_mask = (brightness < 80) & (R > G) & (R > B) & ((R - B) > 10)
    burn_ratio = float(burn_mask.sum()) / total

    # -- Weighted score -------------------------------------------------------
    score = (
        min(fire_ratio * 8.0, 0.55) +
        min(orange_ratio * 5.0, 0.35) +
        min(glow_ratio * 3.0, 0.25) +
        min(smoke_ratio * 0.8, 0.20) +
        min(burn_ratio * 1.5, 0.15)
    )
    # Fire + smoke together increases confidence
    if fire_ratio > 0.02 and smoke_ratio > 0.05:
        score *= 1.15

    probability = float(min(1.0, max(0.0, score)))
    logger.info(
        "Heuristic wildfire — fire=%.3f orange=%.3f glow=%.3f smoke=%.3f burn=%.3f → prob=%.3f",
        fire_ratio, orange_ratio, glow_ratio, smoke_ratio, burn_ratio, probability,
    )
    has_risk = probability >= 0.35
    return has_risk, probability



def predict_from_image(image: Union[str, Path, bytes]) -> tuple[bool, float]:
    """
    Classify image as wildfire risk or not.

    Uses the CNN (WildfirePrediction.pth) when available; falls back to
    visual heuristic analysis (fire/smoke color detection) otherwise.

    Args:
        image: Image as file path (str/Path) or bytes.

    Returns:
        (has_wildfire_risk: bool, probability: float)
        probability is the model confidence for class 1 (WILDFIRE RISK), 0–1.
    """
    from PIL import Image

    # Load PIL image first (needed for both paths)
    if isinstance(image, bytes):
        pil_img = Image.open(io.BytesIO(image)).convert("RGB")
    else:
        pil_img = Image.open(image).convert("RGB")

    # -- Try CNN model first --------------------------------------------------
    if is_model_available():
        try:
            model = get_model()
            transform = _get_transform()
            device = _get_device()

            tensor = transform(pil_img).unsqueeze(0).to(device)

            with torch.no_grad():
                logits = model(tensor)
                probs = torch.softmax(logits, dim=1)
                prob_wildfire = float(probs[0, 1])
                predicted = 1 if prob_wildfire >= 0.5 else 0

            has_risk = predicted == 1
            logger.info("CNN prediction: has_risk=%s probability=%.4f", has_risk, prob_wildfire)
            return has_risk, prob_wildfire
        except Exception as exc:
            logger.warning("CNN model failed (%s) — falling back to heuristic.", exc)

    # -- Visual heuristic fallback (no .pth required) -------------------------
    logger.info("WildfirePrediction.pth not found — using visual heuristic fallback.")
    return _heuristic_predict(pil_img)
