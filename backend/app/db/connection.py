"""SQLite connection management using Python's built-in sqlite3."""

import sqlite3
from pathlib import Path
from contextlib import contextmanager

DB_DIR = Path(__file__).resolve().parent.parent.parent / "data"
DB_PATH = DB_DIR / "elliott_wave.db"


def init_db() -> None:
    """Create the data directory and initialize the database schema."""
    DB_DIR.mkdir(parents=True, exist_ok=True)
    with get_connection() as conn:
        from app.db.migrations import run_migrations
        run_migrations(conn)


@contextmanager
def get_connection():
    """Context manager yielding a sqlite3 connection with WAL mode and Row factory."""
    conn = sqlite3.connect(str(DB_PATH), timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
