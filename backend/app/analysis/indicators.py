from typing import Any

import numpy as np
import pandas as pd


class IndicatorCalculator:
    """Calculate technical indicators from OHLCV bar data."""

    def calculate_all(self, market_data: dict[str, Any]) -> dict[str, Any]:
        """Calculate all indicators and return combined response."""
        bars = market_data["bars"]
        df = self._bars_to_dataframe(bars)

        rsi = self.calculate_rsi(df)
        macd = self.calculate_macd(df)
        obv = self.calculate_obv(df)
        mfi = self.calculate_mfi(df)
        moving_averages = self.calculate_moving_averages(df)
        composite_index = self.calculate_composite_index(df, rsi, macd, obv)

        return {
            "rsi": rsi,
            "macd": macd,
            "obv": obv,
            "mfi": mfi,
            "moving_averages": moving_averages,
            "composite_index": composite_index,
        }

    def _bars_to_dataframe(self, bars: list[dict]) -> pd.DataFrame:
        """Convert list of bar dicts to a pandas DataFrame."""
        df = pd.DataFrame(bars)
        df.set_index("timestamp", inplace=True)
        return df

    # ==================== RSI ====================

    def calculate_rsi(self, df: pd.DataFrame, period: int = 14) -> list[dict]:
        """Calculate RSI using exponential moving average of gains/losses."""
        close = df["close"].values
        deltas = np.diff(close)

        gains = np.where(deltas > 0, deltas, 0.0)
        losses = np.where(deltas < 0, -deltas, 0.0)

        # Seed with simple average for first `period` values
        avg_gain = np.mean(gains[:period])
        avg_loss = np.mean(losses[:period])

        rsi_values = [None] * period  # Not enough data for first `period` bars

        for i in range(period, len(gains)):
            avg_gain = (avg_gain * (period - 1) + gains[i]) / period
            avg_loss = (avg_loss * (period - 1) + losses[i]) / period

            if avg_loss == 0:
                rsi_values.append(100.0)
            else:
                rs = avg_gain / avg_loss
                rsi_values.append(round(100.0 - (100.0 / (1.0 + rs)), 2))

        timestamps = df.index.tolist()
        result = []
        for i, val in enumerate(rsi_values):
            if val is not None:
                result.append({"timestamp": timestamps[i + 1], "value": val})

        return result

    # ==================== MACD ====================

    def calculate_macd(
        self, df: pd.DataFrame, fast: int = 12, slow: int = 26, signal: int = 9
    ) -> list[dict]:
        """Calculate MACD line, signal line, and histogram."""
        close = pd.Series(df["close"].values, dtype=float)

        ema_fast = close.ewm(span=fast, adjust=False).mean()
        ema_slow = close.ewm(span=slow, adjust=False).mean()
        macd_line = ema_fast - ema_slow
        signal_line = macd_line.ewm(span=signal, adjust=False).mean()
        histogram = macd_line - signal_line

        timestamps = df.index.tolist()
        result = []
        # Start after slow EMA is meaningful
        start = slow - 1
        for i in range(start, len(timestamps)):
            result.append(
                {
                    "timestamp": timestamps[i],
                    "macd": round(float(macd_line.iloc[i]), 4),
                    "signal": round(float(signal_line.iloc[i]), 4),
                    "histogram": round(float(histogram.iloc[i]), 4),
                }
            )

        return result

    # ==================== OBV ====================

    def calculate_obv(self, df: pd.DataFrame) -> list[dict]:
        """Calculate On-Balance Volume."""
        close = df["close"].values
        volume = df["volume"].values
        timestamps = df.index.tolist()

        obv = np.zeros(len(close))
        for i in range(1, len(close)):
            if close[i] > close[i - 1]:
                obv[i] = obv[i - 1] + volume[i]
            elif close[i] < close[i - 1]:
                obv[i] = obv[i - 1] - volume[i]
            else:
                obv[i] = obv[i - 1]

        return [
            {"timestamp": timestamps[i], "value": round(float(obv[i]), 0)}
            for i in range(len(timestamps))
        ]

    # ==================== MFI ====================

    def calculate_mfi(self, df: pd.DataFrame, period: int = 14) -> list[dict]:
        """Calculate Money Flow Index (MFI)."""
        high = df["high"].values
        low = df["low"].values
        close = df["close"].values
        volume = df["volume"].values
        timestamps = df.index.tolist()

        typical_price = (high + low + close) / 3.0
        raw_money_flow = typical_price * volume

        mfi_values: list[dict] = []

        for i in range(period, len(close)):
            positive_flow = 0.0
            negative_flow = 0.0
            for j in range(i - period + 1, i + 1):
                if typical_price[j] > typical_price[j - 1]:
                    positive_flow += raw_money_flow[j]
                elif typical_price[j] < typical_price[j - 1]:
                    negative_flow += raw_money_flow[j]

            if negative_flow == 0:
                mfi = 100.0
            else:
                money_ratio = positive_flow / negative_flow
                mfi = 100.0 - (100.0 / (1.0 + money_ratio))

            mfi_values.append({
                "timestamp": timestamps[i],
                "value": round(mfi, 2),
            })

        return mfi_values

    # ==================== Moving Averages ====================

    def calculate_moving_averages(self, df: pd.DataFrame) -> dict[str, list[dict]]:
        """Calculate EMA 8, 20, 55 and SMA 200."""
        close = pd.Series(df["close"].values, dtype=float)
        timestamps = df.index.tolist()

        ema8 = close.ewm(span=8, adjust=False).mean()
        ema20 = close.ewm(span=20, adjust=False).mean()
        ema55 = close.ewm(span=55, adjust=False).mean()
        sma200 = close.rolling(window=200).mean()

        def to_list(series: pd.Series, min_periods: int) -> list[dict]:
            result = []
            for i in range(min_periods - 1, len(timestamps)):
                val = series.iloc[i]
                if pd.notna(val):
                    result.append(
                        {"timestamp": timestamps[i], "value": round(float(val), 4)}
                    )
            return result

        return {
            "ema8": to_list(ema8, 8),
            "ema20": to_list(ema20, 20),
            "ema55": to_list(ema55, 55),
            "sma200": to_list(sma200, 200),
        }

    # ==================== Composite Index ====================

    def calculate_composite_index(
        self,
        df: pd.DataFrame,
        rsi_data: list[dict],
        macd_data: list[dict],
        obv_data: list[dict],
        window: int = 20,
    ) -> list[dict]:
        """
        Knox Ridley-style composite indicator combining RSI, MACD momentum,
        and OBV slope. Output ranges from -100 to +100.
        """
        timestamps = df.index.tolist()

        # Build lookup maps by timestamp
        rsi_map = {p["timestamp"]: p["value"] for p in rsi_data}
        macd_map = {p["timestamp"]: p["histogram"] for p in macd_data}
        obv_map = {p["timestamp"]: p["value"] for p in obv_data}

        # Collect aligned data
        aligned_ts = []
        rsi_vals = []
        macd_vals = []
        obv_vals = []

        for ts in timestamps:
            if ts in rsi_map and ts in macd_map and ts in obv_map:
                aligned_ts.append(ts)
                rsi_vals.append(rsi_map[ts])
                macd_vals.append(macd_map[ts])
                obv_vals.append(obv_map[ts])

        if len(aligned_ts) < window:
            return []

        rsi_arr = np.array(rsi_vals)
        macd_arr = np.array(macd_vals)
        obv_arr = np.array(obv_vals)

        # Normalize RSI: (RSI - 50) / 50 => range [-1, 1]
        norm_rsi = (rsi_arr - 50.0) / 50.0

        # Normalize MACD histogram relative to rolling range
        macd_series = pd.Series(macd_arr)
        macd_roll_max = macd_series.rolling(window=window, min_periods=1).max()
        macd_roll_min = macd_series.rolling(window=window, min_periods=1).min()
        macd_range = (macd_roll_max - macd_roll_min).values.copy()
        macd_range[macd_range == 0] = 1.0  # avoid division by zero
        macd_mid = ((macd_roll_max + macd_roll_min) / 2).values.copy()
        norm_macd = (macd_arr - macd_mid) / (macd_range / 2)
        norm_macd = np.clip(norm_macd, -1.0, 1.0)

        # OBV slope (rate of change over window, normalized)
        obv_slope = np.zeros(len(obv_arr))
        for i in range(window, len(obv_arr)):
            delta = obv_arr[i] - obv_arr[i - window]
            scale = max(abs(obv_arr[i]), 1.0)
            obv_slope[i] = delta / scale
        # Normalize to [-1, 1] using rolling percentile-like clipping
        obv_max = np.percentile(np.abs(obv_slope[window:]) + 1e-10, 95) if len(obv_slope) > window else 1.0
        norm_obv = np.clip(obv_slope / max(obv_max, 1e-10), -1.0, 1.0)

        # Weighted combination: 0.4 RSI + 0.4 MACD + 0.2 OBV => [-1, 1] => scale to [-100, 100]
        composite = (0.4 * norm_rsi + 0.4 * norm_macd + 0.2 * norm_obv) * 100.0

        result = []
        for i in range(window, len(aligned_ts)):
            result.append({
                "timestamp": aligned_ts[i],
                "value": round(float(composite[i]), 2),
            })

        return result

    # ==================== Basic Pivot Detection ====================

    def detect_pivots(
        self, market_data: dict[str, Any], threshold: float = 5.0
    ) -> list[dict]:
        """Detect swing high/low pivots using local extrema with minimum % move."""
        bars = market_data["bars"]
        if len(bars) < 5:
            return []

        highs = [b["high"] for b in bars]
        lows = [b["low"] for b in bars]
        timestamps = [b["timestamp"] for b in bars]

        pivots = []
        lookback = 5

        for i in range(lookback, len(bars) - lookback):
            # Check swing high
            is_high = all(
                highs[i] >= highs[i - j] and highs[i] >= highs[i + j]
                for j in range(1, lookback + 1)
            )
            if is_high:
                pivots.append(
                    {"timestamp": timestamps[i], "price": highs[i], "type": "high"}
                )

            # Check swing low
            is_low = all(
                lows[i] <= lows[i - j] and lows[i] <= lows[i + j]
                for j in range(1, lookback + 1)
            )
            if is_low:
                pivots.append(
                    {"timestamp": timestamps[i], "price": lows[i], "type": "low"}
                )

        # Filter by minimum percentage move
        if len(pivots) < 2:
            return pivots

        filtered = [pivots[0]]
        for i in range(1, len(pivots)):
            pct_move = (
                abs(pivots[i]["price"] - filtered[-1]["price"])
                / filtered[-1]["price"]
                * 100
            )
            if pct_move >= threshold:
                filtered.append(pivots[i])

        return filtered
