"""Security and input-sanitization helpers."""

import re
import uuid
from pathlib import Path
from typing import Optional

CONTROL_CHAR_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
SAFE_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{3,64}$")

SUPPORTED_LANGUAGES: tuple[str, ...] = (
    "English",
    "Telugu",
    "Hindi",
    "Tamil",
    "Kannada",
    "Malayalam",
    "Bengali",
    "Marathi",
    "Gujarati",
    "Punjabi",
    "Spanish",
    "French",
    "German",
    "Japanese",
    "Chinese",
    "Arabic",
    "Korean",
    "Portuguese",
    "Russian",
)
_LANGUAGE_LOOKUP = {lang.lower(): lang for lang in SUPPORTED_LANGUAGES}


def normalize_target_language(language: Optional[str]) -> str:
    """Validate and normalize target output language (defaults to English)."""
    cleaned = CONTROL_CHAR_RE.sub("", language or "").strip()
    if not cleaned:
        return "English"
    canonical = _LANGUAGE_LOOKUP.get(cleaned.lower())
    if not canonical:
        raise ValueError(
            f"Unsupported target language '{cleaned}'. Supported languages: {', '.join(SUPPORTED_LANGUAGES)}."
        )
    return canonical


def sanitize_text_input(text: str, max_length: int = 4000) -> str:
    """Strip unsafe control characters and normalize user text input."""
    cleaned = CONTROL_CHAR_RE.sub("", text or "").strip()
    if len(cleaned) > max_length:
        cleaned = cleaned[:max_length].strip()
    return cleaned


def sanitize_filename(filename: str) -> str:
    """Return a safe basename without directory traversal components."""
    base = Path(filename or "image.png").name
    safe = re.sub(r"[^a-zA-Z0-9._-]", "_", base)
    return safe[:120] or "image.png"


def validate_identifier(value: str, label: str = "identifier") -> str:
    """Validate IDs (user_id, session_id, image_id) against path injection or bad chars."""
    if not value or not SAFE_ID_RE.match(value):
        raise ValueError(f"Invalid {label} format.")
    return value


def generate_id(prefix: str) -> str:
    """Generate a URL-safe unique identifier with a readable prefix."""
    return f"{prefix}_{uuid.uuid4().hex[:16]}"
