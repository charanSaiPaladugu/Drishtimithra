"""SQLite3 database connection and schema initialization."""

import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

from utils.logger import logger


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS Users (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    email TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS Sessions (
    session_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    target_language TEXT NOT NULL DEFAULT 'English',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES Users(user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS Images (
    image_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    image_path TEXT NOT NULL,
    image_name TEXT NOT NULL,
    mime_type TEXT,
    file_size INTEGER,
    analysis_json TEXT,
    uploaded_at TEXT NOT NULL,
    FOREIGN KEY (session_id) REFERENCES Sessions(session_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS Messages (
    message_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
    message_content TEXT NOT NULL,
    timestamp TEXT NOT NULL,
    FOREIGN KEY (session_id) REFERENCES Sessions(session_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_updated
    ON Sessions(user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_images_session
    ON Images(session_id);

CREATE INDEX IF NOT EXISTS idx_messages_session_time
    ON Messages(session_id, timestamp ASC);
"""


class DatabaseManager:
    """Manages SQLite connections and schema lifecycle."""

    def __init__(self, db_path: Path):
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.initialize()

    @contextmanager
    def connection(self) -> Iterator[sqlite3.Connection]:
        """Yield a SQLite connection with foreign keys enabled and automatic commit/rollback."""
        conn = sqlite3.connect(str(self.db_path), timeout=30.0)
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA foreign_keys = ON;")
            conn.execute("PRAGMA journal_mode = WAL;")
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def initialize(self) -> None:
        """Create tables and indexes if they do not exist, migrating columns safely."""
        with self.connection() as conn:
            conn.executescript(SCHEMA_SQL)
            columns = {
                row["name"]
                for row in conn.execute("PRAGMA table_info(Sessions);").fetchall()
            }
            if "target_language" not in columns:
                conn.execute(
                    "ALTER TABLE Sessions ADD COLUMN target_language TEXT NOT NULL DEFAULT 'English';"
                )
        logger.debug("SQLite database initialized at %s", self.db_path)

    def check_health(self) -> bool:
        """Verify database connectivity with a lightweight query."""
        try:
            with self.connection() as conn:
                conn.execute("SELECT 1;").fetchone()
            return True
        except Exception as exc:
            logger.error("SQLite health check failed: %s", exc)
            return False
