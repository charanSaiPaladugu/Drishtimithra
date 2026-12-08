"""ChromaDB vector store client with strict session and user isolation."""

from pathlib import Path
from typing import Any, Dict, List, Optional

import chromadb

from utils.logger import logger
from vectorstore.embeddings import EmbeddingService


class ChromaVectorStore:
    """Stores and retrieves multimodal analysis embeddings in ChromaDB."""

    COLLECTION_NAME = "multimodal_image_context"

    def __init__(self, persist_dir: Path, embedding_service: EmbeddingService):
        self.persist_dir = Path(persist_dir)
        self.persist_dir.mkdir(parents=True, exist_ok=True)
        self.embedding_service = embedding_service
        self.client = chromadb.PersistentClient(path=str(self.persist_dir))
        self.collection = self.client.get_or_create_collection(
            name=self.COLLECTION_NAME,
            metadata={"hnsw:space": "cosine"},
        )

    def index_analysis(
        self,
        user_id: str,
        session_id: str,
        image_id: str,
        description: str,
        scene: str = "",
        objects: Optional[List[str]] = None,
        extracted_text: str = "",
        contextual_insights: Optional[List[str]] = None,
    ) -> int:
        """Chunk analysis output, compute Hugging Face embeddings, and store in ChromaDB."""
        chunks: List[Dict[str, str]] = []

        if description.strip():
            chunks.append({"kind": "description", "text": f"Image Description: {description.strip()}"})
        if scene.strip():
            chunks.append({"kind": "scene", "text": f"Scene & Setting: {scene.strip()}"})
        if objects:
            joined_objects = ", ".join(obj.strip() for obj in objects if obj.strip())
            if joined_objects:
                chunks.append({"kind": "objects", "text": f"Detected Objects: {joined_objects}"})
        if extracted_text.strip():
            chunks.append({"kind": "ocr_text", "text": f"Extracted Visible Text: {extracted_text.strip()}"})
        if contextual_insights:
            for idx, insight in enumerate(contextual_insights):
                if insight.strip():
                    chunks.append({"kind": f"context_{idx}", "text": f"Contextual Insight: {insight.strip()}"})

        if not chunks:
            return 0

        # Remove prior analysis chunks for this session before re-indexing
        self.delete_session_vectors(session_id=session_id, user_id=user_id)

        texts = [c["text"] for c in chunks]
        embeddings = self.embedding_service.embed_texts(texts)
        ids = [f"{session_id}_{image_id}_{c['kind']}" for c in chunks]
        metadatas = [
            {
                "user_id": user_id,
                "session_id": session_id,
                "image_id": image_id,
                "chunk_type": c["kind"],
            }
            for c in chunks
        ]

        self.collection.upsert(
            ids=ids,
            documents=texts,
            embeddings=embeddings,
            metadatas=metadatas,
        )
        logger.info("Indexed %d context chunks into ChromaDB for session=%s", len(chunks), session_id)
        return len(chunks)

    def add_qa_memory(
        self,
        user_id: str,
        session_id: str,
        image_id: str,
        message_id: str,
        question: str,
        answer: str,
    ) -> None:
        """Index a Q&A turn into session memory for richer multi-turn retrieval."""
        text = f"Previous Question: {question.strip()}\nPrevious Answer: {answer.strip()}"
        vector = self.embedding_service.embed_query(text)
        if not vector:
            return
        self.collection.upsert(
            ids=[f"{session_id}_{message_id}_qa"],
            documents=[text],
            embeddings=[vector],
            metadatas=[
                {
                    "user_id": user_id,
                    "session_id": session_id,
                    "image_id": image_id,
                    "chunk_type": "qa_memory",
                }
            ],
        )

    def query_session_context(
        self,
        query: str,
        user_id: str,
        session_id: str,
        top_k: int = 4,
        image_id: Optional[str] = None,
        min_score: float = 0.22,
    ) -> List[Dict[str, Any]]:
        """Perform semantic similarity search strictly scoped to user, session, and image."""
        if not query.strip():
            return []

        conditions: List[Dict[str, Any]] = [{"user_id": user_id}, {"session_id": session_id}]
        if image_id:
            conditions.append({"image_id": image_id})
        where_filter: Dict[str, Any] = {"$and": conditions}

        existing = self.collection.get(where=where_filter, include=[])
        existing_ids = existing.get("ids") or []
        if not existing_ids:
            return []

        query_vec = self.embedding_service.embed_query(query)
        if not query_vec:
            return []

        n_results = min(max(top_k * 2, top_k), len(existing_ids))
        results = self.collection.query(
            query_embeddings=[query_vec],
            n_results=n_results,
            where=where_filter,
            include=["documents", "metadatas", "distances"],
        )

        ids = (results.get("ids") or [[]])[0]
        docs = (results.get("documents") or [[]])[0]
        metas = (results.get("metadatas") or [[]])[0]
        dists = (results.get("distances") or [[]])[0]

        items: List[Dict[str, Any]] = []
        for idx, doc_id in enumerate(ids):
            distance = float(dists[idx]) if idx < len(dists) else 1.0
            score = max(0.0, min(1.0, 1.0 - distance))
            if score < min_score:
                continue
            items.append(
                {
                    "id": doc_id,
                    "text": docs[idx] if idx < len(docs) else "",
                    "score": round(score, 4),
                    "metadata": metas[idx] if idx < len(metas) else {},
                }
            )

        # Prefer primary visual analysis chunks over secondary qa_memory chunks
        items.sort(
            key=lambda it: (
                1 if it.get("metadata", {}).get("chunk_type") == "qa_memory" else 0,
                -it.get("score", 0.0),
            )
        )
        return items[:top_k]

    def delete_session_vectors(self, session_id: str, user_id: Optional[str] = None) -> None:
        """Delete all vectors belonging to a session (optionally scoped by user_id)."""
        if user_id:
            where_filter: Dict[str, Any] = {"$and": [{"user_id": user_id}, {"session_id": session_id}]}
        else:
            where_filter = {"session_id": session_id}
        try:
            self.collection.delete(where=where_filter)
        except Exception as exc:
            logger.warning("Failed deleting ChromaDB vectors for session=%s: %s", session_id, exc)

    def check_health(self) -> bool:
        """Verify ChromaDB client availability."""
        try:
            self.collection.count()
            return True
        except Exception as exc:
            logger.error("ChromaDB health check failed: %s", exc)
            return False
