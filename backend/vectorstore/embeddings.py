"""Hugging Face embedding generation using sentence-transformers."""

from threading import Lock
from typing import List, Optional

from utils.logger import logger


class EmbeddingService:
    """Lazy-loaded Hugging Face sentence embedding service."""

    def __init__(self, model_name: str = "sentence-transformers/all-MiniLM-L6-v2"):
        self.model_name = model_name
        self._model = None
        self._lock = Lock()

    def _get_model(self):
        """Load the SentenceTransformer model on first use (preferring local cache)."""
        if self._model is None:
            with self._lock:
                if self._model is None:
                    logger.info("Loading Hugging Face embedding model: %s", self.model_name)
                    from sentence_transformers import SentenceTransformer

                    try:
                        self._model = SentenceTransformer(self.model_name, local_files_only=True)
                    except Exception:
                        self._model = SentenceTransformer(self.model_name)
                    logger.info("Embedding model loaded successfully.")
        return self._model

    def preload(self) -> None:
        """Warm up the embedding model in the background so first analysis is instant."""
        try:
            self._get_model()
        except Exception as exc:
            logger.warning("Background embedding preload failed: %s", exc)

    def embed_texts(self, texts: List[str]) -> List[List[float]]:
        """Generate normalized dense vector embeddings for a list of strings."""
        cleaned = [t.strip() for t in texts if t and t.strip()]
        if not cleaned:
            return []
        model = self._get_model()
        vectors = model.encode(cleaned, normalize_embeddings=True)
        return [vec.tolist() for vec in vectors]

    def embed_query(self, text: str) -> Optional[List[float]]:
        """Generate a normalized embedding for a single query string."""
        vectors = self.embed_texts([text])
        return vectors[0] if vectors else None
