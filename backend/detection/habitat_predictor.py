"""
Habitat suitability prediction (RandomForest from Colab untitled49 or PyTorch .pt).

Supports:
- joblib/pickle-saved RandomForestClassifier (e.g. HabitatSuitability.joblib or .pkl)
- PyTorch .pt model (torch.save); model must accept input shape (batch, 11) and output
  logits (batch,) or (batch, 1) or (batch, 2) for binary classification.

Features: temperature, rainfall, elevation, soil_ph, water_availability, vegetation_cover,
prey_density, predator_density, shelter_availability, human_disturbance, forest_fire_risk.
Target: binary (0 = Not Habitable, 1 = Habitable).
"""

import logging
import os
from pathlib import Path
from typing import Any

import numpy as np

logger = logging.getLogger(__name__)

# Absolute paths — resolved relative to this source file so they work regardless of CWD
_BACKEND_DIR = Path(__file__).resolve().parent.parent
DEFAULT_MODEL_PATH = _BACKEND_DIR / "trained_models" / "HabitatSuitability.pt"
# Fallback names when default path is not set via env (try .pkl / .joblib if .pt missing)
DEFAULT_MODEL_ALTERNATIVES = (
    _BACKEND_DIR / "trained_models" / "HabitatSuitability.pt",
    _BACKEND_DIR / "trained_models" / "HabitatSuitability.pkl",
    _BACKEND_DIR / "trained_models" / "HabitatSuitability.joblib",
)

FEATURE_NAMES = [
    "temperature",
    "rainfall",
    "elevation",
    "soil_ph",
    "water_availability",
    "vegetation_cover",
    "prey_density",
    "predator_density",
    "shelter_availability",
    "human_disturbance",
    "forest_fire_risk",
]

_model = None


def _get_model_path() -> Path:
    raw = os.environ.get("HABITAT_MODEL_PATH", "").strip()
    if raw:
        p = Path(raw)
        if not p.is_absolute():
            p = _BACKEND_DIR / p
        return p.resolve()
    for p in DEFAULT_MODEL_ALTERNATIVES:
        if p.exists():
            return p
    return DEFAULT_MODEL_PATH  # for error message if none exist


def is_model_available() -> bool:
    return _get_model_path().exists()


class _TorchHabitatWrapper:
    """Wraps a PyTorch model so it has .predict(X) and .predict_proba(X) like sklearn."""

    def __init__(self, raw: Any):
        import torch
        self._raw = raw
        self._device = torch.device("cpu")
        if hasattr(raw, "parameters"):
            try:
                p = next(iter(raw.parameters()), None)
                if p is not None:
                    self._device = p.device
            except StopIteration:
                pass
        if hasattr(raw, "eval"):
            raw.eval()

    def predict(self, X: np.ndarray) -> np.ndarray:
        import torch
        with torch.no_grad():
            t = torch.from_numpy(X.astype(np.float32)).to(self._device)
            out = self._raw(t)
            if out.dim() == 2:
                if out.shape[1] == 2:
                    out = out.argmax(dim=1)
                else:
                    out = (out.squeeze(1) > 0.5).long()
            else:
                out = (out.squeeze() > 0.5).long()
            return out.cpu().numpy()

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        import torch
        with torch.no_grad():
            t = torch.from_numpy(X.astype(np.float32)).to(self._device)
            out = self._raw(t)
            if out.dim() == 2 and out.shape[1] == 2:
                prob = torch.softmax(out, dim=1).cpu().numpy()
                return prob
            out = out.squeeze()
            if out.dim() == 0:
                out = out.unsqueeze(0)
            p1 = torch.sigmoid(out).cpu().numpy()
            p1 = np.clip(p1, 0.0, 1.0)
            return np.column_stack([1 - p1, p1])


