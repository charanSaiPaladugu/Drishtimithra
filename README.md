<<<<<<< HEAD
# Multimodal Generative AI – Intelligent Image Understanding and Interaction Platform

A full-stack multimodal generative AI web application that enables users to upload images, generate structured visual descriptions, extract objects and visible text (OCR), index semantic embeddings with Hugging Face + ChromaDB, persist conversations in SQLite3, and chat interactively with images using Groq Cloud's vision-language model (`qwen/qwen3.8-27b`).

---

## Features

- **Modern Responsive UI**: React + Vite + Tailwind CSS dashboard with Dark/Light mode, drag-and-drop upload, lightbox zoom, loading states, and mobile drawer navigation.
- **Vision-Language Analysis (Groq Cloud)**: Generates detailed image descriptions, object tags, scene summaries, contextual insights, OCR text extraction, and suggested follow-up questions.
- **RAG Pipeline (Hugging Face + ChromaDB)**: Generates sentence embeddings with `sentence-transformers/all-MiniLM-L6-v2` and stores user/session-isolated chunks in ChromaDB to supplement VQA alongside the original image.
- **Relational Persistence (SQLite3)**: Stores `Users`, `Sessions`, `Images`, and `Messages` with cascading deletion and strict `X-User-Id` workspace isolation.
- **Security Hardening**: Pillow magic-byte image validation, file size limits, sanitized filenames/inputs, strict CORS, and backend-only `GROQ_API_KEY` handling.

---

## Project Structure

```
Multimodal-Generative-AI/
├── frontend/                  # React + Vite + Tailwind CSS UI
│   ├── src/
│   │   ├── components/        # Layout, LoadingSpinner
│   │   ├── hooks/             # useTheme, useWorkspace
│   │   ├── pages/             # Home, Upload, Workspace (Analysis+Chat), History, Settings
│   │   ├── services/          # REST API client
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── vercel.json
│   └── package.json
├── backend/                   # Python FastAPI REST API
│   ├── ai/                    # Groq Vision client & prompt templates
│   ├── database/              # SQLite3 schema & CRUD repository
│   ├── models/                # Pydantic schemas
│   ├── routes/                # FastAPI endpoints (/api/*)
│   ├── services/              # Image validation & RAG pipeline orchestration
│   ├── utils/                 # Config, logging, security helpers
│   ├── vectorstore/           # Hugging Face embedder & ChromaDB client
│   ├── tests/                 # Automated pytest suite
│   ├── main.py
│   ├── gunicorn.conf.py
│   ├── Dockerfile
│   ├── Procfile
│   ├── requirements.txt
│   └── .env.example
├── docs/
│   ├── architecture.md
│   ├── api_documentation.md
│   └── testing.md
├── render.yaml
├── .gitignore
└── README.md
```

---

## Local Setup

### 1. Backend Setup (FastAPI)

```bash
cd backend
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
```

Edit `backend/.env` and set your Groq API key (obtain one at <https://console.groq.com/keys>):

```env
GROQ_API_KEY=gsk_your_actual_key_here
GROQ_VISION_MODEL=qwen/qwen3.8-27b
```

Run the backend server:

```bash
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

### 2. Frontend Setup (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173> in your browser.

---

## Running Tests

### Backend Tests
```bash
cd backend
pytest -v
```

### Frontend Production Build
```bash
cd frontend
npm run build
```

---

## GitHub Setup Instructions

```bash
git init
git add .
git commit -m "Initial commit: Multimodal Generative AI Platform"
git branch -M main
git remote add origin https://github.com/<your-username>/Multimodal-Generative-AI.git
git push -u origin main
```

> Confirm `git status` never includes `.env`, `backend/data/`, or `node_modules/`.

---

## Deployment Instructions

### Backend Deployment (Render / Railway / VPS with Gunicorn)
1. Deploy the `backend/` directory (a sample `render.yaml`, `Procfile`, and `backend/Dockerfile` are included).
2. Start command:
   ```bash
   gunicorn main:app -c gunicorn.conf.py
   ```
3. Mount a persistent disk/volume to `backend/data` (or set `SQLITE_DB_PATH`, `CHROMA_PERSIST_DIR`, and `UPLOAD_DIR` to your persistent mount path) so SQLite, ChromaDB, and uploaded images persist across restarts.
4. Set environment variables on your hosting dashboard:
   - `GROQ_API_KEY=<your_groq_key>`
   - `GROQ_VISION_MODEL=qwen/qwen3.8-27b`
   - `GROQ_TEXT_MODEL=openai/gpt-oss-20b`
   - `HF_EMBEDDING_MODEL=sentence-transformers/all-MiniLM-L6-v2`
   - `CORS_ORIGINS=https://your-vercel-app.vercel.app`

### Frontend Deployment (Vercel)
1. Import the repository into Vercel and set the **Root Directory** to `frontend`.
2. `frontend/vercel.json` automatically configures Vite SPA rewrites (`/* -> /index.html`).
3. Set the Vercel Environment Variable:
   - `VITE_API_BASE_URL=https://your-backend-domain.onrender.com`
4. Redeploy and verify connectivity on the **Settings** page (`Backend & AI Service Status`).
=======
# Drishtimithra
>>>>>>> a7bf34cbe0066d54a7e6f401d21b712427a6c9e7
