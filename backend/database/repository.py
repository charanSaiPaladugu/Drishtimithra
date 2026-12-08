"""CRUD repository operations for Users, Sessions, Images, and Messages."""

import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from database.db import DatabaseManager
from utils.security import generate_id


def utc_now_iso() -> str:
    """Return current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).isoformat()


class DatabaseRepository:
    """Encapsulates all SQLite CRUD operations with user-scoped access checks."""

    def __init__(self, db_manager: DatabaseManager):
        self.db = db_manager

    # -------------------------------------------------------------------------
    # Users
    # -------------------------------------------------------------------------
    def ensure_user(
        self,
        user_id: str,
        username: Optional[str] = None,
        email: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Return an existing user or create a new user record."""
        with self.db.connection() as conn:
            row = conn.execute(
                "SELECT user_id, username, email, created_at FROM Users WHERE user_id = ?;",
                (user_id,),
            ).fetchone()
            if row:
                return dict(row)

            now = utc_now_iso()
            resolved_username = username or f"user_{user_id[:12]}"
            conn.execute(
                "INSERT INTO Users (user_id, username, email, created_at) VALUES (?, ?, ?, ?);",
                (user_id, resolved_username, email, now),
            )
            return {
                "user_id": user_id,
                "username": resolved_username,
                "email": email,
                "created_at": now,
            }

    # -------------------------------------------------------------------------
    # Sessions
    # -------------------------------------------------------------------------
    def create_session(
        self,
        user_id: str,
        session_id: Optional[str] = None,
        target_language: str = "English",
    ) -> Dict[str, Any]:
        """Create a new chat/analysis session owned by user_id."""
        self.ensure_user(user_id)
        sid = session_id or generate_id("sess")
        now = utc_now_iso()
        with self.db.connection() as conn:
            conn.execute(
                "INSERT INTO Sessions (session_id, user_id, target_language, created_at, updated_at) VALUES (?, ?, ?, ?, ?);",
                (sid, user_id, target_language, now, now),
            )
        return {
            "session_id": sid,
            "user_id": user_id,
            "target_language": target_language,
            "created_at": now,
            "updated_at": now,
        }

    def get_session(self, session_id: str, user_id: Optional[str] = None) -> Optional[Dict[str, Any]]:
        """Fetch a session by ID, optionally enforcing ownership by user_id."""
        with self.db.connection() as conn:
            if user_id:
                row = conn.execute(
                    "SELECT session_id, user_id, target_language, created_at, updated_at FROM Sessions WHERE session_id = ? AND user_id = ?;",
                    (session_id, user_id),
                ).fetchone()
            else:
                row = conn.execute(
                    "SELECT session_id, user_id, target_language, created_at, updated_at FROM Sessions WHERE session_id = ?;",
                    (session_id,),
                ).fetchone()
            return dict(row) if row else None

    def update_session_target_language(self, session_id: str, target_language: str) -> None:
        """Persist the active target output language on a session."""
        with self.db.connection() as conn:
            conn.execute(
                "UPDATE Sessions SET target_language = ?, updated_at = ? WHERE session_id = ?;",
                (target_language, utc_now_iso(), session_id),
            )

    def touch_session(self, session_id: str) -> None:
        """Update session updated_at timestamp."""
        with self.db.connection() as conn:
            conn.execute(
                "UPDATE Sessions SET updated_at = ? WHERE session_id = ?;",
                (utc_now_iso(), session_id),
            )

    def list_sessions_for_user(self, user_id: str) -> List[Dict[str, Any]]:
        """List all sessions for a user ordered by most recently updated."""
        with self.db.connection() as conn:
            rows = conn.execute(
                """
                SELECT s.session_id, s.user_id, s.target_language, s.created_at, s.updated_at,
                       i.image_id, i.image_name, i.image_path, i.mime_type, i.file_size,
                       i.analysis_json, i.uploaded_at,
                       (SELECT COUNT(*) FROM Messages m WHERE m.session_id = s.session_id) AS message_count,
                       (SELECT m.message_content FROM Messages m WHERE m.session_id = s.session_id
                        ORDER BY m.timestamp DESC LIMIT 1) AS last_message_preview
                FROM Sessions s
                LEFT JOIN Images i ON i.session_id = s.session_id
                WHERE s.user_id = ?
                ORDER BY s.updated_at DESC;
                """,
                (user_id,),
            ).fetchall()
            return [dict(r) for r in rows]

    def delete_session(self, session_id: str, user_id: str) -> bool:
        """Delete a session owned by user_id (cascades to Images and Messages)."""
        with self.db.connection() as conn:
            cursor = conn.execute(
                "DELETE FROM Sessions WHERE session_id = ? AND user_id = ?;",
                (session_id, user_id),
            )
            return cursor.rowcount > 0

    # -------------------------------------------------------------------------
    # Images
    # -------------------------------------------------------------------------
    def create_image(
        self,
        session_id: str,
        image_path: str,
        image_name: str,
        mime_type: str,
        file_size: int,
        image_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Store uploaded image metadata linked to a session."""
        iid = image_id or generate_id("img")
        now = utc_now_iso()
        with self.db.connection() as conn:
            conn.execute(
                """
                INSERT INTO Images (
                    image_id, session_id, image_path, image_name, mime_type, file_size, uploaded_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?);
                """,
                (iid, session_id, image_path, image_name, mime_type, file_size, now),
            )
        self.touch_session(session_id)
        return {
            "image_id": iid,
            "session_id": session_id,
            "image_path": image_path,
            "image_name": image_name,
            "mime_type": mime_type,
            "file_size": file_size,
            "analysis_json": None,
            "uploaded_at": now,
        }

    def get_image(self, image_id: str, user_id: Optional[str] = None) -> Optional[Dict[str, Any]]:
        """Fetch an image record by ID, optionally enforcing session owner user_id."""
        with self.db.connection() as conn:
            if user_id:
                row = conn.execute(
                    """
                    SELECT i.*, s.user_id
                    FROM Images i
                    JOIN Sessions s ON s.session_id = i.session_id
                    WHERE i.image_id = ? AND s.user_id = ?;
                    """,
                    (image_id, user_id),
                ).fetchone()
            else:
                row = conn.execute(
                    """
                    SELECT i.*, s.user_id
                    FROM Images i
                    JOIN Sessions s ON s.session_id = i.session_id
                    WHERE i.image_id = ?;
                    """,
                    (image_id,),
                ).fetchone()
            return dict(row) if row else None

    def get_image_by_session(self, session_id: str) -> Optional[Dict[str, Any]]:
        """Fetch the image associated with a session."""
        with self.db.connection() as conn:
            row = conn.execute(
                "SELECT * FROM Images WHERE session_id = ? ORDER BY uploaded_at DESC LIMIT 1;",
                (session_id,),
            ).fetchone()
            return dict(row) if row else None

    def save_image_analysis(self, image_id: str, analysis_payload: Dict[str, Any]) -> None:
        """Persist structured vision analysis JSON on the image record."""
        serialized = json.dumps(analysis_payload, ensure_ascii=False)
        with self.db.connection() as conn:
            conn.execute(
                "UPDATE Images SET analysis_json = ? WHERE image_id = ?;",
                (serialized, image_id),
            )
            row = conn.execute("SELECT session_id FROM Images WHERE image_id = ?;", (image_id,)).fetchone()
            if row:
                conn.execute(
                    "UPDATE Sessions SET updated_at = ? WHERE session_id = ?;",
                    (utc_now_iso(), row["session_id"]),
                )

    # -------------------------------------------------------------------------
    # Messages
    # -------------------------------------------------------------------------
    def add_message(
        self,
        session_id: str,
        role: str,
        message_content: str,
        message_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Insert a chat message into a session and refresh updated_at."""
        mid = message_id or generate_id("msg")
        now = utc_now_iso()
        with self.db.connection() as conn:
            conn.execute(
                """
                INSERT INTO Messages (message_id, session_id, role, message_content, timestamp)
                VALUES (?, ?, ?, ?, ?);
                """,
                (mid, session_id, role, message_content, now),
            )
            conn.execute(
                "UPDATE Sessions SET updated_at = ? WHERE session_id = ?;",
                (now, session_id),
            )
        return {
            "message_id": mid,
            "session_id": session_id,
            "role": role,
            "message_content": message_content,
            "timestamp": now,
        }

    def list_messages(self, session_id: str, limit: Optional[int] = None) -> List[Dict[str, Any]]:
        """Return messages for a session ordered chronologically."""
        with self.db.connection() as conn:
            if limit is not None and limit > 0:
                rows = conn.execute(
                    """
                    SELECT message_id, session_id, role, message_content, timestamp
                    FROM (
                        SELECT message_id, session_id, role, message_content, timestamp
                        FROM Messages
                        WHERE session_id = ?
                        ORDER BY timestamp DESC
                        LIMIT ?
                    ) sub
                    ORDER BY timestamp ASC;
                    """,
                    (session_id, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT message_id, session_id, role, message_content, timestamp
                    FROM Messages
                    WHERE session_id = ?
                    ORDER BY timestamp ASC;
                    """,
                    (session_id,),
                ).fetchall()
            return [dict(r) for r in rows]
