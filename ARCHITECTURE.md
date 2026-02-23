# Architecture

## Overview

Local-only technical analysis app implementing Knox Ridley's Elliott Wave methodology. React 18 + TypeScript frontend communicates with a Python FastAPI backend via REST. No cloud dependencies — all data sourced from Yahoo Finance (15-min delayed, free).

## System Diagram

```
Browser (:5173)
    │
    ├─ Init (on mount) ────────────────────────────────┐
    │   GET /api/persist/preferences                    │
    │   GET /api/persist/watchlist                      │
    │                                                   │
    ├─ Phase 1 (parallel on symbol load) ──────────────┤
    │   GET /api/market/ohlcv/{symbol}                  │ Vite dev proxy
    │   GET /api/analysis/indicators/{symbol}            ├──→ FastAPI (:8000)
    │   GET /api/analysis/pivots/{symbol}               │        │
    │   GET /api/market/info/{symbol}                   │   ┌────┴─────┐
    │   GET /api/persist/annotations/{symbol}           │   │          │
    │                                                   │ market   analysis
    ├─ Phase 2+3 (follow-up, non-blocking) ────────────┘   │          │
    │   GET /api/analysis/wave-analysis/{symbol}        yfinance   indicators.py
    │       → pivots, fibs, S/R, waves,                            wave_analysis.py
    │         divergences, trend channels                           divergence.py
    │                                                         │
    └─ Persistence (fire-and-forget, debounced) ──────── /api/persist/
        PUT annotations, PUT preferences                      │
                                                          SQLite (WAL)
                                                     backend/data/elliott_wave.db
```

**Why the split:** Phase 1 data renders the chart in ~1s. Wave analysis may take 2–3s (larger lookback window, recursive wave detection). The split keeps the UI responsive.

## Data Flow

What happens when the user types a ticker:

1. `Header.tsx` search triggers `useAppStore.setSymbol(symbol)`
2. Store dispatches **4 parallel** requests: ohlcv, indicators, pivots, symbolInfo
3. Phase 1 data arrives → chart, volume, RSI, MACD panels render immediately
4. Store fires **non-blocking follow-up**: `fetchWaveAnalysis()` with current `analysisSettings`
5. Backend `wave-analysis` endpoint orchestrates: `detect_pivots()` → `detect_multi_degree_waves()` → `calculate_fibonacci()` → `detect_zones()` → `DivergenceDetector.detect_all()` → `calculate_trend_channels()`
6. Response arrives → `waveAnalysis` state updates → overlay `useEffect` hooks re-fire, rendering markers/lines/price-lines

**Settings change flow:** Slider adjust → `updateAnalysisSettings()` → re-fetches only wave-analysis (not market data or indicators) → chart overlays update.

## API Reference

### Market Data (`/api/market/`)

| Endpoint | Params | Response |
|----------|--------|----------|
| `GET /ohlcv/{symbol}` | `interval` (15m\|1h\|4h\|1d), `period` (1mo–max) | `MarketDataResponse` — OHLCV bars array |
| `GET /search?q=` | `q` (string, min 1 char) | `SymbolSearchResult[]` — symbol, name, exchange |
| `GET /info/{symbol}` | — | `SymbolInfo` — name, exchange, currency, sector |

### Analysis (`/api/analysis/`)

| Endpoint | Key Params | Response |
|----------|-----------|----------|
| `GET /indicators/{symbol}` | `interval`, `period` | RSI, MACD, OBV, MFI, MAs, composite_index |
| `GET /pivots/{symbol}` | `interval`, `period`, `threshold` (1.0–20.0) | Pivot points with strength scores |
| `GET /wave-analysis/{symbol}` | `interval`, `period`, `lookback` (3–20), `atr_multiplier` (0.5–5.0), `zone_threshold_pct` (0.5–5.0), `include_*` flags | Pivots, fibonacci, S/R zones, wave labels, divergences, trend channels |
| `GET /fibonacci/{symbol}` | `interval`, `period`, `start_timestamp?`, `end_timestamp?` | Auto (from pivots) or manual (from timestamps) fib levels |

