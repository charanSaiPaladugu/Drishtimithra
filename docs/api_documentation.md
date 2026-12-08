# API Documentation

Base URL (Local Development): `http://127.0.0.1:8000`
Interactive OpenAPI / Swagger UI: `http://127.0.0.1:8000/docs`

All session-scoped endpoints accept an optional `X-User-Id` request header (alphanumeric, `_`, `-`, length 3–64, defaulting to `default_user`) to enforce multi-user data isolation.

---

## 1. Health Check
- **GET** `/api/health`
- **Response (`200 OK`)**:
```json
{
  "status": "healthy",
  "app_name": "Multimodal Generative AI Platform",
  "version": "1.0.0",
  "groq_configured": true,
  "vision_model": "qwen/qwen3.8-27b",
  "text_model": "openai/gpt-oss-20b",
  "embedding_model": "sentence-transformers/all-MiniLM-L6-v2",
  "sqlite_status": "connected",
  "chromadb_status": "connected"
}
```

---

## 2. Upload Image
- **POST** `/api/upload`
- **Content-Type**: `multipart/form-data`
- **Form Field**: `file` (`jpg`, `jpeg`, `png`, `webp`, max 10 MB)
- **Response (`201 Created`)**:
```json
{
  "session_id": "sess_a1b2c3d4e5f6g7h8",
  "user_id": "default_user",
  "image_id": "img_1234567890abcdef",
  "image_name": "receipt.png",
  "image_url": "/api/images/img_1234567890abcdef",
  "mime_type": "image/png",
  "file_size": 248192,
  "uploaded_at": "2026-12-05T08:15:00+00:00"
}
```
- **Error Responses**: `400 Bad Request` for unsupported file type, empty file, invalid/corrupt image bytes, or oversized payload.

---

## 3. Analyze Uploaded Image
- **POST** `/api/analyze`
- **Body**:
```json
{
  "image_id": "img_1234567890abcdef",
  "session_id": "sess_a1b2c3d4e5f6g7h8"
}
```
- **Response (`200 OK`)**:
```json
{
  "image_id": "img_1234567890abcdef",
  "session_id": "sess_a1b2c3d4e5f6g7h8",
  "description": "Detailed visual description...",
  "objects": ["object 1", "object 2"],
  "scene": "Setting summary",
  "extracted_text": "Visible OCR text",
  "contextual_insights": ["Insight 1", "Insight 2"],
  "suggested_questions": ["Question 1?", "Question 2?"],
  "model_used": "qwen/qwen3.8-27b",
  "analyzed_at": "2026-12-05T08:15:05+00:00"
}
```
- **Error Responses**:
  - `404 Not Found`: Image/session missing or belongs to another user.
  - `503 Service Unavailable`: `GROQ_API_KEY` missing or invalid.
  - `502 Bad Gateway`: Upstream Groq Cloud failure or rate limit.

---

## 4. Ask Visual Question (RAG + Multi-Turn VQA)
- **POST** `/api/ask`
- **Body**:
```json
{
  "session_id": "sess_a1b2c3d4e5f6g7h8",
  "question": "What text is written on the sign?",
  "include_rag": true
}
```
- **Response (`200 OK`)**:
```json
{
  "session_id": "sess_a1b2c3d4e5f6g7h8",
  "image_id": "img_1234567890abcdef",
  "message_id": "msg_abcdef1234567890",
  "question": "What text is written on the sign?",
  "answer": "The sign reads ...",
  "model_used": "qwen/qwen3.8-27b",
  "retrieved_context": [
    {
      "id": "sess_..._ocr_text",
      "text": "Extracted Visible Text: ...",
      "score": 0.8842,
      "metadata": {
        "user_id": "default_user",
        "session_id": "sess_a1b2c3d4e5f6g7h8",
        "image_id": "img_1234567890abcdef",
        "chunk_type": "ocr_text"
      }
    }
  ],
  "timestamp": "2026-12-05T08:16:00+00:00"
}
```

---

## 5. Conversation History
- **GET** `/api/history`
- Returns `user_id` and ordered `sessions` list with image metadata, analysis preview, and message counts.

---

## 6. Session Detail
- **GET** `/api/session/{session_id}`
- Returns full session metadata, uploaded image metadata, structured `analysis`, and chronological `messages`.

---

## 7. Delete Session
- **DELETE** `/api/session/{session_id}`
- Deletes SQLite session/image/message rows, removes ChromaDB vector embeddings for the session, and deletes the uploaded image file from disk.

---

## 8. Serve Uploaded Image
- **GET** `/api/images/{image_id}?user_id=default_user`
- Streams the stored image file after validating caller ownership (`X-User-Id` header or `user_id` query parameter).
