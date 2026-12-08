"""Image validation, secure storage, and session initialization service."""

import io
from pathlib import Path
from typing import Any, Dict, Tuple

from fastapi import UploadFile
from PIL import Image, UnidentifiedImageError

from database.repository import DatabaseRepository
from utils.config import Settings
from utils.logger import logger
from utils.security import generate_id, normalize_target_language, sanitize_filename

FORMAT_TO_MIME = {
    "JPEG": ("jpg", "image/jpeg"),
    "PNG": ("png", "image/png"),
    "WEBP": ("webp", "image/webp"),
}


class ImageValidationError(Exception):
    """Raised when an uploaded file fails format, content, or size validation."""


class ImageService:
    """Handles secure upload validation, disk storage, and metadata persistence."""

    def __init__(self, settings: Settings, repo: DatabaseRepository):
        self.settings = settings
        self.repo = repo

    async def process_upload(
        self, file: UploadFile, user_id: str, target_language: str = "English"
    ) -> Dict[str, Any]:
        """Validate uploaded image bytes, save safely, and create SQLite session + image records."""
        resolved_language = normalize_target_language(target_language)
        if not file or not file.filename:
            raise ImageValidationError("No image file was provided.")

        safe_name = sanitize_filename(file.filename)
        ext = Path(safe_name).suffix.lower().lstrip(".")
        if ext not in self.settings.allowed_extensions_set:
            allowed = ", ".join(sorted(self.settings.allowed_extensions_set)).upper()
            raise ImageValidationError(
                f"Unsupported file type '.{ext or 'unknown'}'. Allowed formats: {allowed}."
            )

        raw_bytes = await file.read()
        file_size = len(raw_bytes)
        if file_size == 0:
            raise ImageValidationError("Uploaded file is empty.")

        if file_size > self.settings.max_upload_size_bytes:
            raise ImageValidationError(
                f"File size ({file_size / (1024 * 1024):.2f} MB) exceeds the {self.settings.max_upload_size_mb} MB limit."
            )

        canonical_ext, mime_type = self._verify_image_bytes(raw_bytes)

        session = self.repo.create_session(user_id=user_id, target_language=resolved_language)
        image_id = generate_id("img")
        stored_filename = f"{image_id}.{canonical_ext}"
        stored_path = (self.settings.resolved_upload_dir / stored_filename).resolve()

        # Guard against unexpected path escape
        if stored_path.parent != self.settings.resolved_upload_dir.resolve():
            raise ImageValidationError("Invalid storage path.")

        stored_path.write_bytes(raw_bytes)

        image_record = self.repo.create_image(
            session_id=session["session_id"],
            image_path=str(stored_path),
            image_name=safe_name,
            mime_type=mime_type,
            file_size=file_size,
            image_id=image_id,
        )
        logger.info(
            "Saved image %s (%s, %d bytes) for user=%s session=%s",
            image_id,
            mime_type,
            file_size,
            user_id,
            session["session_id"],
        )
        return {
            "session_id": session["session_id"],
            "user_id": user_id,
            "image_id": image_record["image_id"],
            "image_name": image_record["image_name"],
            "image_url": f"/api/images/{image_record['image_id']}",
            "mime_type": mime_type,
            "file_size": file_size,
            "target_language": resolved_language,
            "uploaded_at": image_record["uploaded_at"],
        }

    def _verify_image_bytes(self, raw_bytes: bytes) -> Tuple[str, str]:
        """Inspect actual image bytes using Pillow to prevent spoofed file extensions."""
        try:
            with Image.open(io.BytesIO(raw_bytes)) as img:
                img.verify()
            with Image.open(io.BytesIO(raw_bytes)) as img:
                fmt = (img.format or "").upper()
        except (UnidentifiedImageError, OSError, ValueError) as exc:
            raise ImageValidationError("Uploaded file is not a valid or supported image.") from exc

        if fmt not in FORMAT_TO_MIME:
            raise ImageValidationError(
                f"Unsupported image encoding '{fmt}'. Please upload JPG, JPEG, PNG, or WEBP."
            )
        return FORMAT_TO_MIME[fmt]
