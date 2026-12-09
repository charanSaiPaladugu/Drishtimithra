"""FastAPI application entrypoint and dependency container."""

from contextlib import asynccontextmanager
from dataclasses import dataclass
from threading import Thread
from typing import Optional

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from ai.groq_client import GroqVisionClient
from database.db import DatabaseManager
from database.repository import DatabaseRepository
from routes.api import router as api_router
from services.image_service import ImageService
from services.rag_service import RAGPipelineService
from utils.config import Settings, get_settings
from utils.logger import configure_logging, logger
from vectorstore.chroma_client import ChromaVectorStore
from vectorstore.embeddings import EmbeddingService


@dataclass
class AppContainer:
    """Holds initialized application services for clean dependency management and testing."""

    settings: Settings
    db_manager: DatabaseManager
    repo: DatabaseRepository
    embedding_service: EmbeddingService
    vectorstore: ChromaVectorStore
    vision_client: GroqVisionClient
    image_service: ImageService
    rag_service: RAGPipelineService


def build_container(
    settings: Optional[Settings] = None,
    embedding_service: Optional[EmbeddingService] = None,
    vision_client: Optional[GroqVisionClient] = None,
) -> AppContainer:
    """Construct the backend service graph."""
    cfg = settings or get_settings()
    cfg.ensure_storage_dirs()
    configure_logging(cfg.log_level)

    db_manager = DatabaseManager(cfg.resolved_db_path)
    repo = DatabaseRepository(db_manager)
    embedder = embedding_service or EmbeddingService(model_name=cfg.hf_embedding_model)
    vectorstore = ChromaVectorStore(
        persist_dir=cfg.resolved_chroma_dir, embedding_service=embedder
    )
    groq_vision = vision_client or GroqVisionClient(settings=cfg)
    image_service = ImageService(settings=cfg, repo=repo)
    rag_service = RAGPipelineService(
        settings=cfg,
        repo=repo,
        vectorstore=vectorstore,
        vision_client=groq_vision,
    )
    return AppContainer(
        settings=cfg,
        db_manager=db_manager,
        repo=repo,
        embedding_service=embedder,
        vectorstore=vectorstore,
        vision_client=groq_vision,
        image_service=image_service,
        rag_service=rag_service,
    )


def create_app(container: Optional[AppContainer] = None) -> FastAPI:
    """FastAPI app factory supporting both production runtime and isolated test containers."""
    cfg = container.settings if container else get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if not getattr(app.state, "container", None):
            app.state.container = container or build_container(settings=cfg)
        embedder = getattr(app.state.container, "embedding_service", None)
        if hasattr(embedder, "preload"):
            Thread(target=embedder.preload, daemon=True).start()
        logger.info(
            "Started %s v%s (vision_model=%s, groq_configured=%s)",
            cfg.app_name,
            cfg.app_version,
            cfg.groq_vision_model,
            cfg.is_groq_configured,
        )
        yield
        logger.info("Shutting down %s", cfg.app_name)

    app = FastAPI(
        title=cfg.app_name,
        version=cfg.app_version,
        description="Multimodal Generative AI Platform for Intelligent Image Understanding and VQA.",
        lifespan=lifespan,
    )

    if container is not None:
        app.state.container = container

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins_list,
        allow_origin_regex=cfg.normalized_cors_origin_regex,
        allow_credentials=True,
        allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization", "X-User-Id"],
    )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception):
        logger.exception("Unhandled server exception: %s", exc)
        return JSONResponse(
            status_code=500,
            content={"detail": "An unexpected internal server error occurred."},
        )

    @app.get("/", tags=["Root"])
    async def root():
        return {
            "service": cfg.app_name,
            "version": cfg.app_version,
            "docs": "/docs",
            "health": "/api/health",
        }

    app.include_router(api_router)
    return app


app = create_app()
