"""CRUD operations for user preferences."""

import json
from typing import Any

from app.db.connection import get_connection


def save_preference(key: str, value: Any) -> None:
    """Upsert a single preference."""
    with get_connection() as conn:
        conn.execute(
            """INSERT INTO preferences (key, value, updated_at)
               VALUES (?, ?, datetime('now'))
               ON CONFLICT(key)
               DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at""",
            (key, json.dumps(value)),
        )


def load_preference(key: str, default: Any = None) -> Any:
    """Load a single preference by key. Returns default if not found."""
    with get_connection() as conn:
        cursor = conn.execute(
            "SELECT value FROM preferences WHERE key = ?", (key,)
        )
        row = cursor.fetchone()
        return json.loads(row["value"]) if row else default


def load_all_preferences() -> dict[str, Any]:
    """Load all preferences as a dict."""
    with get_connection() as conn:
        cursor = conn.execute("SELECT key, value FROM preferences")
        return {row["key"]: json.loads(row["value"]) for row in cursor.fetchall()}


def save_multiple(prefs: dict[str, Any]) -> None:
    """Save multiple preferences at once."""
    with get_connection() as conn:
        for key, value in prefs.items():
            conn.execute(
                """INSERT INTO preferences (key, value, updated_at)
                   VALUES (?, ?, datetime('now'))
                   ON CONFLICT(key)
                   DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at""",
                (key, json.dumps(value)),
            )