**Note:** `wave-analysis` is the primary Phase 2+3 endpoint — it internally calls the wave analyzer, divergence detector, and fibonacci/S/R calculations in a single request to minimize round-trips. Response now includes an optional `scenarios` array with up to 3 `WaveScenario` objects (primary + alternatives), each with `wave_labels`, `confidence`, and `invalidation_price`.

## State Management

Zustand store (`useAppStore`) — single source of truth.

| Slice | Type | Default | Purpose |
|-------|------|---------|---------|
| `symbol` | `string \| null` | `null` | Current ticker |
| `symbolInfo` | `SymbolInfo \| null` | `null` | Company metadata |
| `timeframe` | `Timeframe` | `'1d'` | Active interval |
| `marketData` | `MarketDataResponse \| null` | `null` | OHLCV bars |
| `indicators` | `IndicatorsResponse \| null` | `null` | RSI, MACD, OBV, MFI, MAs, Composite |
| `pivots` | `PivotPoint[]` | `[]` | Standalone pivot points |
| `waveAnalysis` | `WaveAnalysisResponse \| null` | `null` | All Phase 2+3 overlay data |
| `overlays` | `OverlayToggles` | 17 booleans | Toggle visibility per overlay (includes logScale, obv, mfi) |
| `analysisSettings` | `AnalysisSettings` | `{lookback:5, atrMultiplier:1.5, zoneThresholdPct:1.5}` | Backend analysis params |
| `editMode` | `EditMode` | `'none'` | Drawing tool mode (none/select/addWave/addFib/addSR) |
| `manualWaveLabels` | `WaveLabel[]` | `[]` | User-placed wave labels |
| `manualFibonacci` | `FibonacciRetracement[]` | `[]` | User-drawn fib levels |
| `manualSRZones` | `SupportResistanceZone[]` | `[]` | User-drawn S/R zones |
| `watchlist` | `WatchlistItem[]` | `[]` | Saved favorite symbols |
| `isInitialized` | `boolean` | `false` | Guards one-time `initApp()` |
| `activeScenario` | `string` | `'primary'` | Active scenario tab (primary/alt1/alt2) |
| `scenarioViewMode` | `ScenarioViewMode` | `'single'` | Show one scenario or overlay all |
| `selectedAnnotation` | `SelectedAnnotation \| null` | `null` | Currently selected annotation for editing |
| `validationWarnings` | `WaveValidationWarning[]` | `[]` | Elliott Wave rule violations |

**Overlay defaults:** MAs on, volume on, RSI on, MACD on, pivots on, wave labels on. Fibonacci, S/R zones, composite index, divergences, trend channels, log scale, OBV, MFI default to off.

**Persistence:** Overlay toggles and analysis settings save to SQLite via debounced preferences writes. Manual annotations save via debounced annotation writes. Watchlist saves immediately on add/remove. `initApp()` restores all on mount.

## Component Tree

```
App
  ChartSyncProvider
    Header                      ← search bar, timeframe buttons, refresh, export
    │                              (mobile: compact mode with ☰ sidebar toggle)
    ├── ChartContainer          ← candlesticks, MAs, pivots, fibs, S/R,
    │   │                          waves, divergences, channels, manual overlays
    │   │                          select/drag/right-click editing, validation warnings
    │   └── ContextMenu         ← right-click menu for wave label editing
    ├── ResizeHandle            ← (hidden on mobile)
    ├── VolumeChart             ← (if overlays.volume)
    ├── ResizeHandle
    ├── RSIChart                ← (if overlays.rsi) + divergence trendlines
    ├── ResizeHandle
    ├── MFIChart                ← (if overlays.mfi) MFI(14) with 20/50/80 levels
    ├── ResizeHandle
    ├── MACDChart               ← (if overlays.macd) + divergence trendlines
    ├── ResizeHandle
    ├── CompositeChart          ← (if overlays.compositeIndex)
    └── OverlayControls         ← sidebar (desktop) / drawer (mobile)
          └── Watchlist         ← saved symbols, click to switch
```

All chart panels register with `ChartSyncContext` for crosshair and time-scale sync. Each panel uses `ResizeObserver` (throttled via `requestAnimationFrame`) for responsive sizing. Default panel heights: Volume 80px, RSI/MFI/MACD/Composite 120px each (reduced on mobile).

