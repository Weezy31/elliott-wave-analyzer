"""
Divergence Detection Engine (Phase 3)

Detects regular and hidden divergences between price action and
RSI / MACD histogram indicators.

Types:
- Negative (bearish regular): Price higher high, indicator lower high
- Positive (bullish regular): Price lower low, indicator higher low
- Hidden bearish: Price lower high, indicator higher high
- Hidden bullish: Price higher low, indicator lower low
"""

from dataclasses import dataclass, asdict
from typing import Any

import numpy as np


@dataclass
class Divergence:
    type: str  # "negative", "positive", "hidden_bearish", "hidden_bullish"
    indicator: str  # "rsi" or "macd"
    start_timestamp: int
    end_timestamp: int
    start_price: float
    end_price: float
    indicator_start: float
    indicator_end: float
    strength: float


class DivergenceDetector:
    """Detect divergences between price and indicators."""

    def detect_all(
        self,
        bars: list[dict],
        rsi_data: list[dict] | None = None,
        macd_data: list[dict] | None = None,
        lookback: int = 5,
    ) -> list[Divergence]:
        """Detect all divergences from RSI and MACD."""
        divergences: list[Divergence] = []

        # Build price pivot lists
        highs = np.array([b["high"] for b in bars], dtype=float)
        lows = np.array([b["low"] for b in bars], dtype=float)
        timestamps = [b["timestamp"] for b in bars]

        price_highs = self._find_local_extrema(highs, timestamps, lookback, mode="high")
        price_lows = self._find_local_extrema(lows, timestamps, lookback, mode="low")

        if rsi_data and len(rsi_data) > lookback * 2:
            rsi_values = np.array([p["value"] for p in rsi_data], dtype=float)
            rsi_ts = [p["timestamp"] for p in rsi_data]
            rsi_highs = self._find_local_extrema(rsi_values, rsi_ts, lookback, mode="high")
            rsi_lows = self._find_local_extrema(rsi_values, rsi_ts, lookback, mode="low")

            divergences.extend(
                self._find_divergences(price_highs, price_lows, rsi_highs, rsi_lows, "rsi")
            )

        if macd_data and len(macd_data) > lookback * 2:
            macd_hist = np.array([p["histogram"] for p in macd_data], dtype=float)
            macd_ts = [p["timestamp"] for p in macd_data]
            macd_highs = self._find_local_extrema(macd_hist, macd_ts, lookback, mode="high")
            macd_lows = self._find_local_extrema(macd_hist, macd_ts, lookback, mode="low")

            divergences.extend(
                self._find_divergences(price_highs, price_lows, macd_highs, macd_lows, "macd")
            )

        return divergences

    def _find_local_extrema(
        self,
        values: np.ndarray,
        timestamps: list[int],
        lookback: int,
        mode: str,
    ) -> list[tuple[int, float]]:
        """Find local maxima or minima. Returns list of (timestamp, value)."""
        extrema = []
        for i in range(lookback, len(values) - lookback):
            window = values[i - lookback : i + lookback + 1]
            if mode == "high" and values[i] == np.max(window):
                extrema.append((timestamps[i], float(values[i])))
            elif mode == "low" and values[i] == np.min(window):
                extrema.append((timestamps[i], float(values[i])))
        return extrema

    def _find_divergences(
        self,
        price_highs: list[tuple[int, float]],
        price_lows: list[tuple[int, float]],
        ind_highs: list[tuple[int, float]],
        ind_lows: list[tuple[int, float]],
        indicator_name: str,
    ) -> list[Divergence]:
        """Find divergences between price and indicator pivot pairs."""
        divergences: list[Divergence] = []

        # Match price highs with nearest indicator highs for bearish divergences
        matched_highs = self._match_pivots(price_highs, ind_highs)
        for i in range(len(matched_highs) - 1):
            (p_ts1, p_val1, i_ts1, i_val1) = matched_highs[i]
            (p_ts2, p_val2, i_ts2, i_val2) = matched_highs[i + 1]

            # Regular negative (bearish): Price higher high, indicator lower high
            if p_val2 > p_val1 and i_val2 < i_val1:
                strength = self._calc_strength(p_val1, p_val2, i_val1, i_val2)
                divergences.append(Divergence(
                    type="negative",
                    indicator=indicator_name,
                    start_timestamp=p_ts1,
                    end_timestamp=p_ts2,
                    start_price=round(p_val1, 4),
                    end_price=round(p_val2, 4),
                    indicator_start=round(i_val1, 4),
                    indicator_end=round(i_val2, 4),
                    strength=round(strength, 2),
                ))

            # Hidden bearish: Price lower high, indicator higher high
            if p_val2 < p_val1 and i_val2 > i_val1:
                strength = self._calc_strength(p_val1, p_val2, i_val1, i_val2)
                divergences.append(Divergence(
                    type="hidden_bearish",
                    indicator=indicator_name,
                    start_timestamp=p_ts1,
                    end_timestamp=p_ts2,
                    start_price=round(p_val1, 4),
                    end_price=round(p_val2, 4),
                    indicator_start=round(i_val1, 4),
                    indicator_end=round(i_val2, 4),
                    strength=round(strength, 2),
                ))

        # Match price lows with nearest indicator lows for bullish divergences
        matched_lows = self._match_pivots(price_lows, ind_lows)
        for i in range(len(matched_lows) - 1):
            (p_ts1, p_val1, i_ts1, i_val1) = matched_lows[i]
            (p_ts2, p_val2, i_ts2, i_val2) = matched_lows[i + 1]

            # Regular positive (bullish): Price lower low, indicator higher low
            if p_val2 < p_val1 and i_val2 > i_val1:
                strength = self._calc_strength(p_val1, p_val2, i_val1, i_val2)
                divergences.append(Divergence(
                    type="positive",
                    indicator=indicator_name,
                    start_timestamp=p_ts1,
                    end_timestamp=p_ts2,
                    start_price=round(p_val1, 4),
                    end_price=round(p_val2, 4),
                    indicator_start=round(i_val1, 4),
                    indicator_end=round(i_val2, 4),
                    strength=round(strength, 2),
                ))

            # Hidden bullish: Price higher low, indicator lower low
            if p_val2 > p_val1 and i_val2 < i_val1:
                strength = self._calc_strength(p_val1, p_val2, i_val1, i_val2)
                divergences.append(Divergence(
                    type="hidden_bullish",
                    indicator=indicator_name,
                    start_timestamp=p_ts1,
                    end_timestamp=p_ts2,
                    start_price=round(p_val1, 4),
                    end_price=round(p_val2, 4),
                    indicator_start=round(i_val1, 4),
                    indicator_end=round(i_val2, 4),
                    strength=round(strength, 2),
                ))

        # Return only the most recent divergences (limit to prevent chart clutter)
        divergences.sort(key=lambda d: d.end_timestamp, reverse=True)
        return divergences[:10]

    def _match_pivots(
        self,
        price_pivots: list[tuple[int, float]],
        ind_pivots: list[tuple[int, float]],
    ) -> list[tuple[int, float, int, float]]:
        """Match price pivots to nearest-in-time indicator pivots.
        Returns list of (price_ts, price_val, ind_ts, ind_val)."""
        matched = []
        for p_ts, p_val in price_pivots:
            best_ind = None
            best_dist = float("inf")
            for i_ts, i_val in ind_pivots:
                dist = abs(p_ts - i_ts)
                if dist < best_dist:
                    best_dist = dist
                    best_ind = (i_ts, i_val)
            if best_ind is not None:
                matched.append((p_ts, p_val, best_ind[0], best_ind[1]))
        return matched

    def _calc_strength(
        self, p1: float, p2: float, i1: float, i2: float
    ) -> float:
        """Calculate divergence strength based on how far price and indicator diverge."""
        if p1 == 0 or i1 == 0:
            return 0.5
        price_pct = abs(p2 - p1) / abs(p1)
        ind_pct = abs(i2 - i1) / (abs(i1) + 1e-8)
        return min((price_pct + ind_pct) * 5, 1.0)
