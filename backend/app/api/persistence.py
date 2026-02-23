"""API router for persistence: annotations, preferences, and watchlist."""

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
from typing import Any, Optional

from app.db import annotations, preferences, watchlist

router = APIRouter()


# ==================== Pydantic Models ====================


class AnnotationSaveRequest(BaseModel):
    symbol: str
    timeframe: str
    wave_labels: Optional[list[dict]] = None
    fibonacci: Optional[list[dict]] = None
    sr_zones: Optional[list[dict]] = None


class AnnotationsResponse(BaseModel):
    symbol: str
    timeframe: str
    wave_labels: list[dict] = []
    fibonacci: list[dict] = []
    sr_zones: list[dict] = []


class PreferenceUpdateRequest(BaseModel):
    key: str
    value: Any


class PreferencesResponse(BaseModel):
    overlay_toggles: Optional[dict] = None
    analysis_settings: Optional[dict] = None
    last_symbol: Optional[str] = None
    last_timeframe: Optional[str] = None


class WatchlistItem(BaseModel):
    id: int
    symbol: str
    name: Optional[str] = None
    exchange: Optional[str] = None
    display_order: int
    last_analysis_at: Optional[str] = None


class WatchlistAddRequest(BaseModel):
    symbol: str
    name: Optional[str] = None
    exchange: Optional[str] = None


class WatchlistReorderRequest(BaseModel):
    symbols: list[str]


# ==================== Annotation Endpoints ====================


@router.get("/annotations/{symbol}", response_model=AnnotationsResponse)
async def get_annotations(
    symbol: str,
    timeframe: str = Query("1d", pattern="^(15m|1h|4h|1d)$"),
):
    """Load all saved annotations for a symbol+timeframe."""
    data = annotations.load_annotations(symbol, timeframe)
    return AnnotationsResponse(
        symbol=symbol.upper(),
        timeframe=timeframe,
        wave_labels=data.get("wave_labels", []),
        fibonacci=data.get("fibonacci", []),
        sr_zones=data.get("sr_zones", []),
    )


@router.put("/annotations/{symbol}", response_model=AnnotationsResponse)
async def save_annotations_endpoint(
    symbol: str,
    body: AnnotationSaveRequest,
):
    """Save annotations for a symbol+timeframe. Replaces existing data per type."""
    if body.wave_labels is not None:
        annotations.save_annotations(symbol, body.timeframe, "wave_labels", body.wave_labels)
    if body.fibonacci is not None:
        annotations.save_annotations(symbol, body.timeframe, "fibonacci", body.fibonacci)
    if body.sr_zones is not None:
        annotations.save_annotations(symbol, body.timeframe, "sr_zones", body.sr_zones)

    # Return the full saved state
    data = annotations.load_annotations(symbol, body.timeframe)
    return AnnotationsResponse(
        symbol=symbol.upper(),
        timeframe=body.timeframe,
        wave_labels=data.get("wave_labels", []),
        fibonacci=data.get("fibonacci", []),
        sr_zones=data.get("sr_zones", []),
    )


@router.delete("/annotations/{symbol}")
async def delete_annotations_endpoint(
    symbol: str,
    timeframe: str = Query("1d", pattern="^(15m|1h|4h|1d)$"),
    annotation_type: Optional[str] = Query(None),
):
    """Delete annotations for a symbol+timeframe. Optionally filter by type."""
    annotations.delete_annotations(symbol, timeframe, annotation_type)
    return {"status": "deleted"}


# ==================== Preference Endpoints ====================


@router.get("/preferences", response_model=PreferencesResponse)
async def get_preferences():
    """Load all user preferences."""
    prefs = preferences.load_all_preferences()
    return PreferencesResponse(
        overlay_toggles=prefs.get("overlay_toggles"),
        analysis_settings=prefs.get("analysis_settings"),
        last_symbol=prefs.get("last_symbol"),
        last_timeframe=prefs.get("last_timeframe"),
    )


@router.put("/preferences/{key}")
async def save_single_preference(key: str, body: PreferenceUpdateRequest):
    """Save a single preference by key."""
    preferences.save_preference(key, body.value)
    return {"status": "saved", "key": key}


@router.put("/preferences")
async def save_bulk_preferences(body: dict[str, Any]):
    """Save multiple preferences at once."""
    preferences.save_multiple(body)
    return {"status": "saved"}


# ==================== Watchlist Endpoints ====================


@router.get("/watchlist", response_model=list[WatchlistItem])
async def get_watchlist_endpoint():
    """Get the full watchlist ordered by display_order."""
    return watchlist.get_watchlist()


@router.post("/watchlist", response_model=WatchlistItem)
async def add_to_watchlist_endpoint(body: WatchlistAddRequest):
    """Add a symbol to the watchlist."""
    return watchlist.add_to_watchlist(body.symbol, body.name, body.exchange)


@router.delete("/watchlist/{symbol}")
async def remove_from_watchlist_endpoint(symbol: str):
    """Remove a symbol from the watchlist."""
    removed = watchlist.remove_from_watchlist(symbol)
    if not removed:
        raise HTTPException(status_code=404, detail="Symbol not in watchlist")
    return {"status": "removed", "symbol": symbol.upper()}


@router.post("/watchlist/{symbol}/analyzed")
async def mark_analyzed(symbol: str):
    """Mark a watchlist symbol as recently analyzed."""
    updated = watchlist.update_last_analysis(symbol)
    return {"status": "updated" if updated else "not_in_watchlist", "symbol": symbol.upper()}


@router.put("/watchlist/reorder", response_model=list[WatchlistItem])
async def reorder_watchlist_endpoint(body: WatchlistReorderRequest):
    """Reorder the watchlist by providing symbols in desired order."""
    return watchlist.reorder_watchlist(body.symbols)
