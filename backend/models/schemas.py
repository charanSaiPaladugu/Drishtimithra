"""Pydantic request and response schemas for API validation."""

from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class ImageMetadata(BaseModel):
    image_id: str
    session_id: str
    image_name: str
    image_url: str
    mime_type: Optional[str] = None
    file_size: Optional[int] = None
    uploaded_at: str


class UploadResponse(BaseModel):
    session_id: str
    user_id: str
    image_id: str
    image_name: str
    image_url: str
    mime_type: str
    file_size: int
    uploaded_at: str


class AnalyzeRequest(BaseModel):
    image_id: str = Field(..., min_length=3, max_length=64)
    session_id: Optional[str] = Field(default=None, min_length=3, max_length=64)
    language: Optional[str] = Field(default=None, max_length=64)


class AnalysisResult(BaseModel):
    image_id: str
    session_id: str
    description: str
    objects: List[str] = Field(default_factory=list)
    scene: str = ""
    extracted_text: str = ""
    contextual_insights: List[str] = Field(default_factory=list)
    suggested_questions: List[str] = Field(default_factory=list)
    model_used: str
    analyzed_at: str


class AskRequest(BaseModel):
    session_id: str = Field(..., min_length=3, max_length=64)
    question: str = Field(..., min_length=1, max_length=4000)
    include_rag: bool = True
    language: Optional[str] = Field(default=None, max_length=64)


class RetrievedContextItem(BaseModel):
    id: str
    text: str
    score: float
    metadata: Dict[str, Any] = Field(default_factory=dict)


class AskResponse(BaseModel):
    session_id: str
    image_id: str
    message_id: str
    question: str
    answer: str
    model_used: str
    retrieved_context: List[RetrievedContextItem] = Field(default_factory=list)
    timestamp: str


class TranslateRequest(BaseModel):
    texts: List[str] = Field(..., min_length=1, max_length=60)
    target_language: str = Field(..., min_length=2, max_length=64)


class TranslateResponse(BaseModel):
    target_language: str
    translations: List[str] = Field(default_factory=list)
    model_used: str


class MessageItem(BaseModel):
    message_id: str
    session_id: str
    role: str
    message_content: str
    timestamp: str


class SessionSummary(BaseModel):
    session_id: str
    user_id: str
    created_at: str
    updated_at: str
    image: Optional[ImageMetadata] = None
    has_analysis: bool = False
    description_preview: str = ""
    message_count: int = 0
    last_message_preview: str = ""


class HistoryResponse(BaseModel):
    user_id: str
    sessions: List[SessionSummary] = Field(default_factory=list)


class SessionDetailResponse(BaseModel):
    session_id: str
    user_id: str
    created_at: str
    updated_at: str
    image: Optional[ImageMetadata] = None
    analysis: Optional[AnalysisResult] = None
    messages: List[MessageItem] = Field(default_factory=list)


class DeleteSessionResponse(BaseModel):
    deleted: bool
    session_id: str
    message: str


class HealthResponse(BaseModel):
    status: str
    app_name: str
    version: str
    groq_configured: bool
    vision_model: str
    text_model: str
    embedding_model: str
    sqlite_status: str
    chromadb_status: str
