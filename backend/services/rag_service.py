"""Multimodal RAG orchestration service connecting SQLite, ChromaDB, and Groq Vision."""

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from ai.groq_client import GroqVisionClient
from database.repository import DatabaseRepository
from utils.config import Settings
from utils.logger import logger
from utils.security import normalize_target_language, sanitize_text_input
from vectorstore.chroma_client import ChromaVectorStore


class ResourceNotFoundError(Exception):
    """Raised when a requested session or image does not exist for the user."""


class RAGPipelineService:
    """Coordinates image analysis, vector indexing, retrieval, and grounded VQA."""

    def __init__(
        self,
        settings: Settings,
        repo: DatabaseRepository,
        vectorstore: ChromaVectorStore,
        vision_client: GroqVisionClient,
    ):
        self.settings = settings
        self.repo = repo
        self.vectorstore = vectorstore
        self.vision_client = vision_client

    def analyze_image(
        self,
        user_id: str,
        image_id: str,
        session_id: Optional[str] = None,
        target_language: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Run Groq vision analysis in target_language, persist in SQLite, and index ChromaDB."""
        image = self.repo.get_image(image_id=image_id, user_id=user_id)
        if not image:
            raise ResourceNotFoundError("Image not found or access denied.")

        if session_id and image["session_id"] != session_id:
            raise ResourceNotFoundError("Image does not belong to the specified session.")

        image_path = Path(image["image_path"])
        if not image_path.exists():
            raise ResourceNotFoundError("Stored image file is missing on server.")

        session = self.repo.get_session(session_id=image["session_id"], user_id=user_id)
        fallback_lang = (session or {}).get("target_language") or "English"
        resolved_language = normalize_target_language(
            target_language if target_language is not None else fallback_lang
        )
        self.repo.update_session_target_language(
            session_id=image["session_id"], target_language=resolved_language
        )

        analysis = self.vision_client.analyze_image(
            image_path=image_path, target_language=resolved_language
        )
        analyzed_at = datetime.now(timezone.utc).isoformat()
        analysis_payload = {
            "image_id": image_id,
            "session_id": image["session_id"],
            "description": analysis["description"],
            "objects": analysis["objects"],
            "scene": analysis["scene"],
            "extracted_text": analysis["extracted_text"],
            "translated_extracted_text": analysis["translated_extracted_text"],
            "contextual_insights": analysis["contextual_insights"],
            "suggested_questions": analysis["suggested_questions"],
            "target_language": resolved_language,
            "model_used": analysis["model_used"],
            "analyzed_at": analyzed_at,
        }

        self.repo.save_image_analysis(image_id=image_id, analysis_payload=analysis_payload)

        # Generate Hugging Face embeddings and store in ChromaDB scoped to user & session
        self.vectorstore.index_analysis(
            user_id=user_id,
            session_id=image["session_id"],
            image_id=image_id,
            description=analysis_payload["description"],
            scene=analysis_payload["scene"],
            objects=analysis_payload["objects"],
            extracted_text=analysis_payload["extracted_text"],
            translated_extracted_text=analysis_payload["translated_extracted_text"],
            contextual_insights=analysis_payload["contextual_insights"],
        )
        return analysis_payload

    def ask_question(
        self,
        user_id: str,
        session_id: str,
        raw_question: str,
        include_rag: bool = True,
        target_language: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Answer a follow-up question in target_language using image + ChromaDB + history."""
        session = self.repo.get_session(session_id=session_id, user_id=user_id)
        if not session:
            raise ResourceNotFoundError("Session not found or access denied.")

        image = self.repo.get_image_by_session(session_id=session_id)
        if not image:
            raise ResourceNotFoundError("No uploaded image found for this session.")

        image_path = Path(image["image_path"])
        if not image_path.exists():
            raise ResourceNotFoundError("Stored image file is missing on server.")

        question = sanitize_text_input(raw_question)
        if not question:
            raise ValueError("Question cannot be empty.")

        resolved_language = normalize_target_language(
            target_language
            if target_language is not None
            else (session.get("target_language") or "English")
        )
        if resolved_language != session.get("target_language"):
            self.repo.update_session_target_language(
                session_id=session_id, target_language=resolved_language
            )

        # Retrieve semantically relevant context from ChromaDB strictly within user_id + session_id
        retrieved_context: List[Dict[str, Any]] = []
        if include_rag:
            retrieved_context = self.vectorstore.query_session_context(
                query=question,
                user_id=user_id,
                session_id=session_id,
                top_k=self.settings.rag_top_k,
            )

        analysis_summary = None
        if image.get("analysis_json"):
            try:
                analysis_summary = json.loads(image["analysis_json"])
            except json.JSONDecodeError:
                analysis_summary = None

        prior_messages = self.repo.list_messages(
            session_id=session_id, limit=self.settings.max_history_messages
        )

        ai_result = self.vision_client.answer_visual_question(
            image_path=image_path,
            question=question,
            history=prior_messages,
            retrieved_context=retrieved_context,
            analysis_summary=analysis_summary,
            target_language=resolved_language,
        )

        # Persist conversation turns only after successful inference
        self.repo.add_message(session_id=session_id, role="user", message_content=question)
        assistant_msg = self.repo.add_message(
            session_id=session_id,
            role="assistant",
            message_content=ai_result["answer"],
        )

        # Index Q&A memory in ChromaDB for future multi-turn retrieval
        try:
            self.vectorstore.add_qa_memory(
                user_id=user_id,
                session_id=session_id,
                image_id=image["image_id"],
                message_id=assistant_msg["message_id"],
                question=question,
                answer=ai_result["answer"],
            )
        except Exception as exc:
            logger.warning("Non-fatal error indexing Q&A memory: %s", exc)

        return {
            "session_id": session_id,
            "image_id": image["image_id"],
            "message_id": assistant_msg["message_id"],
            "question": question,
            "answer": ai_result["answer"],
            "target_language": resolved_language,
            "model_used": ai_result["model_used"],
            "retrieved_context": retrieved_context,
            "timestamp": assistant_msg["timestamp"],
        }

    def delete_session_and_assets(self, user_id: str, session_id: str) -> bool:
        """Delete session from SQLite, remove ChromaDB vectors, and unlink stored image file."""
        session = self.repo.get_session(session_id=session_id, user_id=user_id)
        if not session:
            return False

        image = self.repo.get_image_by_session(session_id=session_id)
        self.vectorstore.delete_session_vectors(session_id=session_id, user_id=user_id)
        deleted = self.repo.delete_session(session_id=session_id, user_id=user_id)

        if deleted and image and image.get("image_path"):
            img_path = Path(image["image_path"])
            try:
                if img_path.exists():
                    img_path.unlink()
            except OSError as exc:
                logger.warning("Could not delete image file %s: %s", img_path, exc)

        return deleted
