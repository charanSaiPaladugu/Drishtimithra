"""REST API routes for image upload, analysis, visual Q&A, history, and health."""

import json
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, Header, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import FileResponse

from ai.groq_client import GroqConfigurationError, GroqServiceError
from models.schemas import (
    AnalysisResult,
    AnalyzeRequest,
    AskRequest,
    AskResponse,
    DeleteSessionResponse,
    HealthResponse,
    HistoryResponse,
    ImageMetadata,
    MessageItem,
    SessionDetailResponse,
    SessionSummary,
    TranslateRequest,
    TranslateResponse,
    UploadResponse,
)
from services.image_service import ImageValidationError
from services.rag_service import ResourceNotFoundError
from utils.security import validate_identifier

router = APIRouter(prefix="/api", tags=["Multimodal AI"])


def get_container(request: Request):
    """Retrieve the initialized application service container from app state."""
    return request.app.state.container


def get_current_user_id(
    x_user_id: Optional[str] = Header(default="default_user", alias="X-User-Id")
) -> str:
    """Validate and return the caller's user identifier."""
    candidate = (x_user_id or "default_user").strip()
    try:
        return validate_identifier(candidate, label="X-User-Id")
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


def _build_image_metadata(row: dict) -> Optional[ImageMetadata]:
    if not row or not row.get("image_id"):
        return None
    return ImageMetadata(
        image_id=row["image_id"],
        session_id=row["session_id"],
        image_name=row["image_name"],
        image_url=f"/api/images/{row['image_id']}",
        mime_type=row.get("mime_type"),
        file_size=row.get("file_size"),
        uploaded_at=row["uploaded_at"],
    )


def _parse_stored_analysis(raw_json: Optional[str]) -> Optional[AnalysisResult]:
    if not raw_json:
        return None
    try:
        payload = json.loads(raw_json)
        return AnalysisResult(**payload)
    except Exception:
        return None


@router.get("/health", response_model=HealthResponse)
async def health_check(request: Request) -> HealthResponse:
    """Report backend readiness, model config, and storage status (never exposes secrets)."""
    container = get_container(request)
    sqlite_ok = container.db_manager.check_health()
    chroma_ok = container.vectorstore.check_health()
    overall = "healthy" if (sqlite_ok and chroma_ok) else "degraded"
    return HealthResponse(
        status=overall,
        app_name=container.settings.app_name,
        version=container.settings.app_version,
        groq_configured=container.settings.is_groq_configured,
        vision_model=container.settings.groq_vision_model,
        text_model=container.settings.groq_text_model,
        embedding_model=container.settings.hf_embedding_model,
        sqlite_status="connected" if sqlite_ok else "error",
        chromadb_status="connected" if chroma_ok else "error",
    )


@router.post("/upload", response_model=UploadResponse, status_code=status.HTTP_201_CREATED)
async def upload_image(
    request: Request,
    file: UploadFile = File(...),
    user_id: str = Depends(get_current_user_id),
) -> UploadResponse:
    """Upload and validate an image, returning session and image identifiers."""
    container = get_container(request)
    try:
        result = await container.image_service.process_upload(file=file, user_id=user_id)
        return UploadResponse(**result)
    except ImageValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/analyze", response_model=AnalysisResult)
async def analyze_image(
    payload: AnalyzeRequest,
    request: Request,
    user_id: str = Depends(get_current_user_id),
) -> AnalysisResult:
    """Analyze an uploaded image using Groq Vision and index embeddings in ChromaDB."""
    container = get_container(request)
    try:
        validate_identifier(payload.image_id, label="image_id")
        if payload.session_id:
            validate_identifier(payload.session_id, label="session_id")
        result = container.rag_service.analyze_image(
            user_id=user_id,
            image_id=payload.image_id,
            session_id=payload.session_id,
            language=payload.language,
        )
        return AnalysisResult(**result)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except ResourceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except GroqConfigurationError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except GroqServiceError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc


@router.post("/translate", response_model=TranslateResponse)
async def translate_texts(
    payload: TranslateRequest,
    request: Request,
    _user_id: str = Depends(get_current_user_id),
) -> TranslateResponse:
    """Translate workspace analysis, chat messages, and labels into the selected language."""
    container = get_container(request)
    try:
        result = container.vision_client.translate_texts(
            texts=payload.texts,
            target_language=payload.target_language,
        )
        return TranslateResponse(**result)
    except GroqConfigurationError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except GroqServiceError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc


@router.post("/transcribe")
async def transcribe_voice(
    request: Request,
    file: UploadFile = File(...),
    language: Optional[str] = Query(default=None),
    _user_id: str = Depends(get_current_user_id),
):
    """Transcribe browser-recorded speech audio via Groq Whisper."""
    container = get_container(request)
    audio_bytes = await file.read()
    if not audio_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty audio recording.")
    try:
        text = container.vision_client.transcribe_audio(
            audio_bytes=audio_bytes,
            filename=file.filename or "voice.webm",
            language=language,
        )
        return {"text": text, "model_used": "whisper-large-v3-turbo"}
    except GroqConfigurationError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except GroqServiceError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc


