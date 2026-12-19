"""Application configuration loaded from environment variables and backend/.env."""

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[1]
DEFAULT_ENV_FILE = BACKEND_DIR / ".env"

DEFAULT_MODELS_CSV = (
    "meta-llama/llama-3.2-3b-instruct:free,"
    "google/gemma-2-9b-it:free,"
    "qwen/qwen-2.5-7b-instruct:free"
)


class Settings(BaseSettings):
    """Runtime settings for the EvalForge API and adapters."""

    model_config = SettingsConfigDict(
        env_file=str(DEFAULT_ENV_FILE),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "EvalForge API"
    app_version: str = "0.1.0"
    api_v1_prefix: str = "/api/v1"
    cors_origins: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "https://evalforge-frontend-zeta.vercel.app",
        ]
    )

    openrouter_api_key: str = ""
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    default_free_models: str = DEFAULT_MODELS_CSV
    request_timeout_seconds: float = 15.0

    @property
    def free_models(self) -> list[str]:
        """Return configured free OpenRouter model identifiers."""
        return [item.strip() for item in self.default_free_models.split(",") if item.strip()]

    @property
    def has_live_openrouter_key(self) -> bool:
        """Return True when a non-placeholder OpenRouter API key is present."""
        token = self.openrouter_api_key.strip()
        return bool(token and token.lower() != "your_key_here")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()