## Key Algorithms

**Pivot Detection (ATR-based)** — `WaveAnalyzer.detect_pivots()` in `wave_analysis.py`
Sliding window of `lookback` bars on each side. A high/low qualifies if it's the extreme in that window AND prominence >= `ATR * atr_multiplier`. The ATR filter prevents noise pivots in low-volatility ranges.

**Elliott Wave Detection** — `WaveAnalyzer.detect_wave_pattern()`
Scans all sequences of 6 alternating pivots. Validates against three inviolable rules: (1) Wave 2 cannot retrace 100% of Wave 1, (2) Wave 3 cannot be the shortest, (3) Wave 4 cannot overlap Wave 1 territory. Awards bonus confidence for Fibonacci ratios at each wave. Keeps the highest-scoring pattern.

**Corrective Pattern Detection** — `_find_corrective_wave()` dispatcher
Tries patterns in order of specificity: triangle → zigzag → flat → generic A-B-C. Triangle: 6 alternating pivots with contracting magnitudes (A-E). Zigzag: B retraces 50-78.6% of A, C extends >=61.8%. Flat: B retraces 80-138.2% of A (deep/expanded). Each label carries `corrective_type` field. `DEGREE_LABELS` has `"triangle"` key for 5-label formatting.

**Multi-Degree Recursion** — `detect_multi_degree_waves()`
Starts at Primary degree, finds best wave pattern, then for each adjacent impulse label pair, filters sub-pivots within that time range and recurses at the next lower degree. Max depth = 2 (Primary → Intermediate → Minor). Labels formatted per `DEGREE_LABELS` dict.

**Wave Count Scenarios** — `detect_wave_scenarios()` in `wave_analysis.py`
Returns up to 3 alternative wave count scenarios (primary, alt1, alt2). Uses `detect_wave_candidates()` which collects all valid impulse patterns (bullish + bearish) via `_find_impulse_wave_candidates()`, plus one corrective pattern. Candidates are ranked by validation score and deduplicated (4+ shared timestamps = too similar). Each scenario includes `invalidation_price` — for impulse waves, this is the wave-1 endpoint price (if price crosses this, the count is invalid). Frontend renders scenarios via tabs (single mode) or overlay (all visible with different marker shapes/opacity).

**Divergence Detection** — `DivergenceDetector` in `divergence.py`
Finds local extrema in both price and indicator (RSI/MACD histogram). Matches each price pivot to nearest-in-time indicator pivot. Scans consecutive matched pairs for 4 types: negative (bearish reversal), positive (bullish reversal), hidden_bearish (downtrend continuation), hidden_bullish (uptrend continuation). Returns up to 10 most recent per indicator.

**Composite Index** — `calculate_composite_index()` in `indicators.py`
`0.4 * normalized_RSI + 0.4 * normalized_MACD_histogram + 0.2 * normalized_OBV_slope`, scaled to [-100, +100]. RSI centered at 50 → [-1,1]. MACD normalized against rolling 20-bar range. OBV slope clipped at 95th percentile.

**Trend Channels** — `calculate_trend_channels()` in `wave_analysis.py`
Two channels per impulse wave set. Base: trendline from w0→w2, parallel through w1. Acceleration: trendline from w2→w4, parallel through w3.

**S/R Zones** — `detect_zones()` in `wave_analysis.py`
Merges 5 sources: (1) pivot clustering — groups pivots within `zone_threshold_pct`, strength = pivot_count/5. (2) Volume profile nodes — bins price range into 50 buckets, finds >1.5x average volume. (3) Unfilled price gaps — scans consecutive bars for gaps >0.3%, checks if filled. (4) MA confluence — clusters where 2+ moving averages (EMA8/20/55, SMA200) converge within 1%. (5) Fibonacci confluence — fib retracements from multiple swing pairs, clusters within 0.5%. Each zone has `source` field. Overlapping zones from different sources get +0.2 strength boost via `_merge_overlapping_zones()`. Top 15 zones returned.

**MFI (Money Flow Index)** — `calculate_mfi()` in `indicators.py`
Standard 14-period formula: typical_price = (H+L+C)/3, raw_money_flow = typical_price * volume, positive/negative flow sums over 14 bars, MFI = 100 - 100/(1 + money_ratio). Returns values 0–100.