@router.post("/ask", response_model=AskResponse)
async def ask_question(
    payload: AskRequest,
    request: Request,
    user_id: str = Depends(get_current_user_id),
) -> AskResponse:
    """Answer a question about the uploaded image using RAG context, history, and VLM."""
    container = get_container(request)
    try:
        validate_identifier(payload.session_id, label="session_id")
        result = container.rag_service.ask_question(
            user_id=user_id,
            session_id=payload.session_id,
            raw_question=payload.question,
            include_rag=payload.include_rag,
            language=payload.language,
        )
        return AskResponse(**result)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except ResourceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except GroqConfigurationError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except GroqServiceError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc


@router.post("/translate", response_model=TranslateResponse)
async def translate_texts(
    payload: TranslateRequest,
    request: Request,
    _user_id: str = Depends(get_current_user_id),
) -> TranslateResponse:
    """Translate workspace analysis, chat messages, and labels into the selected language."""
    container = get_container(request)
    try:
        result = container.vision_client.translate_texts(
            texts=payload.texts,
            target_language=payload.target_language,
        )
        return TranslateResponse(**result)
    except GroqConfigurationError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except GroqServiceError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc


@router.post("/transcribe")
async def transcribe_voice(
    request: Request,
    file: UploadFile = File(...),
    language: Optional[str] = Query(default=None),
    _user_id: str = Depends(get_current_user_id),
):
    """Transcribe browser-recorded speech audio via Groq Whisper."""
    container = get_container(request)
    audio_bytes = await file.read()
    if not audio_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty audio recording.")
    try:
        text = container.vision_client.transcribe_audio(
            audio_bytes=audio_bytes,
            filename=file.filename or "voice.webm",
            language=language,
        )
        return {"text": text, "model_used": "whisper-large-v3-turbo"}
    except GroqConfigurationError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except GroqServiceError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc


@router.get("/history", response_model=HistoryResponse)
async def get_history(
    request: Request,
    user_id: str = Depends(get_current_user_id),
) -> HistoryResponse:
    """Retrieve all sessions and image summaries belonging to the current user."""
    container = get_container(request)
    rows = container.repo.list_sessions_for_user(user_id=user_id)
    summaries = []
    for row in rows:
        parsed_analysis = _parse_stored_analysis(row.get("analysis_json"))
        desc_preview = ""
        if parsed_analysis and parsed_analysis.description:
            desc_preview = parsed_analysis.description[:140]
        last_preview = (row.get("last_message_preview") or "")[:120]
        summaries.append(
            SessionSummary(
                session_id=row["session_id"],
                user_id=row["user_id"],
                created_at=row["created_at"],
                updated_at=row["updated_at"],
                image=_build_image_metadata(row),
                has_analysis=parsed_analysis is not None,
                description_preview=desc_preview,
                message_count=int(row.get("message_count") or 0),
                last_message_preview=last_preview,
            )
        )
    return HistoryResponse(user_id=user_id, sessions=summaries)


@router.get("/session/{session_id}", response_model=SessionDetailResponse)
async def get_session_detail(
    session_id: str,
    request: Request,
    user_id: str = Depends(get_current_user_id),
) -> SessionDetailResponse:
    """Retrieve a specific session with its image metadata, analysis, and messages."""
    container = get_container(request)
    try:
        validate_identifier(session_id, label="session_id")
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    session = container.repo.get_session(session_id=session_id, user_id=user_id)
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found.")

    image_row = container.repo.get_image_by_session(session_id=session_id)
    messages = container.repo.list_messages(session_id=session_id)

    return SessionDetailResponse(
        session_id=session["session_id"],
        user_id=session["user_id"],
        created_at=session["created_at"],
        updated_at=session["updated_at"],
        image=_build_image_metadata(image_row) if image_row else None,
        analysis=_parse_stored_analysis(image_row.get("analysis_json")) if image_row else None,
        messages=[MessageItem(**m) for m in messages],
    )


@router.delete("/session/{session_id}", response_model=DeleteSessionResponse)
async def delete_session(
    session_id: str,
    request: Request,
    user_id: str = Depends(get_current_user_id),
) -> DeleteSessionResponse:
    """Delete a session along with its SQLite rows, ChromaDB vectors, and stored image."""
    container = get_container(request)
    try:
        validate_identifier(session_id, label="session_id")
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    deleted = container.rag_service.delete_session_and_assets(
        user_id=user_id, session_id=session_id
    )
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found.")

    return DeleteSessionResponse(
        deleted=True,
        session_id=session_id,
        message="Session, chat history, vector embeddings, and uploaded image deleted.",
    )


@router.get("/images/{image_id}")
async def serve_uploaded_image(
    image_id: str,
    request: Request,
    user_id: Optional[str] = Query(default=None),
    x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
):
    """Serve a stored uploaded image after verifying caller ownership."""
    container = get_container(request)
    resolved_user = (x_user_id or user_id or "default_user").strip()
    try:
        validate_identifier(image_id, label="image_id")
        validate_identifier(resolved_user, label="user_id")
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    image_row = container.repo.get_image(image_id=image_id, user_id=resolved_user)
    if not image_row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found.")

    path = Path(image_row["image_path"])
    if not path.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image file missing.")

    return FileResponse(
        path=str(path),
        media_type=image_row.get("mime_type") or "application/octet-stream",
        filename=image_row.get("image_name"),
    )
