"""Multimodal RAG orchestration service connecting SQLite, ChromaDB, and Groq Vision."""

import json
from datetime import datetime, timezone
from threading import Thread
from typing import Any, Dict, List, Optional

from ai.groq_client import GroqVisionClient
from database.repository import DatabaseRepository
from utils.config import Settings
from utils.logger import logger
from utils.security import sanitize_text_input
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
        language: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Run Groq vision analysis, persist in SQLite, and index embeddings into ChromaDB."""
        image = self.repo.get_image(image_id=image_id, user_id=user_id)
        if not image:
            raise ResourceNotFoundError("Image not found or access denied.")

        if session_id and image["session_id"] != session_id:
            raise ResourceNotFoundError("Image does not belong to the specified session.")

        image_path = self.settings.resolve_stored_image_path(image["image_path"])
        if not image_path.exists():
            raise ResourceNotFoundError("Stored image file is missing on server.")

        clean_language = sanitize_text_input(language) if language else None
        analysis = self.vision_client.analyze_image(
            image_path=image_path, language=clean_language
        )
        analyzed_at = datetime.now(timezone.utc).isoformat()
        analysis_payload = {
            "image_id": image_id,
            "session_id": image["session_id"],
            "description": analysis["description"],
            "objects": analysis["objects"],
            "scene": analysis["scene"],
            "extracted_text": analysis["extracted_text"],
            "contextual_insights": analysis["contextual_insights"],
            "suggested_questions": analysis["suggested_questions"],
            "model_used": analysis["model_used"],
            "analyzed_at": analyzed_at,
        }

        self.repo.save_image_analysis(image_id=image_id, analysis_payload=analysis_payload)

        # Generate Hugging Face embeddings and store in ChromaDB scoped to user & session.
        # If the lazy EmbeddingService is still warming up on cold start, index asynchronously
        # so the user gets their image analysis immediately instead of blocking 60-120s.
        embedder = getattr(self.vectorstore, "embedding_service", None)
        is_warming_up = hasattr(embedder, "_model") and getattr(embedder, "_model", None) is None

        def _do_index() -> None:
            try:
                self.vectorstore.index_analysis(
                    user_id=user_id,
                    session_id=image["session_id"],
                    image_id=image_id,
                    description=analysis_payload["description"],
                    scene=analysis_payload["scene"],
                    objects=analysis_payload["objects"],
                    extracted_text=analysis_payload["extracted_text"],
                    contextual_insights=analysis_payload["contextual_insights"],
                )
            except Exception as exc:
                logger.warning("Background vector indexing skipped: %s", exc)

        if is_warming_up:
            Thread(target=_do_index, daemon=True).start()
        else:
            _do_index()

        return analysis_payload

    def ask_question(
        self,
        user_id: str,
        session_id: str,
        raw_question: str,
        include_rag: bool = True,
        language: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Answer a follow-up question using original image + ChromaDB context + SQLite history."""
        session = self.repo.get_session(session_id=session_id, user_id=user_id)
        if not session:
            raise ResourceNotFoundError("Session not found or access denied.")

        image = self.repo.get_image_by_session(session_id=session_id)
        if not image:
            raise ResourceNotFoundError("No uploaded image found for this session.")

        image_path = self.settings.resolve_stored_image_path(image["image_path"])
        if not image_path.exists():
            raise ResourceNotFoundError("Stored image file is missing on server.")

        question = sanitize_text_input(raw_question)
        if not question:
            raise ValueError("Question cannot be empty.")

        clean_language = sanitize_text_input(language) if language else None

        # Retrieve semantically relevant context strictly scoped to user + session + image
        retrieved_context: List[Dict[str, Any]] = []
        if include_rag:
            retrieved_context = self.vectorstore.query_session_context(
                query=question,
                user_id=user_id,
                session_id=session_id,
                image_id=image["image_id"],
                top_k=self.settings.rag_top_k,
                min_score=self.settings.rag_min_score,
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
            language=clean_language,
        )

        # Persist conversation turns only after successful inference
        self.repo.add_message(session_id=session_id, role="user", message_content=question)
        assistant_msg = self.repo.add_message(
            session_id=session_id,
            role="assistant",
            message_content=ai_result["answer"],
        )

        # Index Q&A memory in ChromaDB for future multi-turn retrieval (skip uncertain refusals)
        lowered_answer = ai_result["answer"].lower()
        uncertain_markers = ("cannot be determined", "cannot determine", "not possible to identify")
        if not any(marker in lowered_answer for marker in uncertain_markers):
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
            img_path = self.settings.resolve_stored_image_path(image["image_path"])
            try:
                if img_path.exists():
                    img_path.unlink()
            except OSError as exc:
                logger.warning("Could not delete image file %s: %s", img_path, exc)

        return deleted
