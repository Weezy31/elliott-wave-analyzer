"""CRUD operations for manual annotations (wave labels, fibonacci, S/R zones)."""

import json
from typing import Any

from app.db.connection import get_connection


def save_annotations(
    symbol: str,
    timeframe: str,
    annotation_type: str,
    data: list[dict[str, Any]],
) -> None:
    """Upsert annotations. Replaces existing data for the given (symbol, timeframe, type) key."""
    with get_connection() as conn:
        conn.execute(
            """INSERT INTO annotations (symbol, timeframe, annotation_type, data, updated_at)
               VALUES (?, ?, ?, ?, datetime('now'))
               ON CONFLICT(symbol, timeframe, annotation_type)
               DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at""",
            (symbol.upper(), timeframe, annotation_type, json.dumps(data)),
        )


def load_annotations(
    symbol: str,
    timeframe: str,
    annotation_type: str | None = None,
) -> dict[str, list[dict[str, Any]]]:
    """Load annotations for a symbol+timeframe. Returns dict keyed by annotation_type."""
    with get_connection() as conn:
        if annotation_type:
            cursor = conn.execute(
                "SELECT annotation_type, data FROM annotations "
                "WHERE symbol = ? AND timeframe = ? AND annotation_type = ?",
                (symbol.upper(), timeframe, annotation_type),
            )
        else:
            cursor = conn.execute(
                "SELECT annotation_type, data FROM annotations "
                "WHERE symbol = ? AND timeframe = ?",
                (symbol.upper(), timeframe),
            )
        result: dict[str, list[dict[str, Any]]] = {}
        for row in cursor.fetchall():
            result[row["annotation_type"]] = json.loads(row["data"])
        return result


def delete_annotations(
    symbol: str,
    timeframe: str,
    annotation_type: str | None = None,
) -> None:
    """Delete annotations. If annotation_type is None, deletes all for symbol+timeframe."""
    with get_connection() as conn:
        if annotation_type:
            conn.execute(
                "DELETE FROM annotations "
                "WHERE symbol = ? AND timeframe = ? AND annotation_type = ?",
                (symbol.upper(), timeframe, annotation_type),
            )
        else:
            conn.execute(
                "DELETE FROM annotations WHERE symbol = ? AND timeframe = ?",
                (symbol.upper(), timeframe),
            )
