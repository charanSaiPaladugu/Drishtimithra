"""Centralized application configuration loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import List, Optional

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    """Typed application settings with safe defaults and centralized model config."""

    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # Application metadata
    app_name: str = "Multimodal Generative AI Platform"
    app_version: str = "1.0.0"
    app_env: str = "development"
    log_level: str = "INFO"

    # Groq Cloud configuration (never exposed to frontend or stored in DB)
    groq_api_key: str = Field(default="", repr=False)
    groq_vision_model: str = "qwen/qwen3.8-27b"
    groq_text_model: str = "openai/gpt-oss-120b"
    groq_temperature: float = 0.15
    groq_max_tokens: int = 1024
    groq_timeout_seconds: float = 45.0

    # Hugging Face embedding model configuration
    hf_embedding_model: str = "sentence-transformers/all-MiniLM-L6-v2"

    # CORS configuration
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    cors_origin_regex: Optional[str] = None

    # Persistence directories & files
    sqlite_db_path: str = "./data/app.db"
    chroma_persist_dir: str = "./data/chroma_db"
    upload_dir: str = "./data/uploads"

    # Upload limits & security
    max_upload_size_mb: int = 10
    allowed_image_extensions: str = "jpg,jpeg,png,webp"
    max_image_dimension: int = 1280
    max_history_messages: int = 8
    rag_top_k: int = 4
    rag_min_score: float = 0.22

    @property
    def cors_origins_list(self) -> List[str]:
        """Parse comma-separated CORS origins and strip trailing slashes for browser exact matching."""
        return [
            origin.strip().rstrip("/")
            for origin in self.cors_origins.split(",")
            if origin.strip().rstrip("/")
        ]

    @property
    def normalized_cors_origin_regex(self) -> Optional[str]:
        """Return trimmed optional CORS origin regex or None."""
        raw = (self.cors_origin_regex or "").strip()
        return raw or None

    @property
    def allowed_extensions_set(self) -> set[str]:
        """Return normalized allowed lowercase file extensions."""
        return {ext.strip().lower().lstrip(".") for ext in self.allowed_image_extensions.split(",") if ext.strip()}

    @property
    def max_upload_size_bytes(self) -> int:
        """Maximum allowed upload size in bytes."""
        return self.max_upload_size_mb * 1024 * 1024

    def resolve_path(self, raw_path: str) -> Path:
        """Resolve a relative storage path against the backend root directory."""
        path = Path(raw_path)
        if not path.is_absolute():
            path = (BASE_DIR / path).resolve()
        return path

    def resolve_stored_image_path(self, raw_path: str) -> Path:
        """Resolve an uploaded image path, falling back to resolved_upload_dir if volume mount moved."""
        candidate = Path(raw_path)
        if candidate.exists():
            return candidate
        fallback = (self.resolved_upload_dir / candidate.name).resolve()
        if fallback.exists():
            return fallback
        return candidate

    @property
    def resolved_db_path(self) -> Path:
        return self.resolve_path(self.sqlite_db_path)

    @property
    def resolved_chroma_dir(self) -> Path:
        return self.resolve_path(self.chroma_persist_dir)

    @property
    def resolved_upload_dir(self) -> Path:
        return self.resolve_path(self.upload_dir)

    @property
    def is_groq_configured(self) -> bool:
        """Return True if a non-placeholder Groq API key is present."""
        key = self.groq_api_key.strip()
        return bool(key) and key != "your_groq_api_key_here"

    def ensure_storage_dirs(self) -> None:
        """Create required local storage directories if they do not exist."""
        self.resolved_db_path.parent.mkdir(parents=True, exist_ok=True)
        self.resolved_chroma_dir.mkdir(parents=True, exist_ok=True)
        self.resolved_upload_dir.mkdir(parents=True, exist_ok=True)


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    settings = Settings()
    settings.ensure_storage_dirs()
    return settings
