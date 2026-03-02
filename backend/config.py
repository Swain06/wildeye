"""Load settings from .env."""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # MongoDB
    MONGODB_URI: str = "mongodb://localhost:27017"
    MONGODB_DB: str = "wildeye"

    # Model paths (under backend/ or absolute)
    WILDLIFE_MODEL_PATH: str = "trained_models/WildlifeDetection.pt"
    POACHING_MODEL_PATH: str = "trained_models/PoachingDetection.pt"
    WILDFIRE_MODEL_PATH: str = "trained_models/WildfirePrediction.pth"
    FIRE_MODEL_PATH: str = "trained_models/fire_model.joblib"
    FIRE_SCALER_PATH: str = "trained_models/fire_scaler.joblib"
    HABITAT_MODEL_PATH: str = "trained_models/HabitatSuitability.pt"

    # Email notifications (Gmail SMTP)
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USER: str = ""          # sender Gmail address
    SMTP_PASSWORD: str = ""      # Gmail App Password (not regular password)
    ALERT_RECIPIENTS: str = "crce.9957.ce@gmail.com"  # comma-separated


settings = Settings()
