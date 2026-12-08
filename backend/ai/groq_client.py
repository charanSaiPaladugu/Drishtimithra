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
    IMAGE_ANALYSIS_SYSTEM_PROMPT,
    VQA_SYSTEM_PROMPT,
    build_image_analysis_user_prompt,
    build_text_fallback_prompt,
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
        save_kwargs: Dict[str, Any] = {"format": fmt, "optimize": True}
        if fmt in {"JPEG", "WEBP"}:
            save_kwargs["quality"] = 85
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
        "contextual_insights": [],
        "suggested_questions": [
            "What are the main objects visible in this image?",
            "Can you describe the setting and context?",
            "Is there any readable text in this image?",
        ],
    }


def _normalize_analysis(payload: Dict[str, Any]) -> Dict[str, Any]:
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

    return {
        "description": str(payload.get("description") or "").strip(),
        "scene": str(payload.get("scene") or "").strip(),
        "objects": objects,
        "extracted_text": str(payload.get("extracted_text") or "").strip(),
        "contextual_insights": insights,
        "suggested_questions": suggestions,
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
            max_retries=0,
        )
        return self._client

    def _call_chat_completion(
        self,
        messages: List[Dict[str, Any]],
        temperature: float,
        model_name: Optional[str] = None,
        max_tokens: Optional[int] = None,
        extra_kwargs: Optional[Dict[str, Any]] = None,
    ) -> str:
        """Execute a Groq chat completion call with unified exception translation."""
        client = self._get_client()
        target_model = model_name or self.vision_model
        kwargs: Dict[str, Any] = {
            "model": target_model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens or self.settings.groq_max_tokens,
        }
        if extra_kwargs:
            kwargs.update(extra_kwargs)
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
            logger.warning("Groq rate limit exceeded (%s): %s", target_model, exc)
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
        self, image_path: Path, language: Optional[str] = None
    ) -> Dict[str, Any]:
        """Generate structured description, objects, scene, OCR text, and insights."""
        data_uri = encode_image_to_data_uri(
            image_path, max_dimension=min(self.settings.max_image_dimension, 896)
        )
        user_prompt = build_image_analysis_user_prompt(language=language)
        messages = [
            {"role": "system", "content": IMAGE_ANALYSIS_SYSTEM_PROMPT},
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": user_prompt},
                    {"type": "image_url", "image_url": {"url": data_uri}},
                ],
            },
        ]
        raw_output = self._call_chat_completion(messages, temperature=0.1)
        normalized = _normalize_analysis(_parse_json_payload(raw_output))
        normalized["model_used"] = self.vision_model
        return normalized

    def answer_visual_question(
        self,
        image_path: Path,
        question: str,
        history: List[Dict[str, str]],
        retrieved_context: Optional[List[Dict[str, Any]]] = None,
        analysis_summary: Optional[Dict[str, Any]] = None,
        language: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Answer a user question grounded in the original image, RAG context, and chat history."""
        ocr_keywords = ("text", "read", "ocr", "word", "letter", "poster", "banner", "sign", "document", "number", "price", "label")
        needs_high_res = any(kw in question.lower() for kw in ocr_keywords)
        vqa_dim = self.settings.max_image_dimension if needs_high_res else min(self.settings.max_image_dimension, 896)

        data_uri = encode_image_to_data_uri(image_path, max_dimension=vqa_dim)

        history_messages: List[Dict[str, Any]] = []
        max_turns = self.settings.max_history_messages
        for msg in history[-max_turns:]:
            role = msg.get("role", "user")
            content_text = (msg.get("message_content") or "").strip()
            if role in {"user", "assistant"} and content_text:
                if role == "assistant" and len(content_text) > 500:
                    content_text = content_text[:500] + "..."
                history_messages.append({"role": role, "content": content_text})

        user_prompt = build_vqa_user_prompt(
            question=question,
            retrieved_context=retrieved_context,
            analysis_summary=analysis_summary,
            language=language,
        )
        vision_messages: List[Dict[str, Any]] = [
            {"role": "system", "content": VQA_SYSTEM_PROMPT},
            *history_messages,
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": user_prompt},
                    {"type": "image_url", "image_url": {"url": data_uri}},
                ],
            },
        ]

        try:
            answer = self._call_chat_completion(
                vision_messages,
                temperature=min(self.settings.groq_temperature, 0.2),
            )
            return {
                "answer": answer,
                "model_used": self.vision_model,
            }
        except GroqServiceError as exc:
            # If the vision model hits Groq's tight 7k ITPM limit and we already have
            # grounded analysis/RAG context for this image, seamlessly fall back to text_model.
            has_grounded_context = bool(
                (analysis_summary and analysis_summary.get("description")) or retrieved_context
            )
            if "rate limit" in str(exc).lower() and has_grounded_context and self.text_model:
                logger.info(
                    "Vision model rate-limited; falling back to grounded text model (%s)",
                    self.text_model,
                )
                fallback_prompt = build_text_fallback_prompt(
                    question=question,
                    retrieved_context=retrieved_context,
                    analysis_summary=analysis_summary,
                    language=language,
                )
                fallback_messages: List[Dict[str, Any]] = [
                    {"role": "system", "content": VQA_SYSTEM_PROMPT},
                    *history_messages,
                    {"role": "user", "content": fallback_prompt},
                ]
                answer = self._call_chat_completion(
                    fallback_messages,
                    temperature=min(self.settings.groq_temperature, 0.2),
                    model_name=self.text_model,
                    max_tokens=max(self.settings.groq_max_tokens, 1024),
                    extra_kwargs={"reasoning_effort": "low"} if "gpt-oss" in self.text_model else None,
                )
                return {
                    "answer": answer,
                    "model_used": self.text_model,
                }
            raise

    def list_available_models(self) -> List[str]:
        """Query Groq Cloud for currently available model IDs."""
        client = self._get_client()
        models = client.models.list()
        return [m.id for m in getattr(models, "data", [])]

    def translate_texts(self, texts: List[str], target_language: str) -> Dict[str, Any]:
        """Translate a batch of UI/chat/analysis strings into target_language using text_model."""
        lang = (target_language or "").strip()
        if not texts or not lang or lang.lower() in {"auto", "default"}:
            return {
                "target_language": lang or "Auto",
                "translations": list(texts),
                "model_used": self.text_model,
            }

        final_list: List[str] = list(texts)
        chunk_size = 15
        extra = {"reasoning_effort": "low"} if "gpt-oss" in self.text_model else None

        for start in range(0, len(texts), chunk_size):
            chunk = texts[start : start + chunk_size]
            indexed_map = {str(idx): txt for idx, txt in enumerate(chunk)}
            system_msg = (
                f"You are an accurate multilingual translator. Translate every value in the input JSON object "
                f"into {lang}. Preserve numbers, formatting, and meaning accurately. "
                f"Return ONLY valid JSON of the form {{\"translations\": [\"...\", ...]}} "
                f"containing exact {len(chunk)} translated strings in order 0..{len(chunk) - 1}."
            )
            raw = self._call_chat_completion(
                messages=[
                    {"role": "system", "content": system_msg},
                    {"role": "user", "content": json.dumps(indexed_map, ensure_ascii=False)},
                ],
                temperature=0.1,
                model_name=self.text_model,
                max_tokens=max(self.settings.groq_max_tokens, 4096),
                extra_kwargs=extra,
            )

            cleaned = raw.strip()
            if cleaned.startswith("```"):
                cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
                cleaned = re.sub(r"\s*```$", "", cleaned)

            parsed = None
            try:
                parsed = json.loads(cleaned)
            except json.JSONDecodeError:
                match = re.search(r"\{[\s\S]*\}", cleaned)
                if match:
                    try:
                        parsed = json.loads(match.group(0))
                    except json.JSONDecodeError:
                        parsed = None

            if isinstance(parsed, dict):
                if isinstance(parsed.get("translations"), list):
                    tr_list = [str(item) for item in parsed["translations"]]
                    for offset in range(min(len(chunk), len(tr_list))):
                        if tr_list[offset].strip():
                            final_list[start + offset] = tr_list[offset]
                else:
                    for offset in range(len(chunk)):
                        val = parsed.get(str(offset))
                        if val and str(val).strip():
                            final_list[start + offset] = str(val)

        return {
            "target_language": lang,
            "translations": final_list,
            "model_used": self.text_model,
        }

    def transcribe_audio(
        self, audio_bytes: bytes, filename: str = "voice.webm", language: Optional[str] = None
    ) -> str:
        """Transcribe recorded voice audio using Groq Whisper."""
        client = self._get_client()
        kwargs: Dict[str, Any] = {
            "file": (filename or "voice.webm", audio_bytes),
            "model": "whisper-large-v3-turbo",
            "response_format": "json",
        }
        if language and language.lower() not in {"auto", "default"}:
            iso = language.split("-")[0].strip().lower()
            if len(iso) == 2:
                kwargs["language"] = iso
        try:
            res = client.audio.transcriptions.create(**kwargs)
            return (getattr(res, "text", "") or "").strip()
        except Exception as exc:
            logger.error("Groq Whisper transcription failed: %s", exc)
            raise GroqServiceError(f"Voice transcription failed: {exc}") from exc
