# Elliott Wave Analyzer

Technical analysis application based on Knox Ridley's Elliott Wave methodology. Runs entirely locally with no cloud dependencies.

## Features

- Interactive candlestick charts (TradingView Lightweight Charts)
- Multiple timeframes: 15m, 1h, 4h, Daily
- Technical indicators: RSI, MACD, OBV
- Moving averages: EMA 8/20/55, SMA 200
- Elliott Wave auto-detection with confidence scoring
- Multi-degree wave analysis (Primary / Intermediate / Minor)
- Fibonacci retracement and extension levels
- Support/Resistance zone identification
- Pivot point detection (ATR-based)
- Divergence detection (regular + hidden, RSI + MACD)
- Composite Index momentum indicator (-100 to +100)
- Elliott trend channels (base + acceleration)
- Manual drawing tools (wave labels, Fibonacci, S/R zones)
- Adjustable analysis sensitivity (pivot lookback, ATR multiplier, S/R threshold)
- Toggleable overlays with dark Knox-style theme
- SQLite persistence for annotations, preferences, and watchlist
- Watchlist with click-to-switch and persistent favorites
- Chart export (PNG at 2x resolution, landscape PDF with metadata)
- Mobile responsive layout with slide-out sidebar drawer
- Performance optimized (data caching, split rendering effects, throttled resize)

## Quick Start

**Windows:**
```
start.bat
```

**Mac/Linux:**
```
chmod +x start.sh
./start.sh
```

## Manual Setup

### Backend
```bash
cd backend
python -m venv venv
venv\Scripts\activate    # Windows
source venv/bin/activate # Mac/Linux
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `/` | Focus search |
| `1` | 15-minute chart |
| `2` | 1-hour chart |
| `3` | 4-hour chart |
| `4` | Daily chart |
| `R` | Refresh data |

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite, TradingView Lightweight Charts, Zustand, Tailwind CSS, html2canvas, jsPDF
- **Backend:** Python FastAPI, yfinance, pandas, numpy, SQLite (built-in)
- **Data:** Yahoo Finance (15-min delayed, free)
- **Persistence:** SQLite with WAL mode (auto-created at `backend/data/elliott_wave.db`)
