"""Groq Cloud Vision-Language Model client with safe image encoding and error handling."""

import base64
import io
import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

from groq import APIConnectionError, APIError, APITimeoutError, AuthenticationError, Groq, RateLimitError
from PIL import Image, ImageOps

from ai.prompts import (
    build_image_analysis_system_prompt,
    build_image_analysis_user_prompt,
    build_vqa_system_prompt,
    build_vqa_user_prompt,
)
from utils.config import Settings
from utils.logger import logger


class GroqConfigurationError(Exception):
    """Raised when the Groq API key is missing or invalidly configured."""


class GroqServiceError(Exception):
    """Raised when a Groq Cloud API request fails."""


def encode_image_to_data_uri(image_path: Path, max_dimension: int = 2048) -> str:
    """Safely open, resize if oversized, and base64-encode an image as a data URI."""
    path = Path(image_path)
    if not path.exists():
        raise FileNotFoundError(f"Image file not found: {path}")

    with Image.open(path) as img:
        img = ImageOps.exif_transpose(img)
        if max(img.size) > max_dimension:
            img.thumbnail((max_dimension, max_dimension), Image.Resampling.LANCZOS)

        fmt = (img.format or path.suffix.lstrip(".") or "PNG").upper()
        if fmt == "JPG":
            fmt = "JPEG"
        if fmt not in {"JPEG", "PNG", "WEBP"}:
            fmt = "PNG"

        if fmt == "JPEG" and img.mode in {"RGBA", "P", "LA"}:
            img = img.convert("RGB")

        buffer = io.BytesIO()
        save_kwargs: Dict[str, Any] = {"format": fmt}
        if fmt in {"JPEG", "WEBP"}:
            save_kwargs["quality"] = 90
        img.save(buffer, **save_kwargs)
        encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
        mime_type = f"image/{fmt.lower()}"
        return f"data:{mime_type};base64,{encoded}"


def _parse_json_payload(raw_text: str) -> Dict[str, Any]:
    """Parse structured JSON from model output, handling optional markdown fences."""
    cleaned = (raw_text or "").strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned)

    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        match = re.search(r"\{[\s\S]*\}", cleaned)
        if match:
            try:
                parsed = json.loads(match.group(0))
                if isinstance(parsed, dict):
                    return parsed
            except json.JSONDecodeError:
                pass

    # Fallback structure if the model responded in plain prose
    return {
        "description": cleaned or "Analysis completed, but structured fields could not be parsed.",
        "scene": "",
        "objects": [],
        "extracted_text": "",
        "translated_extracted_text": "",
        "contextual_insights": [],
        "suggested_questions": [
            "What are the main objects visible in this image?",
            "Can you describe the setting and context?",
            "Is there any readable text in this image?",
        ],
    }


def _normalize_analysis(payload: Dict[str, Any], target_language: str = "English") -> Dict[str, Any]:
    """Normalize parsed analysis JSON to guarantee consistent field types."""
    objects = payload.get("objects") or []
    if isinstance(objects, str):
        objects = [item.strip() for item in objects.split(",") if item.strip()]
    elif isinstance(objects, list):
        objects = [str(item).strip() for item in objects if str(item).strip()]
    else:
        objects = []

    insights = payload.get("contextual_insights") or []
    if isinstance(insights, str):
        insights = [insights.strip()] if insights.strip() else []
    elif isinstance(insights, list):
        insights = [str(item).strip() for item in insights if str(item).strip()]
    else:
        insights = []

    suggestions = payload.get("suggested_questions") or []
    if isinstance(suggestions, list):
        suggestions = [str(item).strip() for item in suggestions if str(item).strip()][:5]
    else:
        suggestions = []

    if not suggestions:
        suggestions = [
            "What key details stand out in this image?",
            "Can you explain the context or purpose of this scene?",
            "Is there any important text or symbol visible?",
        ]

    extracted_text = str(payload.get("extracted_text") or "").strip()
    translated_extracted_text = str(payload.get("translated_extracted_text") or "").strip()
    if extracted_text and not translated_extracted_text:
        translated_extracted_text = extracted_text

    return {
        "description": str(payload.get("description") or "").strip(),
        "scene": str(payload.get("scene") or "").strip(),
        "objects": objects,
        "extracted_text": extracted_text,
        "translated_extracted_text": translated_extracted_text,
        "contextual_insights": insights,
        "suggested_questions": suggestions,
        "target_language": target_language,
    }