## Rendering Patterns

How each overlay type maps to TradingView Lightweight Charts API:

| Overlay | Chart API | Lifecycle |
|---------|-----------|-----------|
| Moving Averages | `addLineSeries()` | Persistent, toggled via `visible` |
| Pivots, Wave Labels | `setMarkers()` on candle series | Rebuilt every render, must be time-sorted |
| Fibonacci levels | `createPriceLine()` on candle series | Stored in `__fibLines`, removed via `removePriceLine()` |
| S/R Zones | `createPriceLine()` on candle series | Stored in `__srLines`, same cleanup pattern |
| Divergences | `addLineSeries()` with 2-point data | Stored in `divLinesRef`, removed via `chart.removeSeries()` |
| Trend Channels | `addLineSeries()` with 2-point data | Stored in `channelLinesRef`, same cleanup |
| Manual overlays | Same methods as auto, distinct colors/styles | Persisted to SQLite, loaded on symbol/timeframe change |
| Selected annotation | Yellow highlight on marker, `▸label◂` text | Re-rendered via `selectedAnnotation` in `sortedMarkers` deps |
| Invalidation price | `createPriceLine()` red dashed | Stored as `__invalidationLine`, cleaned each cycle |
| Validation warnings | Absolute-positioned divs over chart | React state, shown on top-left corner |
| Context menu | `ContextMenu.tsx` absolute-positioned | Opens on right-click near label, closes on click-outside/Escape |

**Why different methods:** Markers work for point annotations. Price lines work for horizontal levels. For diagonal lines (divergences, channels), the only option is a separate LineSeries with 2 data points.

## Manual Editing (Select Mode)

When `editMode === 'select'`, ChartContainer enables advanced annotation editing:

| Interaction | Behavior |
|-------------|----------|
| Click near label (30px) | Selects it — highlighted yellow |
| Click empty area | Deselects |
| Drag selected label | Repositions to new timestamp/price (5px dead zone) |
| Right-click near label | Opens context menu: Change Degree, Edit Label, Delete |
| Double-click anywhere | Quick-add wave label (works in select or none mode) |

**Validation rules** (checked after add/move, non-blocking yellow/red warnings):
1. Wave 2 must not retrace >100% of Wave 1
2. Wave 3 must not be the shortest impulse wave
3. Wave 4 must not overlap Wave 1 territory

## Persistence Layer (Phase 4)

### Database
SQLite via Python built-in `sqlite3` — zero extra dependencies. WAL mode for concurrent reads.

**Location:** `backend/data/elliott_wave.db` (auto-created on startup)

**Tables:**
| Table | Purpose |
|-------|---------|
| `annotations` | Manual wave labels, fibonacci, S/R zones per symbol+timeframe. JSON `data` column. UNIQUE on (symbol, timeframe, annotation_type) |
| `preferences` | Key-value store for overlay toggles, analysis settings, last symbol/timeframe. JSON values. |
| `watchlist` | Favorite symbols with display_order and last_analysis_at timestamp |
| `schema_version` | Migration version tracking |

**Schema migrations:** `backend/app/db/migrations.py` — version-tracked, applied automatically on startup via `init_db()`. Current: v1 (initial schema), v2 (watchlist `last_analysis_at` column), v3 (remove CHECK constraint on `annotation_type` for scenario-specific types).

