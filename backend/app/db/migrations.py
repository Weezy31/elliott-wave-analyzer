"""Simple version-based schema migrations for SQLite."""

import sqlite3

MIGRATIONS: dict[int, list[str]] = {
    1: [
        # Schema version tracking
        """CREATE TABLE IF NOT EXISTS schema_version (
            version INTEGER PRIMARY KEY,
            applied_at TEXT NOT NULL DEFAULT (datetime('now'))
        )""",

        # Manual annotations (wave labels, fibonacci, S/R zones) per symbol+timeframe
        """CREATE TABLE IF NOT EXISTS annotations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            symbol TEXT NOT NULL,
            timeframe TEXT NOT NULL CHECK(timeframe IN ('15m', '1h', '4h', '1d')),
            annotation_type TEXT NOT NULL CHECK(annotation_type IN ('wave_labels', 'fibonacci', 'sr_zones')),
            data TEXT NOT NULL,
            updated_at TEXT NOT NULL DEFAULT (datetime('now')),
            UNIQUE(symbol, timeframe, annotation_type)
        )""",
        "CREATE INDEX IF NOT EXISTS idx_annotations_lookup ON annotations(symbol, timeframe)",

        # Global user preferences (overlay toggles, analysis settings, last symbol/timeframe)
        """CREATE TABLE IF NOT EXISTS preferences (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )""",

        # Watchlist with display ordering
        """CREATE TABLE IF NOT EXISTS watchlist (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            symbol TEXT NOT NULL UNIQUE,
            name TEXT,
            exchange TEXT,
            display_order INTEGER NOT NULL DEFAULT 0,
            added_at TEXT NOT NULL DEFAULT (datetime('now'))
        )""",
        "CREATE INDEX IF NOT EXISTS idx_watchlist_order ON watchlist(display_order)",
    ],
    2: [
        "ALTER TABLE watchlist ADD COLUMN last_analysis_at TEXT",
    ],
    3: [
        # Recreate annotations table without CHECK constraint on annotation_type
        # to allow scenario-specific types like 'wave_labels_alt1', 'wave_labels_alt2'
        """CREATE TABLE IF NOT EXISTS annotations_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            symbol TEXT NOT NULL,
            timeframe TEXT NOT NULL CHECK(timeframe IN ('15m', '1h', '4h', '1d')),
            annotation_type TEXT NOT NULL,
            data TEXT NOT NULL,
            updated_at TEXT NOT NULL DEFAULT (datetime('now')),
            UNIQUE(symbol, timeframe, annotation_type)
        )""",
        "INSERT OR IGNORE INTO annotations_new (id, symbol, timeframe, annotation_type, data, updated_at) SELECT id, symbol, timeframe, annotation_type, data, updated_at FROM annotations",
        "DROP TABLE annotations",
        "ALTER TABLE annotations_new RENAME TO annotations",
        "CREATE INDEX IF NOT EXISTS idx_annotations_lookup ON annotations(symbol, timeframe)",
    ],
}


def get_current_version(conn: sqlite3.Connection) -> int:
    """Get the current schema version from the database."""
    try:
        cursor = conn.execute("SELECT MAX(version) FROM schema_version")
        row = cursor.fetchone()
        return row[0] if row and row[0] is not None else 0
    except sqlite3.OperationalError:
        # Table doesn't exist yet
        return 0


def run_migrations(conn: sqlite3.Connection) -> None:
    """Apply any pending schema migrations."""
    current = get_current_version(conn)
    for version in sorted(MIGRATIONS.keys()):
        if version > current:
            for sql in MIGRATIONS[version]:
                conn.execute(sql)
            conn.execute(
                "INSERT INTO schema_version (version) VALUES (?)", (version,)
            )
    conn.commit()
