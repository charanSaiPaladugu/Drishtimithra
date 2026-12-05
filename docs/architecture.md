# System Architecture — Multimodal Generative AI Platform

## 1. Overview

The **Multimodal Generative AI – Intelligent Image Understanding and Interaction Platform** is a full-stack Retrieval-Augmented Multimodal AI web application. Users upload images through a responsive React interface, analyze them using a Groq-hosted Vision-Language Model (`qwen/qwen3.8-27b`), index extracted visual descriptions and OCR text into ChromaDB using Hugging Face sentence embeddings (`sentence-transformers/all-MiniLM-L6-v2`), persist relational session/image/chat state in SQLite3, and engage in multi-turn grounded Visual Question Answering (VQA).

## 2. High-Level Architecture

```
+-------------------------------------------------------------------+
|                     React + Vite + Tailwind UI                    |
|  Home | Upload | Analysis & Chat | History | Settings             |
+---------------------------------+---------------------------------+
                                  | HTTPS / REST (JSON + Multipart)
                                  v
+-------------------------------------------------------------------+
|                     FastAPI Backend (Python)                      |
|  Routes: /api/upload, /api/analyze, /api/ask, /api/history,       |
|          /api/session/{id}, /api/images/{id}, /api/health         |
+--------+------------------------+------------------------+--------+
         |                        |                        |
         v                        v                        v
+------------------+   +----------------------+   +-----------------+
|   SQLite3 DB     |   |   RAG + VectorStore  |   |  Groq Cloud AI  |
| - Users          |   | - HF MiniLM-L6-v2    |   | - Vision Model  |
| - Sessions       |   | - ChromaDB (per      |   |   qwen3.8-27b   |
| - Images         |   |   session_id/user_id |   | - Base64 Image  |
| - Messages       |   |   metadata filter)   |   |   + VQA Prompts |
+------------------+   +----------------------+   +-----------------+
```

## 3. End-to-End Multimodal + RAG Workflow

1. **Upload & Validation (`POST /api/upload`)**:
   - Frontend validates extension (`jpg`, `jpeg`, `png`, `webp`) and size (`<= 10 MB`).
   - Backend validates file signature and decodes via Pillow (`Image.verify()`), prevents path traversal, stores image under `data/uploads/` with a UUID filename, creates a `Session` and `Image` record in SQLite under the active `user_id`.
2. **Vision Analysis (`POST /api/analyze`)**:
   - Backend loads the stored image, resizes oversized dimensions safely (`<= 2048px`) in memory if needed, encodes as a base64 data URI, and sends structured vision prompts to Groq (`qwen/qwen3.8-27b`).
   - Groq returns structured JSON covering: detailed image description, detected objects, scene & setting, extracted OCR text, contextual insights, and suggested follow-up questions.
3. **Embedding & Vector Indexing**:
   - Meaningful chunks (description, scene context, objects, extracted text) are embedded locally using Hugging Face `sentence-transformers/all-MiniLM-L6-v2` and stored in ChromaDB with `user_id`, `session_id`, and `image_id` metadata.
4. **Grounded Conversational VQA (`POST /api/ask`)**:
   - User questions are sanitized and checked for session ownership (`user_id`).
   - Backend embeds the question, queries ChromaDB filtered strictly by `session_id` and `user_id` (preventing cross-session/cross-user leakage), loads recent conversation history from SQLite, and sends **the original image + retrieved RAG context + conversation history + question** to the Groq vision-language model.
   - Both user question and assistant response are persisted in SQLite `Messages`.
5. **History & Retention (`GET /api/history`, `GET /api/session/{id}`, `DELETE /api/session/{id}`)**:
   - Deleting a session cascades across SQLite (`Messages`, `Images`, `Sessions`), deletes matching vectors from ChromaDB, and removes the stored image file from disk.

## 4. Security & Isolation Design

- **Zero Credential Exposure**: `GROQ_API_KEY` stays strictly in backend environment variables, never sent to frontend responses or persisted in SQLite.
- **Session Isolation**: Every session belongs to a `user_id` (`X-User-Id` header or default local workspace user). SQL queries and ChromaDB `where` filters enforce both `user_id` and `session_id`.
- **Upload Hardening**: Extension allowlist + Pillow image integrity check + byte size cap + randomized server-side storage names.
- **CORS & Input Sanitization**: Strict `CORS_ORIGINS` allowlist and control-character/length sanitization on all text inputs.
