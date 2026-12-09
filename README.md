# Drishtimithra — Multimodal Generative AI Platform

**Drishtimithra** (`VisionRAG AI`) is a full-stack Retrieval-Augmented Multimodal Generative AI web application for intelligent image understanding, OCR extraction, semantic indexing, voice-assisted visual conversation, and multilingual workspace translation.

---

## Live Deployment URLs

| Service | Platform | Live URL |
|---|---|---|
| **Web Application (Frontend)** | Vercel | https://drishtimithra.vercel.app |
| **REST API (Backend)** | Railway | https://drishtimithra-backend-production.up.railway.app |
| **Backend Health Check** | Railway | https://drishtimithra-backend-production.up.railway.app/api/health |
| **Interactive API Docs (Swagger UI)** | Railway | https://drishtimithra-backend-production.up.railway.app/docs |

---

## Key Features

- **Multimodal Image Analysis & OCR:** Upload `JPG`, `JPEG`, `PNG`, or `WEBP` images (up to `10 MB`) to generate structured descriptions, scene context, detected object tags, contextual insights, OCR extracted text, and suggested follow-up questions via Groq Vision (`qwen/qwen3.8-27b`).
- **RAG-Grounded Visual Question Answering:** Indexes analysis and Q&A turns into persistent **ChromaDB** collections using local Hugging Face sentence embeddings (`sentence-transformers/all-MiniLM-L6-v2`), combining retrieved vector context with conversation history in **SQLite3** and automatic rate-limit fallback to `openai/gpt-oss-120b`.
- **Whole-Workspace Multilingual Translator:** Batch translation of UI labels, structured left-side image analysis, and chat messages across 17 languages (including English, Telugu, Hindi, Tamil, Kannada, Malayalam, Marathi, Bengali, Gujarati, Punjabi, Spanish, French, German, Portuguese, Arabic, Japanese, and Chinese) via `/api/translate`.
- **Voice Assistant & Speech Transcription:** Browser microphone recording transcribed via Groq Whisper (`whisper-large-v3-turbo` on `/api/transcribe`), combined with hands-free Web Speech text-to-speech playback.
- **Share Chat Export:** Interactive Share modal inside the workspace to copy formatted transcripts, export `.md` transcripts, generate self-contained `#shared=` read-only snapshot links, or invoke native OS sharing.
- **User Workspace Isolation & 3D Glass UI:** Per-user data scoping via `X-User-Id` (client-side workspace profiles on `/login` and `/settings`), responsive Desktop/Tablet/Mobile layout, Dark/Light theme support, blurred uploaded-image backdrop, and interactive 3D canvas/tilt effects.

---

## Technology Stack

- **Frontend:** React 18, Vite 6, Tailwind CSS v4, React Router v7, Lucide Icons
- **Backend:** Python 3.12, FastAPI, Gunicorn + Uvicorn Workers, Pydantic Settings
- **AI Inference & Speech:** Groq Cloud SDK (`qwen/qwen3.8-27b`, `openai/gpt-oss-120b`, `whisper-large-v3-turbo`)
- **Vector Store & Embeddings:** ChromaDB (`PersistentClient`), `sentence-transformers/all-MiniLM-L6-v2`, CPU-only PyTorch (`2.15.0+cpu` on Linux)
- **Database & Storage:** SQLite3 (WAL mode) + local/persistent volume image storage (`Pillow`)
- **Hosting:** Vercel (Frontend) + Railway with `/data` Persistent Volume (Backend)

---

## System Architecture

