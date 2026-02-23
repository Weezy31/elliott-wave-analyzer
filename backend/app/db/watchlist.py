"""CRUD operations for the symbol watchlist."""

from typing import Any

from app.db.connection import get_connection


def get_watchlist() -> list[dict[str, Any]]:
    """Get the full watchlist ordered by display_order."""
    with get_connection() as conn:
        cursor = conn.execute(
            "SELECT id, symbol, name, exchange, display_order, last_analysis_at "
            "FROM watchlist ORDER BY display_order ASC, added_at ASC"
        )
        return [dict(row) for row in cursor.fetchall()]


def add_to_watchlist(
    symbol: str,
    name: str | None = None,
    exchange: str | None = None,
) -> dict[str, Any]:
    """Add a symbol to the watchlist. Returns the created/existing item."""
    with get_connection() as conn:
        # Get next display_order
        cursor = conn.execute(
            "SELECT COALESCE(MAX(display_order), -1) + 1 FROM watchlist"
        )
        next_order = cursor.fetchone()[0]

        conn.execute(
            "INSERT OR IGNORE INTO watchlist (symbol, name, exchange, display_order) "
            "VALUES (?, ?, ?, ?)",
            (symbol.upper(), name, exchange, next_order),
        )

        cursor = conn.execute(
            "SELECT id, symbol, name, exchange, display_order, last_analysis_at "
            "FROM watchlist WHERE symbol = ?",
            (symbol.upper(),),
        )
        return dict(cursor.fetchone())


def remove_from_watchlist(symbol: str) -> bool:
    """Remove a symbol from the watchlist. Returns True if deleted."""
    with get_connection() as conn:
        cursor = conn.execute(
            "DELETE FROM watchlist WHERE symbol = ?", (symbol.upper(),)
        )
        return cursor.rowcount > 0


def update_last_analysis(symbol: str) -> bool:
    """Update the last_analysis_at timestamp for a symbol in the watchlist."""
    with get_connection() as conn:
        cursor = conn.execute(
            "UPDATE watchlist SET last_analysis_at = datetime('now') WHERE symbol = ?",
            (symbol.upper(),),
        )
        return cursor.rowcount > 0


def reorder_watchlist(symbol_order: list[str]) -> list[dict[str, Any]]:
    """Reorder the watchlist based on the provided symbol list."""
    with get_connection() as conn:
        for i, symbol in enumerate(symbol_order):
            conn.execute(
                "UPDATE watchlist SET display_order = ? WHERE symbol = ?",
                (i, symbol.upper()),
            )
    return get_watchlist()