class GroqVisionClient:
    """Wrapper over Groq Cloud SDK for multimodal vision analysis and VQA."""

    def __init__(self, settings: Settings, client: Optional[Any] = None):
        self.settings = settings
        self._client = client

    @property
    def vision_model(self) -> str:
        return self.settings.groq_vision_model

    @property
    def text_model(self) -> str:
        return self.settings.groq_text_model

    def _get_client(self) -> Any:
        if self._client is not None:
            return self._client
        if not self.settings.is_groq_configured:
            raise GroqConfigurationError(
                "GROQ_API_KEY is missing or not configured. Set GROQ_API_KEY in backend/.env."
            )
        self._client = Groq(
            api_key=self.settings.groq_api_key,
            timeout=self.settings.groq_timeout_seconds,
        )
        return self._client

    def _call_chat_completion(
        self,
        messages: List[Dict[str, Any]],
        temperature: float,
        model: Optional[str] = None,
        max_tokens: Optional[int] = None,
        response_format: Optional[Dict[str, str]] = None,
    ) -> str:
        """Execute a Groq chat completion call with unified exception translation."""
        client = self._get_client()
        kwargs: Dict[str, Any] = {
            "model": model or self.vision_model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens or self.settings.groq_max_tokens,
        }
        if response_format is not None:
            kwargs["response_format"] = response_format

        try:
            response = client.chat.completions.create(**kwargs)
            content = response.choices[0].message.content
            if not content:
                raise GroqServiceError("Groq API returned an empty response.")
            return content.strip()
        except GroqConfigurationError:
            raise
        except AuthenticationError as exc:
            logger.error("Groq authentication error: %s", exc)
            raise GroqConfigurationError("Invalid GROQ_API_KEY. Please verify your Groq credentials.") from exc
        except RateLimitError as exc:
            logger.warning("Groq rate limit exceeded: %s", exc)
            raise GroqServiceError("Groq API rate limit reached. Please retry shortly.") from exc
        except APITimeoutError as exc:
            logger.error("Groq API timeout: %s", exc)
            raise GroqServiceError("Groq API request timed out. Please try again.") from exc
        except APIConnectionError as exc:
            logger.error("Groq API connection failed: %s", exc)
            raise GroqServiceError("Unable to reach Groq Cloud API. Check network connectivity.") from exc
        except APIError as exc:
            logger.error("Groq API error: %s", exc)
            raise GroqServiceError(f"Groq Cloud API error: {exc}") from exc
        except Exception as exc:
            logger.exception("Unexpected error during Groq inference")
            raise GroqServiceError(f"Unexpected AI inference error: {exc}") from exc

    def analyze_image(
        self, image_path: Path, target_language: str = "English"
    ) -> Dict[str, Any]:
        """Generate structured description, objects, scene, dual-view OCR text, and insights."""
        data_uri = encode_image_to_data_uri(
            image_path, max_dimension=self.settings.max_image_dimension
        )
        messages = [
            {"role": "system", "content": build_image_analysis_system_prompt(target_language)},
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": build_image_analysis_user_prompt(target_language)},
                    {"type": "image_url", "image_url": {"url": data_uri}},
                ],
            },
        ]
        raw_output = self._call_chat_completion(
            messages,
            temperature=0.2,
            max_tokens=max(self.settings.groq_max_tokens, 2560),
        )
        normalized = _normalize_analysis(
            _parse_json_payload(raw_output), target_language=target_language
        )
        normalized["model_used"] = self.vision_model
        return normalized

    def answer_visual_question(
        self,
        image_path: Path,
        question: str,
        history: List[Dict[str, str]],
        retrieved_context: Optional[List[Dict[str, Any]]] = None,
        analysis_summary: Optional[Dict[str, Any]] = None,
        target_language: str = "English",
    ) -> Dict[str, Any]:
        """Answer a user question grounded in the original image, RAG context, and history."""
        data_uri = encode_image_to_data_uri(
            image_path, max_dimension=self.settings.max_image_dimension
        )

        messages: List[Dict[str, Any]] = [
            {"role": "system", "content": build_vqa_system_prompt(target_language)}
        ]

        max_turns = self.settings.max_history_messages
        for msg in history[-max_turns:]:
            role = msg.get("role", "user")
            if role in {"user", "assistant"} and msg.get("message_content"):
                messages.append({"role": role, "content": msg["message_content"]})

        user_prompt = build_vqa_user_prompt(
            question=question,
            retrieved_context=retrieved_context,
            analysis_summary=analysis_summary,
            target_language=target_language,
        )
        messages.append(
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": user_prompt},
                    {"type": "image_url", "image_url": {"url": data_uri}},
                ],
            }
        )

        answer = self._call_chat_completion(
            messages, temperature=self.settings.groq_temperature
        )
        return {
            "answer": answer,
            "model_used": self.vision_model,
            "target_language": target_language,
        }

    def list_available_models(self) -> List[str]:
        """Query Groq Cloud for currently available model IDs."""
        client = self._get_client()
        models = client.models.list()
        return [m.id for m in getattr(models, "data", [])]
