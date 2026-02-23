import asyncio
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pandas as pd
import yfinance as yf

_executor = ThreadPoolExecutor(max_workers=4)

# Simple TTL cache to avoid re-downloading the same data on rapid re-fetches
# (e.g., when settings sliders trigger repeated wave-analysis requests)
_download_cache: dict[str, tuple[float, pd.DataFrame]] = {}
_CACHE_TTL = 30  # seconds


def _run_sync(func, *args, **kwargs):
    """Run a blocking function in the thread pool."""
    loop = asyncio.get_event_loop()
    return loop.run_in_executor(_executor, lambda: func(*args, **kwargs))


class DataFetcher:
    # Map our interval names to yfinance-compatible intervals
    INTERVAL_MAP = {
        "15m": {"yf_interval": "15m", "yf_period": "60d"},
        "1h": {"yf_interval": "1h", "yf_period": "730d"},
        "4h": {"yf_interval": "1h", "yf_period": "730d"},  # resample from 1h
        "1d": {"yf_interval": "1d", "yf_period": None},  # use user period
    }

    PERIOD_MAP = {
        "1mo": "1mo",
        "3mo": "3mo",
        "6mo": "6mo",
        "1y": "1y",
        "2y": "2y",
        "3y": "3y",
        "5y": "5y",
        "max": "max",
    }

    async def fetch_ohlcv(
        self, symbol: str, interval: str = "1d", period: str = "3y"
    ) -> dict[str, Any]:
        """Fetch OHLCV data from Yahoo Finance."""
        if interval not in self.INTERVAL_MAP:
            raise ValueError(f"Invalid interval: {interval}. Use: 15m, 1h, 4h, 1d")

        config = self.INTERVAL_MAP[interval]
        yf_interval = config["yf_interval"]

        # For intraday intervals, yfinance limits the period
        if interval in ("15m", "1h", "4h"):
            yf_period = config["yf_period"]
        else:
            yf_period = self.PERIOD_MAP.get(period, "3y")

        # Check TTL cache before downloading
        cache_key = f"{symbol.upper()}|{yf_interval}|{yf_period}"
        now = time.time()
        if cache_key in _download_cache:
            cached_time, cached_df = _download_cache[cache_key]
            if now - cached_time < _CACHE_TTL:
                df = cached_df.copy()
            else:
                del _download_cache[cache_key]
                df = await _run_sync(self._download, symbol, yf_interval, yf_period)
                if df is not None and not df.empty:
                    _download_cache[cache_key] = (now, df.copy())
        else:
            df = await _run_sync(self._download, symbol, yf_interval, yf_period)
            if df is not None and not df.empty:
                _download_cache[cache_key] = (now, df.copy())

        # Evict stale entries periodically (keep cache bounded)
        if len(_download_cache) > 20:
            stale_keys = [k for k, (t, _) in _download_cache.items() if now - t >= _CACHE_TTL]
            for k in stale_keys:
                del _download_cache[k]

        if df is None or df.empty:
            raise ValueError(f"No data found for symbol: {symbol}")

        # Resample 1h -> 4h if needed
        if interval == "4h":
            df = self._resample_to_4h(df)

        bars = self._dataframe_to_bars(df)

        return {
            "symbol": symbol.upper(),
            "interval": interval,
            "bars": bars,
        }

    def _download(self, symbol: str, interval: str, period: str) -> pd.DataFrame:
        """Synchronous yfinance download."""
        ticker = yf.Ticker(symbol)
        df = ticker.history(period=period, interval=interval)
        return df

    def _resample_to_4h(self, df: pd.DataFrame) -> pd.DataFrame:
        """Resample 1-hour data to 4-hour bars."""
        resampled = df.resample("4h").agg(
            {
                "Open": "first",
                "High": "max",
                "Low": "min",
                "Close": "last",
                "Volume": "sum",
            }
        )
        return resampled.dropna()

    def _dataframe_to_bars(self, df: pd.DataFrame) -> list[dict]:
        """Convert pandas DataFrame to list of bar dicts with unix timestamps."""
        bars = []
        for idx, row in df.iterrows():
            ts = int(idx.timestamp())
            bars.append(
                {
                    "timestamp": ts,
                    "open": round(float(row["Open"]), 4),
                    "high": round(float(row["High"]), 4),
                    "low": round(float(row["Low"]), 4),
                    "close": round(float(row["Close"]), 4),
                    "volume": int(row["Volume"]),
                }
            )
        return bars

    async def search_symbols(self, query: str) -> list[dict]:
        """Search for ticker symbols."""
        results = await _run_sync(self._search, query)
        return results

    def _search(self, query: str) -> list[dict]:
        """Synchronous symbol search using yfinance."""
        try:
            ticker = yf.Ticker(query.upper())
            info = ticker.info
            if info and info.get("symbol"):
                return [
                    {
                        "symbol": info.get("symbol", query.upper()),
                        "name": info.get("longName", info.get("shortName", "")),
                        "exchange": info.get("exchange", ""),
                        "type": info.get("quoteType", ""),
                    }
                ]
        except Exception:
            pass

        # Fallback: try as-is
        return [
            {
                "symbol": query.upper(),
                "name": query.upper(),
                "exchange": "",
                "type": "EQUITY",
            }
        ]

    async def get_symbol_info(self, symbol: str) -> dict:
        """Get detailed symbol information."""
        info = await _run_sync(self._get_info, symbol)
        return info

    def _get_info(self, symbol: str) -> dict:
        """Synchronous symbol info fetch."""
        ticker = yf.Ticker(symbol)
        info = ticker.info
        return {
            "symbol": info.get("symbol", symbol.upper()),
            "name": info.get("longName", info.get("shortName", symbol)),
            "exchange": info.get("exchange", ""),
            "currency": info.get("currency", "USD"),
            "type": info.get("quoteType", "EQUITY"),
            "sector": info.get("sector"),
            "industry": info.get("industry"),
        }
