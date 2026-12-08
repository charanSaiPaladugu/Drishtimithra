"""Structured logging setup for the FastAPI backend."""

import logging
import sys


def configure_logging(level: str = "INFO") -> logging.Logger:
    """Configure root and application loggers with clean structured formatting."""
    numeric_level = getattr(logging, level.upper(), logging.INFO)
    log_format = "%(asctime)s | %(levelname)-8s | %(name)s | %(message)s"

    root_logger = logging.getLogger()
    if not root_logger.handlers:
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(logging.Formatter(log_format, datefmt="%Y-%m-%d %H:%M:%S"))
        root_logger.addHandler(handler)

    root_logger.setLevel(numeric_level)

    # Reduce noisy third-party library logs while preserving warnings/errors
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("chromadb").setLevel(logging.WARNING)
    logging.getLogger("sentence_transformers").setLevel(logging.WARNING)

    return logging.getLogger("multimodal_ai")


logger = configure_logging()