def get_model() -> Any:
    """Load and cache the model (joblib or PyTorch .pt)."""
    global _model
    if _model is not None:
        return _model
    path = _get_model_path()
    if not path.exists():
        raise FileNotFoundError(
            f"Habitat model not found at {path.absolute()}. "
            "Use trained_models/HabitatSuitability.pt, .pkl, or .joblib, or set HABITAT_MODEL_PATH."
        )

    # Try joblib first (sklearn RandomForest)
    try:
        import joblib
        _model = joblib.load(path)
        logger.info("Loaded habitat model (joblib) from %s", path)
        return _model
    except Exception as e:
        if "ASCII" in str(e) or "persistent IDs" in str(e) or "UnpicklingError" in type(e).__name__ or "UnicodeDecodeError" in type(e).__name__:
            pass  # likely PyTorch .pt, try torch
        else:
            raise

    # Try PyTorch .pt (file may be torch.save(sklearn_model) or torch.save(nn.Module))
    try:
        import torch
        obj = torch.load(path, map_location="cpu", weights_only=False)
        if isinstance(obj, dict):
            raise ValueError(
                "HabitatSuitability.pt contains a state_dict (weights only). "
                "Save the full model with torch.save(model, path), or use a .joblib file for the sklearn RandomForest from Colab."
            )
        # sklearn model saved with torch.save (e.g. RandomForestClassifier) — use as-is
        if hasattr(obj, "predict") and "sklearn" in type(obj).__module__:
            _model = obj
            logger.info("Loaded habitat model (sklearn via torch) from %s", path)
            return _model
        if hasattr(obj, "eval") and callable(obj):
            _model = _TorchHabitatWrapper(obj)
        elif callable(obj):
            _model = _TorchHabitatWrapper(obj)
        else:
            raise ValueError(f"Loaded object from {path} is not a callable model: {type(obj)}")
        logger.info("Loaded habitat model (PyTorch) from %s", path)
        return _model
    except ValueError:
        raise
    except Exception as e:
        raise RuntimeError(
            f"Could not load habitat model from {path}: joblib failed (PyTorch .pt?), and torch.load failed: {e}"
        ) from e


def build_features(
    *,
    temperature: float,
    rainfall: float,
    elevation: float,
    vegetation_cover: float,
    ndvi: float,
    soil_ph: float = 6.5,
    water_availability: float | None = None,
    prey_density: float = 0.5,
    predator_density: float = 0.2,
    shelter_availability: float = 0.7,
    human_disturbance: float = 0.3,
    forest_fire_risk: float = 0.2,
    feature_names: list[str] | None = None,
) -> np.ndarray:
    """Build feature vector. If feature_names (e.g. model.feature_names_in_) is given, use that order and fill unknown with 0.5."""
    if water_availability is None:
        water_availability = min(1.0, (rainfall / 3000.0) * 0.5 + ndvi * 0.5)
    known = {
        "temperature": temperature,
        "rainfall": rainfall,
        "elevation": elevation,
        "soil_ph": soil_ph,
        "water_availability": water_availability,
        "vegetation_cover": vegetation_cover,
        "prey_density": prey_density,
        "predator_density": predator_density,
        "shelter_availability": shelter_availability,
        "human_disturbance": human_disturbance,
        "forest_fire_risk": forest_fire_risk,
        "ndvi": ndvi,
    }
    if feature_names is not None:
        values = [known.get(str(n), 0.5) for n in feature_names]
        return np.array([values], dtype=np.float64)
    values = [
        temperature,
        rainfall,
        elevation,
        soil_ph,
        water_availability,
        vegetation_cover,
        prey_density,
        predator_density,
        shelter_availability,
        human_disturbance,
        forest_fire_risk,
    ]
    return np.array([values], dtype=np.float64)


# ── Species-specific habitat requirements ──────────────────────────────────────
_SPECIES_PROFILES: dict[str, dict] = {
    "Tiger":    {"temp": (20, 35), "rain": (1000, 3000), "elev": (0, 2000),  "forest": 50, "ndvi": 0.5},
    "Elephant": {"temp": (20, 35), "rain": (1200, 3000), "elev": (0, 1500),  "forest": 40, "ndvi": 0.45},
    "Lion":     {"temp": (20, 40), "rain": (300,  1200), "elev": (0, 1500),  "forest": 20, "ndvi": 0.25},
    "Leopard":  {"temp": (15, 38), "rain": (500,  2500), "elev": (0, 3000),  "forest": 35, "ndvi": 0.4},
    "Bear":     {"temp": (5,  25), "rain": (800,  2500), "elev": (500, 4000),"forest": 55, "ndvi": 0.5},
    "Wolf":     {"temp": (0,  25), "rain": (400,  1500), "elev": (200, 3500),"forest": 30, "ndvi": 0.3},
    "Deer":     {"temp": (10, 32), "rain": (600,  2000), "elev": (0, 2500),  "forest": 35, "ndvi": 0.4},
    "Fox":      {"temp": (5,  35), "rain": (300,  1500), "elev": (0, 3000),  "forest": 20, "ndvi": 0.25},
    "Hare":     {"temp": (5,  30), "rain": (300,  1200), "elev": (0, 3000),  "forest": 15, "ndvi": 0.25},
    "Boar":     {"temp": (10, 35), "rain": (600,  2000), "elev": (0, 2000),  "forest": 30, "ndvi": 0.35},
}
_DEFAULT_PROFILE = _SPECIES_PROFILES["Tiger"]