```text
+-----------------------------------------------------------------------+
|                    React + Vite + Tailwind (Vercel)                   |
|   Home (/) | Login (/login) | Upload (/upload) | Workspace | History  |
+-----------------------------------+-----------------------------------+
                                    | HTTPS / REST (JSON + Multipart)
                                    v
+-----------------------------------------------------------------------+
|               FastAPI + Gunicorn (Railway, 1 Worker)                  |
|  /api/health  /api/upload   /api/analyze    /api/ask                  |
|  /api/translate  /api/transcribe  /api/history  /api/session/{id}     |
|  /api/images/{image_id}                                               |
+----------+------------------------+------------------------+----------+
           |                        |                        |
           v                        v                        v
+--------------------+   +----------------------+   +-------------------+
|   SQLite3 (/data)  |   | ChromaDB + HF Embeds |   |   Groq Cloud AI   |
| - Users            |   | - all-MiniLM-L6-v2   |   | - qwen3.8-27b     |
| - Sessions         |   | - /data/chroma_db    |   | - gpt-oss-120b    |
| - Images           |   | - Per user & session |   | - whisper-v3-turbo|
| - Messages         |   |   vector isolation   |   |                   |
+--------------------+   +----------------------+   +-------------------+
```

See [docs/architecture.md](docs/architecture.md) for the complete end-to-end RAG workflow.

---

## Local Installation & Execution

### Prerequisites
- Python `3.12+`
- Node.js `18+` and `npm`
- A Groq Cloud API key from https://console.groq.com/keys

### 1. Backend Setup

```bash
cd backend
python -m venv .venv
```

Activate the virtual environment:

- **Windows PowerShell:** `.\.venv\Scripts\Activate.ps1`
- **macOS / Linux:** `source .venv/bin/activate`

Install dependencies and configure environment variables:

```bash
pip install -r requirements.txt
cp .env.example .env
# Edit backend/.env and set GROQ_API_KEY=<your_groq_api_key>
```

Run the FastAPI backend locally:

```bash
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

Vite serves the frontend at `http://localhost:5173` and automatically proxies `/api/*` requests to `http://127.0.0.1:8000` (configured in `frontend/vite.config.js`).

---

## Environment Variable Configuration

> **Security:** Never commit `.env` files or API keys to GitHub. Keep `GROQ_API_KEY` strictly on the backend host.

### Backend (`backend/.env.example`)

| Variable | Default / Production Example | Description |
|---|---|---|
| `GROQ_API_KEY` | *(secret)* | Groq Cloud API key (backend-only) |
| `GROQ_VISION_MODEL` | `qwen/qwen3.8-27b` | Vision-language model for analysis & VQA |
| `GROQ_TEXT_MODEL` | `openai/gpt-oss-120b` | Text model for translation & rate-limit fallback |
| `GROQ_TEMPERATURE` | `0.15` | Sampling temperature |
| `GROQ_MAX_TOKENS` | `1024` | Max output tokens per completion |
| `GROQ_TIMEOUT_SECONDS` | `45.0` | Groq API HTTP timeout |
| `HF_EMBEDDING_MODEL` | `sentence-transformers/all-MiniLM-L6-v2` | SentenceTransformer embedding model |
| `APP_ENV` | `production` | Runtime environment (`development` / `production`) |
| `WEB_CONCURRENCY` | `1` | Gunicorn worker count (`1` prevents OOM & DB locks) |
| `CORS_ORIGINS` | `https://drishtimithra.vercel.app` | Comma-separated allowed frontend origins |
| `CORS_ORIGIN_REGEX` | *(empty)* | Optional regex for preview origins |
| `SQLITE_DB_PATH` | `/data/app.db` | SQLite database file path |
| `CHROMA_PERSIST_DIR` | `/data/chroma_db` | ChromaDB persistence directory |
| `UPLOAD_DIR` | `/data/uploads` | Uploaded image storage directory |
| `LOG_LEVEL` | `INFO` | Application log level |

### Frontend (`frontend/.env.example`)

| Variable | Production Value | Description |
|---|---|---|
| `VITE_API_BASE_URL` | `https://drishtimithra-backend-production.up.railway.app` | Backend base URL (no trailing `/`; leave empty in local dev for Vite proxy) |

---

## Production Deployment

