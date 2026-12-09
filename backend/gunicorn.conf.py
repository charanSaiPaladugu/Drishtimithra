"""Gunicorn configuration for production FastAPI deployment."""

import os

bind = f"0.0.0.0:{os.getenv('PORT', '8000')}"
worker_class = "uvicorn.workers.UvicornWorker"
# Single worker avoids duplicating PyTorch/sentence-transformers RAM and prevents
# concurrent multi-process write locks on embedded ChromaDB and SQLite.
workers = int(os.getenv("WEB_CONCURRENCY", "1"))
timeout = 120
keepalive = 5
accesslog = "-"
errorlog = "-"
loglevel = os.getenv("LOG_LEVEL", "info").lower()