### Persistence API (`/api/persist/`)

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/annotations/{symbol}` | GET | Load saved annotations (optional `?timeframe=`) |
| `/annotations/{symbol}` | PUT | Upsert annotations by type |
| `/annotations/{symbol}` | DELETE | Delete annotations |
| `/preferences` | GET | Load all saved preferences |
| `/preferences/{key}` | PUT | Save single preference |
| `/preferences` | PUT | Save multiple preferences at once |
| `/watchlist` | GET | Get ordered watchlist |
| `/watchlist` | POST | Add symbol to watchlist |
| `/watchlist/{symbol}` | DELETE | Remove from watchlist |
| `/watchlist/{symbol}/analyzed` | POST | Update last_analysis_at timestamp |
| `/watchlist/reorder` | PUT | Reorder watchlist items |

### Frontend Persistence Flow
1. **App init:** `initApp()` loads preferences → merges overlay toggles + analysis settings → loads watchlist → auto-loads last symbol/timeframe
2. **Annotation saves:** Debounced (500ms). Any change to manual wave labels, fibonacci, or S/R zones triggers `debouncedSaveAnnotations()` which batches saves to `/api/persist/annotations/{symbol}`
3. **Preference saves:** Debounced (1000ms). Overlay toggles and analysis settings trigger `debouncedSavePreferences()`
4. **Symbol change:** Saves `last_symbol` preference, loads annotations from DB (instead of clearing)

## Export

**ExportOptions interface** (`exportChart.ts`): Configurable `watermark`, `scenarioName`, `brandingText`, `includeMultiTfSummary`, and `multiTfData` fields. Scenario name defaults to `"Primary"` (will be updated when GAP 1 wave scenarios are implemented).

**PNG:** `html2canvas` captures the `#chart-panels` DOM element at 2x scale, adds watermark + scenario name (bottom-right, 15% opacity), optional branding text above. Dynamic import — not in the initial bundle.

**PDF:** `html2canvas` + `jsPDF`. Landscape A4 with title including scenario name (e.g., "SPY — 1d Analysis (Primary)"), timestamp, chart image, watermark, and optional branding text. Also dynamically imported.

**PDF (Multi-TF):** Same as PDF but appends a multi-timeframe summary table. Fetches wave analysis for all 4 timeframes (15m, 1h, 4h, 1d) in parallel via `Promise.allSettled()`. Table columns: Timeframe, Trend (color-coded: green=bullish, red=bearish), Wave Count, Confidence%. Failed fetches gracefully show "N/A". Header export dropdown has 3 options: "Export PNG", "Export PDF", "PDF (Multi-TF)".

## Mobile Responsive

**Breakpoints:** Mobile < 640px, Tablet 640–1023px, Desktop 1024px+

**Hook:** `useMediaQuery(query)` in `frontend/src/hooks/useMediaQuery.ts` with convenience `useIsMobile()` and `useIsTablet()`.

**Adaptations:**
- **Mobile:** Sidebar becomes slide-out drawer (CSS translate transition + backdrop). Header collapses to: search icon (expandable), symbol, timeframe dropdown, hamburger menu. Chart panels use fixed reduced heights (300px main, 60–80px sub-panels). No resize handles. Pinch-to-zoom enabled on all chart panels (`handleScale.pinch: true` + `touch-action: manipulation` CSS). Zoom propagates across all panels via ChartSyncContext.
- **Tablet:** Sidebar width reduced from 160px to 144px.
- **Desktop:** Full layout unchanged.

## Performance Optimizations

- **Backend TTL cache:** yfinance downloads cached for 30 seconds in `_download_cache` dict. Prevents redundant downloads when settings sliders trigger rapid re-fetches. Cache keys: `{symbol}|{interval}|{period}`.
- **Split overlay effects:** ChartContainer's single large useEffect split into 3: markers (with `useMemo`), fibonacci price lines, S/R price lines. Each runs only when its specific data changes.
- **ResizeObserver throttling:** All 5 chart components use `requestAnimationFrame` to coalesce resize events, preventing excessive `chart.applyOptions()` calls during window resize.

## Conventions

(Carried from above, updated:)
- All timestamps: Unix seconds (not milliseconds)
- All prices: rounded to 4 decimal places
- Backend: `dataclass` for internal models, Pydantic `BaseModel` for API schemas
- Frontend types mirror backend Pydantic models (in `types/index.ts`)
- Chart colors: background `#1E1E1E`, up `#26A69A`, down `#EF5350`
- Wave label colors by degree: Primary `#00BCD4`, Intermediate `#4FC3F7`, Minor `#81D4FA`
- yfinance runs in `ThreadPoolExecutor(4)` to avoid blocking async event loop
- CORS: only `localhost:5173` and `127.0.0.1:5173` allowed
- DB auto-creates on startup — no manual setup step needed
- Export libraries are dynamically imported (`html2canvas`, `jspdf`)