### Backend Deployment (Railway)
1. Create a Railway service connected to `charanSaiPaladugu/Drishtimithra` (`main` branch).
2. Set **Root Directory** to `/backend` (Railway automatically builds `backend/Dockerfile`, which installs CPU-only PyTorch `2.15.0+cpu` on Linux via `backend/requirements.txt`).
3. Set **Start Command** to `gunicorn main:app -c gunicorn.conf.py` (dynamically binds to `0.0.0.0:$PORT` with `WEB_CONCURRENCY=1`).
4. Set **Healthcheck Path** to `/api/health` and **Healthcheck Timeout** to `120`.
5. Attach a **Railway Volume** mounted at `/data` and set `SQLITE_DB_PATH=/data/app.db`, `CHROMA_PERSIST_DIR=/data/chroma_db`, and `UPLOAD_DIR=/data/uploads`.
6. Add `GROQ_API_KEY` and `CORS_ORIGINS=https://drishtimithra.vercel.app` in **Variables**, generate a public domain under **Networking**, and verify `/api/health` returns `200`.

### Frontend Deployment (Vercel)
1. Import `charanSaiPaladugu/Drishtimithra` (`main` branch) into Vercel.
2. Set **Root Directory** to `frontend` and **Framework Preset** to `Vite` (matches `frontend/vercel.json`, which configures `npm run build`, output directory `dist`, and SPA rewrites `/(.*) -> /index.html`).
3. Add **Environment Variable** `VITE_API_BASE_URL=https://drishtimithra-backend-production.up.railway.app` (without trailing slash; baked in at build time).
4. Deploy and ensure that exact `https://*.vercel.app` production origin is listed in Railway's `CORS_ORIGINS`.

---

## API Endpoints Summary

All user-scoped routes accept `X-User-Id` (defaulting to `default_user`). Full schemas and examples are in [docs/api_documentation.md](docs/api_documentation.md).

- `GET /` — Root service metadata
- `GET /api/health` — Backend readiness, SQLite/ChromaDB connection status, and Groq configuration check
- `POST /api/upload` — Validate and store image (`jpg`, `jpeg`, `png`, `webp`), creating a new session
- `POST /api/analyze` — Run Groq Vision analysis and index semantic chunks into ChromaDB
- `POST /api/ask` — Grounded VQA combining image, ChromaDB RAG chunks, and SQLite conversation history
- `POST /api/translate` — Batch translate UI labels, analysis fields, and chat messages
- `POST /api/transcribe` — Speech audio transcription via Groq Whisper (`whisper-large-v3-turbo`)
- `GET /api/history` — List sessions for the active `X-User-Id`
- `GET /api/session/{session_id}` — Fetch session image metadata, stored analysis, and chat messages
- `DELETE /api/session/{session_id}` — Delete session rows, ChromaDB embeddings, and uploaded image
- `GET /api/images/{image_id}` — Serve stored image after user ownership check

---

## Testing Instructions

Run the isolated backend unit & API test suite (`21` tests in `backend/tests/test_backend.py`):

```bash
cd backend
python -m pytest -v
```

Run the frontend production build verification:

```bash
cd frontend
npm run build
```

Additional testing notes are documented in [docs/testing.md](docs/testing.md).

---

## Troubleshooting

- **Frontend displays `API Offline` or CORS errors in DevTools:**
  Ensure `CORS_ORIGINS` on Railway exactly matches the Vercel origin (`https://drishtimithra.vercel.app`, without a trailing slash) and redeploy the backend.
- **Frontend shows `"API returned HTML instead of JSON"`:**
  `VITE_API_BASE_URL` is missing or empty in Vercel Environment Variables, causing `/api/*` requests to hit Vercel's SPA rewrite (`index.html`). Set `VITE_API_BASE_URL` and trigger a fresh Vercel rebuild.
- **Sessions or images reset after Railway redeploy:**
  Confirm a Railway Persistent Volume is mounted at `/data` and `SQLITE_DB_PATH`, `CHROMA_PERSIST_DIR`, and `UPLOAD_DIR` point inside `/data`.
- **High memory usage or ChromaDB write errors on Railway:**
  Verify `WEB_CONCURRENCY=1` is active (default in `backend/gunicorn.conf.py`) so only one worker loads PyTorch/SentenceTransformers and accesses embedded SQLite/ChromaDB.
- **Text-to-speech voice missing for regional languages:**
  Browser Web Speech (`speechSynthesis`) relies on OS/browser-installed TTS voices (Microsoft Edge provides broad Indian/international voice packs).