def _species_score(
    species: str,
    temperature: float,
    rainfall: float,
    elevation: float,
    vegetation_cover: float,
    ndvi: float,
) -> float:
    """Compute 0–1 suitability score using species-specific optimal ranges."""
    p = _SPECIES_PROFILES.get(species, _DEFAULT_PROFILE)

    def _range_score(val: float, lo: float, hi: float) -> float:
        mid = (lo + hi) / 2.0
        half = max((hi - lo) / 2.0, 1.0)
        dist = abs(val - mid)
        if dist <= half:
            return 1.0
        return max(0.0, 1.0 - (dist - half) / half)

    temp_s   = _range_score(temperature, p["temp"][0], p["temp"][1])
    rain_s   = _range_score(rainfall,    p["rain"][0], p["rain"][1])
    elev_s   = _range_score(elevation,   p["elev"][0], p["elev"][1])
    forest_s = min(1.0, vegetation_cover / max(p["forest"], 1.0))
    ndvi_s   = min(1.0, ndvi / max(p["ndvi"], 0.01))

    return round((temp_s + rain_s + elev_s + forest_s + ndvi_s) / 5.0, 4)


def _factor_label(value: float, kind: str, species: str = "") -> str:
    """Species-aware factor labels for UI."""
    p = _SPECIES_PROFILES.get(species, _DEFAULT_PROFILE)

    if kind == "temperature":
        lo, hi = p["temp"]
        if lo <= value <= hi:
            return "Optimal"
        if (lo - 5) <= value <= (hi + 5):
            return "Suitable"
        return "Suboptimal"

    if kind == "rainfall":
        lo, hi = p["rain"]
        if lo <= value <= hi:
            return "Sufficient"
        if value >= lo * 0.6:
            return "Moderate"
        return "Low"

    if kind == "elevation":
        lo, hi = p["elev"]
        if lo <= value <= hi:
            return "Suitable"
        if value <= hi * 1.5:
            return "Moderate"
        return "Unsuitable"

    if kind == "forestCover":
        threshold = p["forest"]
        if value >= threshold:
            return "Good"
        if value >= threshold * 0.6:
            return "Moderate"
        return "Poor"

    if kind == "ndvi":
        threshold = p["ndvi"]
        if value >= threshold:
            return "Healthy"
        if value >= threshold * 0.6:
            return "Moderate"
        return "Low"

    return "Moderate"


def predict_habitat(
    temperature: float,
    rainfall: float,
    elevation: float,
    vegetation_cover: float,
    ndvi: float,
    species: str = "",
    **kwargs: float,
) -> tuple[str, float, dict[str, str]]:
    """
    Predict habitat suitability (High/Medium/Low) and confidence, plus factor labels.

    Uses a calibrated blend:
      60% species-aware rule score + 40% ML model (when available).
    """
    # ── Species-aware rule score ────────────────────────────────────────────────
    rule_score = _species_score(species, temperature, rainfall, elevation, vegetation_cover, ndvi)

    # ── ML model ────────────────────────────────────────────────────────────────
    ml_prob: float | None = None
    try:
        model = get_model()
        feature_names = None
        if hasattr(model, "feature_names_in_"):
            feature_names = list(model.feature_names_in_)
        X = build_features(
            temperature=temperature,
            rainfall=rainfall,
            elevation=elevation,
            vegetation_cover=vegetation_cover,
            ndvi=ndvi,
            feature_names=feature_names,
            **kwargs,
        )
        pred = model.predict(X)[0]
        proba_fn = getattr(model, "predict_proba", None)
        if proba_fn is not None:
            proba_arr = proba_fn(X)[0]
            ml_prob = float(proba_arr[1]) if len(proba_arr) > 1 else float(pred)
        else:
            ml_prob = 0.85 if int(pred) == 1 else 0.25
    except Exception as e:
        logger.warning("Habitat ML model failed, using rule-based only: %s", e)

    # ── Calibrated blend ────────────────────────────────────────────────────────
    if ml_prob is not None:
        final_score = 0.60 * rule_score + 0.40 * ml_prob
    else:
        final_score = rule_score

    final_score = round(max(0.0, min(1.0, final_score)), 4)
    confidence_pct = round(final_score * 100.0, 1)

    if final_score >= 0.65:
        suitability = "High"
    elif final_score >= 0.40:
        suitability = "Medium"
    else:
        suitability = "Low"

    factors = {
        "temperature": _factor_label(temperature, "temperature", species),
        "rainfall":    _factor_label(rainfall,    "rainfall",    species),
        "elevation":   _factor_label(elevation,   "elevation",   species),
        "forestCover": _factor_label(vegetation_cover, "forestCover", species),
        "ndvi":        _factor_label(ndvi,        "ndvi",        species),
    }
    return suitability, confidence_pct, factors
