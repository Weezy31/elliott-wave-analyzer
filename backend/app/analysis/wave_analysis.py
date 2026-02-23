"""
Elliott Wave Analysis Engine (Phase 2)

Provides:
- ATR-based advanced pivot detection
- Fibonacci retracement and extension calculations
- Support/Resistance zone detection via pivot clustering
- Elliott Wave auto-labeling (impulse 1-2-3-4-5, corrective A-B-C)
"""

from dataclasses import dataclass, asdict
from typing import Any

import numpy as np
import pandas as pd

from app.analysis.divergence import DivergenceDetector


# ==================== Data Classes ====================


@dataclass
class Pivot:
    timestamp: int
    price: float
    type: str  # "high" or "low"
    strength: float = 1.0


@dataclass
class FibLevel:
    level: float
    price: float
    label: str


@dataclass
class FibonacciRetracement:
    start_timestamp: int
    end_timestamp: int
    start_price: float
    end_price: float
    direction: str  # "up" or "down"
    levels: list

    def to_dict(self) -> dict:
        d = asdict(self)
        d["levels"] = [asdict(lv) if hasattr(lv, "__dataclass_fields__") else lv for lv in self.levels]
        return d


@dataclass
class FibonacciExtension:
    level: float
    price: float
    label: str
    from_timestamp: int


@dataclass
class SRZone:
    price_low: float
    price_high: float
    price_mid: float
    strength: float
    zone_type: str  # "support", "resistance", "both"
    pivot_count: int
    source: str = "pivot"  # "pivot", "volume", "gap", "ma_confluence", "fib_confluence"


WAVE_DEGREES = [
    "Grand_Supercycle", "Supercycle", "Cycle", "Primary",
    "Intermediate", "Minor", "Minute", "Minuette",
]

# Label formatting per degree
DEGREE_LABELS = {
    "Primary": {
        "impulse": ["(1)", "(2)", "(3)", "(4)", "(5)"],
        "corrective": ["(A)", "(B)", "(C)"],
        "triangle": ["(A)", "(B)", "(C)", "(D)", "(E)"],
    },
    "Intermediate": {
        "impulse": ["1", "2", "3", "4", "5"],
        "corrective": ["A", "B", "C"],
        "triangle": ["A", "B", "C", "D", "E"],
    },
    "Minor": {
        "impulse": ["i", "ii", "iii", "iv", "v"],
        "corrective": ["a", "b", "c"],
        "triangle": ["a", "b", "c", "d", "e"],
    },
}


@dataclass
class WaveLabel:
    timestamp: int
    price: float
    label: str
    wave_type: str  # "impulse" or "corrective"
    confidence: float
    degree: str = "Intermediate"  # Default degree
    corrective_type: str = ""  # "", "zigzag", "flat", "triangle"


@dataclass
class WaveScenario:
    scenario_id: str  # "primary", "alt1", "alt2"
    name: str  # "Primary", "Alternative 1", "Alternative 2"
    wave_labels: list  # list[WaveLabel] (serialized)
    confidence: float
    invalidation_price: float | None = None


# ==================== Wave Analyzer ====================


class WaveAnalyzer:
    """Core analysis engine for Elliott Wave detection."""

    FIB_RETRACEMENT_LEVELS = [0.236, 0.382, 0.5, 0.618, 0.764]
    FIB_EXTENSION_LEVELS = [
        1.0, 1.236, 1.382, 1.618, 2.0, 2.618,
        3.0, 3.618, 4.0, 4.236, 5.0, 5.236, 5.382, 5.618, 6.0,
    ]

    def __init__(self, atr_multiplier: float = 1.5):
        self.atr_multiplier = atr_multiplier

    # ==================== Pivot Detection ====================

    def detect_pivots(
        self, market_data: dict[str, Any], lookback: int = 5
    ) -> list[Pivot]:
        """Detect swing high/low pivots using ATR-based threshold."""
        bars = market_data["bars"]
        if len(bars) < lookback * 2 + 1:
            return []

        highs = np.array([b["high"] for b in bars], dtype=float)
        lows = np.array([b["low"] for b in bars], dtype=float)
        closes = np.array([b["close"] for b in bars], dtype=float)
        timestamps = [b["timestamp"] for b in bars]

        # Calculate ATR for dynamic threshold
        atr = self._calculate_atr(highs, lows, closes, period=14)

        pivots: list[Pivot] = []

        for i in range(lookback, len(bars) - lookback):
            current_atr = atr[i] if i < len(atr) else atr[-1]
            min_move = current_atr * self.atr_multiplier

            # Check swing high
            window_highs = highs[i - lookback : i + lookback + 1]
            if highs[i] == np.max(window_highs):
                # Verify minimum significance
                surrounding_lows = lows[max(0, i - lookback) : min(len(lows), i + lookback + 1)]
                prominence = highs[i] - np.min(surrounding_lows)
                if prominence >= min_move:
                    strength = prominence / current_atr if current_atr > 0 else 1.0
                    pivots.append(
                        Pivot(
                            timestamp=timestamps[i],
                            price=round(float(highs[i]), 4),
                            type="high",
                            strength=round(float(strength), 2),
                        )
                    )

            # Check swing low
            window_lows = lows[i - lookback : i + lookback + 1]
            if lows[i] == np.min(window_lows):
                surrounding_highs = highs[max(0, i - lookback) : min(len(highs), i + lookback + 1)]
                prominence = np.max(surrounding_highs) - lows[i]
                if prominence >= min_move:
                    strength = prominence / current_atr if current_atr > 0 else 1.0
                    pivots.append(
                        Pivot(
                            timestamp=timestamps[i],
                            price=round(float(lows[i]), 4),
                            type="low",
                            strength=round(float(strength), 2),
                        )
                    )

        # Remove duplicate pivots of same type at same timestamp
        pivots.sort(key=lambda p: p.timestamp)
        filtered: list[Pivot] = []
        for p in pivots:
            if not filtered or filtered[-1].timestamp != p.timestamp or filtered[-1].type != p.type:
                filtered.append(p)

        return filtered

    def _calculate_atr(
        self,
        highs: np.ndarray,
        lows: np.ndarray,
        closes: np.ndarray,
        period: int = 14,
    ) -> np.ndarray:
        """Calculate Average True Range."""
        n = len(highs)
        tr = np.zeros(n)

        tr[0] = highs[0] - lows[0]
        for i in range(1, n):
            hl = highs[i] - lows[i]
            hc = abs(highs[i] - closes[i - 1])
            lc = abs(lows[i] - closes[i - 1])
            tr[i] = max(hl, hc, lc)

        # EMA-based ATR
        atr = np.zeros(n)
        atr[period - 1] = np.mean(tr[:period])
        for i in range(period, n):
            atr[i] = (atr[i - 1] * (period - 1) + tr[i]) / period

        # Fill initial values
        for i in range(period - 1):
            atr[i] = atr[period - 1]

        return atr

    # ==================== Fibonacci ====================

    def calculate_fibonacci_retracements(
        self, pivots: list[Pivot]
    ) -> list[FibonacciRetracement]:
        """Calculate Fibonacci retracements from recent swing pairs."""
        if len(pivots) < 2:
            return []

        retracements = []

        # Find recent alternating high-low pairs
        pairs = self._find_swing_pairs(pivots, max_pairs=3)

        for start_pivot, end_pivot in pairs:
            direction = "up" if end_pivot.price > start_pivot.price else "down"
            price_range = end_pivot.price - start_pivot.price

            levels = []
            for ratio in self.FIB_RETRACEMENT_LEVELS:
                if direction == "up":
                    fib_price = end_pivot.price - (price_range * ratio)
                else:
                    fib_price = end_pivot.price + (abs(price_range) * ratio)

                levels.append(
                    FibLevel(
                        level=ratio,
                        price=round(fib_price, 4),
                        label=f"{ratio * 100:.1f}%",
                    )
                )

            retracements.append(
                FibonacciRetracement(
                    start_timestamp=start_pivot.timestamp,
                    end_timestamp=end_pivot.timestamp,
                    start_price=start_pivot.price,
                    end_price=end_pivot.price,
                    direction=direction,
                    levels=[asdict(lv) for lv in levels],
                )
            )

        return retracements

    def calculate_fibonacci_extensions(
        self, pivots: list[Pivot]
    ) -> list[dict]:
        """Calculate Fibonacci extensions from Wave 1 projected from Wave 4."""
        if len(pivots) < 3:
            return []

        extensions = []

        # Use last 3 pivots: a -> b -> c, project from c
        for i in range(len(pivots) - 2):
            p1 = pivots[i]
            p2 = pivots[i + 1]
            p3 = pivots[i + 2]

            # Ensure alternating types (high-low-high or low-high-low)
            if p1.type == p2.type or p2.type == p3.type:
                continue

            wave1_range = abs(p2.price - p1.price)

            for ratio in self.FIB_EXTENSION_LEVELS:
                if p3.type == "low":
                    ext_price = p3.price + (wave1_range * ratio)
                else:
                    ext_price = p3.price - (wave1_range * ratio)

                extensions.append(
                    {
                        "level": ratio,
                        "price": round(ext_price, 4),
                        "label": f"{ratio * 100:.1f}%",
                        "from_timestamp": p3.timestamp,
                    }
                )

            # Only use the most recent valid triplet
            if extensions:
                break

        return extensions

    def _find_swing_pairs(
        self, pivots: list[Pivot], max_pairs: int = 3
    ) -> list[tuple[Pivot, Pivot]]:
        """Find alternating high-low pivot pairs from recent pivots."""
        pairs = []
        used = set()

        # Work backwards from most recent pivots
        for i in range(len(pivots) - 1, 0, -1):
            if i in used:
                continue
            for j in range(i - 1, -1, -1):
                if j in used:
                    continue
                if pivots[i].type != pivots[j].type:
                    pairs.append((pivots[j], pivots[i]))
                    used.add(i)
                    used.add(j)
                    break

            if len(pairs) >= max_pairs:
                break

        return pairs

    # ==================== Support/Resistance Zones ====================

    def detect_zones(
        self,
        pivots: list[Pivot],
        bars: list[dict],
        zone_threshold_pct: float = 1.5,
        indicators: dict[str, Any] | None = None,
    ) -> list[SRZone]:
        """Detect support/resistance zones from multiple sources.

        Sources: pivot clustering, volume profile nodes, unfilled price gaps,
        moving average confluence, and Fibonacci confluence.
        """
        if not bars:
            return []

        current_price = bars[-1]["close"]
        threshold = current_price * (zone_threshold_pct / 100)

        all_zones: list[SRZone] = []

        # Source 1: Pivot clustering (original method)
        if len(pivots) >= 2:
            all_zones.extend(self._detect_pivot_zones(pivots, current_price, threshold))

        # Source 2: Volume profile nodes
        all_zones.extend(self._detect_volume_nodes(bars, current_price))

        # Source 3: Unfilled price gaps
        all_zones.extend(self._detect_gaps(bars, current_price))

        # Source 4: Moving average confluence
        if indicators:
            all_zones.extend(self._detect_ma_confluence(indicators, current_price))

        # Source 5: Fibonacci confluence from multiple swing pairs
        if len(pivots) >= 4:
            all_zones.extend(self._detect_fib_confluence(pivots, current_price, threshold))

        # Merge zones that overlap: boost strength when multiple sources confirm
        merged = self._merge_overlapping_zones(all_zones, threshold)

        merged.sort(key=lambda z: z.strength, reverse=True)
        return merged[:15]

    def _detect_pivot_zones(
        self, pivots: list[Pivot], current_price: float, threshold: float
    ) -> list[SRZone]:
        """Original pivot clustering method."""
        pivot_prices = sorted(p.price for p in pivots)
        clusters: list[list[float]] = []
        current_cluster = [pivot_prices[0]]

        for price in pivot_prices[1:]:
            if price - current_cluster[-1] <= threshold:
                current_cluster.append(price)
            else:
                clusters.append(current_cluster)
                current_cluster = [price]
        clusters.append(current_cluster)

        zones = []
        for cluster in clusters:
            if len(cluster) < 2:
                continue
            price_low = min(cluster)
            price_high = max(cluster)
            price_mid = sum(cluster) / len(cluster)
            zone_type = "support" if price_mid < current_price else "resistance" if price_mid > current_price else "both"
            strength = min(len(cluster) / 5.0, 1.0)
            zones.append(SRZone(
                price_low=round(price_low, 4), price_high=round(price_high, 4),
                price_mid=round(price_mid, 4), strength=round(strength, 2),
                zone_type=zone_type, pivot_count=len(cluster), source="pivot",
            ))
        return zones

    def _detect_volume_nodes(
        self, bars: list[dict], current_price: float, num_bins: int = 50
    ) -> list[SRZone]:
        """Detect high-volume price nodes from volume profile."""
        if len(bars) < 20:
            return []

        prices_low = [b["low"] for b in bars]
        prices_high = [b["high"] for b in bars]
        price_min = min(prices_low)
        price_max = max(prices_high)
        price_range = price_max - price_min
        if price_range == 0:
            return []

        bin_size = price_range / num_bins
        volume_bins = [0.0] * num_bins

        for b in bars:
            # Distribute volume across price bins the bar spans
            low_bin = min(int((b["low"] - price_min) / bin_size), num_bins - 1)
            high_bin = min(int((b["high"] - price_min) / bin_size), num_bins - 1)
            vol = b.get("volume", 0) or 0
            if high_bin == low_bin:
                volume_bins[low_bin] += vol
            else:
                spread = high_bin - low_bin + 1
                per_bin = vol / spread
                for bi in range(low_bin, high_bin + 1):
                    volume_bins[bi] += per_bin

        avg_vol = sum(volume_bins) / num_bins if num_bins > 0 else 0
        if avg_vol == 0:
            return []

        zones = []
        for i, vol in enumerate(volume_bins):
            if vol > avg_vol * 1.5:
                p_low = price_min + i * bin_size
                p_high = p_low + bin_size
                p_mid = (p_low + p_high) / 2
                zone_type = "support" if p_mid < current_price else "resistance" if p_mid > current_price else "both"
                strength = min(vol / (avg_vol * 3), 1.0)
                zones.append(SRZone(
                    price_low=round(p_low, 4), price_high=round(p_high, 4),
                    price_mid=round(p_mid, 4), strength=round(strength, 2),
                    zone_type=zone_type, pivot_count=0, source="volume",
                ))

        # Return top 5 volume nodes
        zones.sort(key=lambda z: z.strength, reverse=True)
        return zones[:5]

    def _detect_gaps(
        self, bars: list[dict], current_price: float, min_gap_pct: float = 0.3
    ) -> list[SRZone]:
        """Detect unfilled price gaps between consecutive bars."""
        if len(bars) < 2:
            return []

        zones = []
        for i in range(1, len(bars)):
            prev = bars[i - 1]
            curr = bars[i]

            # Gap up: current low > previous high
            if curr["low"] > prev["high"]:
                gap_size = curr["low"] - prev["high"]
                gap_pct = (gap_size / prev["high"]) * 100 if prev["high"] > 0 else 0
                if gap_pct >= min_gap_pct:
                    # Check if gap is unfilled (price hasn't come back into the gap)
                    filled = any(b["low"] <= prev["high"] for b in bars[i + 1:])
                    if not filled:
                        p_mid = (prev["high"] + curr["low"]) / 2
                        zone_type = "support" if p_mid < current_price else "resistance"
                        zones.append(SRZone(
                            price_low=round(prev["high"], 4), price_high=round(curr["low"], 4),
                            price_mid=round(p_mid, 4), strength=0.7,
                            zone_type=zone_type, pivot_count=0, source="gap",
                        ))

            # Gap down: current high < previous low
            elif curr["high"] < prev["low"]:
                gap_size = prev["low"] - curr["high"]
                gap_pct = (gap_size / prev["low"]) * 100 if prev["low"] > 0 else 0
                if gap_pct >= min_gap_pct:
                    filled = any(b["high"] >= prev["low"] for b in bars[i + 1:])
                    if not filled:
                        p_mid = (curr["high"] + prev["low"]) / 2
                        zone_type = "support" if p_mid < current_price else "resistance"
                        zones.append(SRZone(
                            price_low=round(curr["high"], 4), price_high=round(prev["low"], 4),
                            price_mid=round(p_mid, 4), strength=0.7,
                            zone_type=zone_type, pivot_count=0, source="gap",
                        ))

        # Return most recent gaps (most relevant)
        return zones[-5:]

    def _detect_ma_confluence(
        self, indicators: dict[str, Any], current_price: float
    ) -> list[SRZone]:
        """Detect price levels where 2+ moving averages cluster."""
        ma_keys = ["ema_8", "ema_20", "ema_55", "sma_200"]
        ma_values = []

        moving_averages = indicators.get("moving_averages", {})
        for key in ma_keys:
            ma_data = moving_averages.get(key)
            if ma_data and isinstance(ma_data, list) and len(ma_data) > 0:
                last_point = ma_data[-1]
                val = last_point.get("value") if isinstance(last_point, dict) else None
                if val is not None and val > 0:
                    ma_values.append(val)

        if len(ma_values) < 2:
            return []

        # Find clusters of MAs within 1% of each other
        ma_values.sort()
        zones = []
        i = 0
        while i < len(ma_values):
            cluster = [ma_values[i]]
            j = i + 1
            while j < len(ma_values) and (ma_values[j] - cluster[0]) / cluster[0] <= 0.01:
                cluster.append(ma_values[j])
                j += 1
            if len(cluster) >= 2:
                p_mid = sum(cluster) / len(cluster)
                p_low = min(cluster)
                p_high = max(cluster)
                zone_type = "support" if p_mid < current_price else "resistance" if p_mid > current_price else "both"
                strength = min(len(cluster) * 0.25, 1.0)
                zones.append(SRZone(
                    price_low=round(p_low, 4), price_high=round(p_high, 4),
                    price_mid=round(p_mid, 4), strength=round(strength, 2),
                    zone_type=zone_type, pivot_count=len(cluster), source="ma_confluence",
                ))
            i = j
        return zones

    def _detect_fib_confluence(
        self, pivots: list[Pivot], current_price: float, threshold: float
    ) -> list[SRZone]:
        """Detect price levels where Fibonacci levels from multiple swings converge."""
        fib_levels_at: list[float] = []
        pairs = self._find_swing_pairs(pivots, max_pairs=5)

        for p_start, p_end in pairs:
            swing = abs(p_end.price - p_start.price)
            if swing == 0:
                continue
            for ratio in self.FIB_RETRACEMENT_LEVELS:
                if p_end.price > p_start.price:
                    fib_price = p_end.price - swing * ratio
                else:
                    fib_price = p_end.price + swing * ratio
                fib_levels_at.append(fib_price)

        if len(fib_levels_at) < 2:
            return []

        # Cluster fib levels that are within 0.5% of each other
        fib_levels_at.sort()
        zones = []
        i = 0
        while i < len(fib_levels_at):
            cluster = [fib_levels_at[i]]
            j = i + 1
            while j < len(fib_levels_at) and (fib_levels_at[j] - cluster[0]) / max(cluster[0], 0.01) <= 0.005:
                cluster.append(fib_levels_at[j])
                j += 1
            if len(cluster) >= 2:
                p_mid = sum(cluster) / len(cluster)
                p_low = min(cluster)
                p_high = max(cluster)
                zone_type = "support" if p_mid < current_price else "resistance" if p_mid > current_price else "both"
                strength = min(len(cluster) * 0.2, 1.0)
                zones.append(SRZone(
                    price_low=round(p_low, 4), price_high=round(p_high, 4),
                    price_mid=round(p_mid, 4), strength=round(strength, 2),
                    zone_type=zone_type, pivot_count=len(cluster), source="fib_confluence",
                ))
            i = j

        zones.sort(key=lambda z: z.strength, reverse=True)
        return zones[:5]

    def _merge_overlapping_zones(
        self, zones: list[SRZone], threshold: float
    ) -> list[SRZone]:
        """Merge zones that overlap. Boost strength when multiple sources confirm."""
        if not zones:
            return []

        zones.sort(key=lambda z: z.price_mid)
        merged: list[SRZone] = []

        for zone in zones:
            # Check if this zone overlaps with an existing merged zone
            found = False
            for m in merged:
                if abs(zone.price_mid - m.price_mid) <= threshold:
                    # Merge: take the wider range, boost strength
                    m.price_low = round(min(m.price_low, zone.price_low), 4)
                    m.price_high = round(max(m.price_high, zone.price_high), 4)
                    m.price_mid = round((m.price_low + m.price_high) / 2, 4)
                    m.strength = round(min(m.strength + 0.2, 1.0), 2)
                    m.pivot_count = max(m.pivot_count, zone.pivot_count)
                    # Keep the higher-priority source
                    if zone.source != m.source:
                        m.source = m.source  # keep original
                    found = True
                    break
            if not found:
                merged.append(SRZone(
                    price_low=zone.price_low, price_high=zone.price_high,
                    price_mid=zone.price_mid, strength=zone.strength,
                    zone_type=zone.zone_type, pivot_count=zone.pivot_count,
                    source=zone.source,
                ))

        return merged

    # ==================== Elliott Wave Labeling ====================

    def detect_wave_pattern(
        self, pivots: list[Pivot], bars: list[dict]
    ) -> list[WaveLabel]:
        """Auto-detect Elliott Wave patterns from pivots."""
        if len(pivots) < 5:
            return []

        labels = []

        # Try to find impulse pattern (5-wave: low-high-low-high-low-high)
        impulse = self._find_impulse_wave(pivots, bars)
        if impulse:
            labels.extend(impulse)

        # Try to find corrective pattern (3-wave: A-B-C)
        if not impulse:
            corrective = self._find_corrective_wave(pivots)
            if corrective:
                labels.extend(corrective)

        return labels

    def detect_wave_candidates(
        self, pivots: list[Pivot], bars: list[dict], max_candidates: int = 3
    ) -> list[tuple[list[WaveLabel], float]]:
        """Detect multiple wave pattern candidates ranked by confidence.

        Returns list of (wave_labels, score) tuples, sorted by score descending.
        """
        if len(pivots) < 5:
            return []

        candidates: list[tuple[list[WaveLabel], float]] = []

        # Collect all impulse candidates with scores
        impulse_candidates = self._find_impulse_wave_candidates(pivots, bars, max_candidates=max_candidates + 2)
        candidates.extend(impulse_candidates)

        # Collect corrective candidates
        corrective = self._find_corrective_wave(pivots)
        if corrective:
            avg_conf = sum(l.confidence for l in corrective) / len(corrective) if corrective else 0
            candidates.append((corrective, avg_conf))

        # Sort by score, return top N
        candidates.sort(key=lambda c: c[1], reverse=True)
        return candidates[:max_candidates]

    def detect_wave_scenarios(
        self, pivots: list[Pivot], bars: list[dict], max_scenarios: int = 3
    ) -> list[WaveScenario]:
        """Detect multiple wave count scenarios.

        Returns up to max_scenarios WaveScenario objects:
        primary (best), alt1, alt2, each with invalidation price.
        """
        candidates = self.detect_wave_candidates(pivots, bars, max_candidates=max_scenarios)

        if not candidates:
            return []

        scenario_ids = ["primary", "alt1", "alt2"]
        scenario_names = ["Primary", "Alternative 1", "Alternative 2"]
        scenarios: list[WaveScenario] = []

        for i, (labels, score) in enumerate(candidates):
            if i >= max_scenarios:
                break

            # Compute invalidation price
            invalidation = self._compute_invalidation_price(labels)

            scenarios.append(WaveScenario(
                scenario_id=scenario_ids[i],
                name=scenario_names[i],
                wave_labels=[asdict(lbl) for lbl in labels],
                confidence=round(score, 3),
                invalidation_price=invalidation,
            ))

        return scenarios

    def _compute_invalidation_price(self, labels: list[WaveLabel]) -> float | None:
        """Compute the invalidation price for a wave scenario.

        For impulse waves: wave 4 must not overlap wave 1 territory.
        The invalidation is the wave 1 endpoint price.
        For corrective: wave C must not exceed wave A start (roughly).
        """
        impulse_labels = [l for l in labels if l.wave_type == "impulse"]
        if len(impulse_labels) >= 2:
            # Wave 1 endpoint — if price goes below this, the count is invalid
            w1 = impulse_labels[0]  # Wave 1
            return round(w1.price, 4)

        corrective_labels = [l for l in labels if l.wave_type == "corrective"]
        if corrective_labels:
            # For corrective, A endpoint serves as rough reference
            return round(corrective_labels[0].price, 4)

        return None

    def _find_impulse_wave_candidates(
        self, pivots: list[Pivot], bars: list[dict], max_candidates: int = 5
    ) -> list[tuple[list[WaveLabel], float]]:
        """Find multiple impulse wave pattern candidates ranked by score."""
        candidates: list[tuple[list[WaveLabel], float]] = []

        # Bullish candidates
        for start_idx in range(len(pivots) - 5):
            candidate = pivots[start_idx : start_idx + 6]
            if not self._is_alternating(candidate):
                continue

            is_bullish = candidate[0].type == "low"
            if not is_bullish:
                continue

            w0, w1, w2, w3, w4, w5 = candidate
            score = self._validate_impulse(w0, w1, w2, w3, w4, w5, bars)
            if score > 0:
                labels = [
                    WaveLabel(w1.timestamp, w1.price, "1", "impulse", round(score, 2)),
                    WaveLabel(w2.timestamp, w2.price, "2", "impulse", round(score, 2)),
                    WaveLabel(w3.timestamp, w3.price, "3", "impulse", round(score, 2)),
                    WaveLabel(w4.timestamp, w4.price, "4", "impulse", round(score, 2)),
                    WaveLabel(w5.timestamp, w5.price, "5", "impulse", round(score, 2)),
                ]
                candidates.append((labels, score))

        # Bearish candidates
        for start_idx in range(len(pivots) - 5):
            candidate = pivots[start_idx : start_idx + 6]
            if not self._is_alternating(candidate):
                continue

            is_bearish = candidate[0].type == "high"
            if not is_bearish:
                continue

            w0, w1, w2, w3, w4, w5 = candidate
            score = self._validate_impulse_bearish(w0, w1, w2, w3, w4, w5, bars)
            if score > 0:
                labels = [
                    WaveLabel(w1.timestamp, w1.price, "1", "impulse", round(score, 2)),
                    WaveLabel(w2.timestamp, w2.price, "2", "impulse", round(score, 2)),
                    WaveLabel(w3.timestamp, w3.price, "3", "impulse", round(score, 2)),
                    WaveLabel(w4.timestamp, w4.price, "4", "impulse", round(score, 2)),
                    WaveLabel(w5.timestamp, w5.price, "5", "impulse", round(score, 2)),
                ]
                candidates.append((labels, score))

        # Sort by score and deduplicate (remove near-identical candidates)
        candidates.sort(key=lambda c: c[1], reverse=True)
        filtered: list[tuple[list[WaveLabel], float]] = []
        for labels, score in candidates:
            # Check not too similar to already-selected candidates
            timestamps = {l.timestamp for l in labels}
            is_duplicate = False
            for existing, _ in filtered:
                existing_ts = {l.timestamp for l in existing}
                overlap = len(timestamps & existing_ts)
                if overlap >= 4:  # 4 out of 5 labels overlap → too similar
                    is_duplicate = True
                    break
            if not is_duplicate:
                filtered.append((labels, score))
            if len(filtered) >= max_candidates:
                break

        return filtered

    def _find_impulse_wave(
        self, pivots: list[Pivot], bars: list[dict]
    ) -> list[WaveLabel]:
        """Find a 5-wave impulse pattern in pivots."""
        # Need alternating pivots: we look for sequences of 6 pivots
        # (start + 5 waves) that form valid impulse patterns

        best_labels = []
        best_score = 0.0

        # Try starting from each pivot
        for start_idx in range(len(pivots) - 5):
            candidate = pivots[start_idx : start_idx + 6]

            # Verify alternating types
            if not self._is_alternating(candidate):
                continue

            # Determine if bullish or bearish impulse
            is_bullish = candidate[0].type == "low"

            if not is_bullish:
                # For bearish impulse, skip for now (focus on bullish)
                continue

            # Map to wave points: 0=start, 1=wave1, 2=wave2, 3=wave3, 4=wave4, 5=wave5
            w0 = candidate[0]  # Start (low)
            w1 = candidate[1]  # Wave 1 end (high)
            w2 = candidate[2]  # Wave 2 end (low)
            w3 = candidate[3]  # Wave 3 end (high)
            w4 = candidate[4]  # Wave 4 end (low)
            w5 = candidate[5]  # Wave 5 end (high)

            # Validate Elliott Wave rules
            score = self._validate_impulse(w0, w1, w2, w3, w4, w5, bars)
            if score > best_score:
                best_score = score
                best_labels = [
                    WaveLabel(w1.timestamp, w1.price, "1", "impulse", round(score, 2)),
                    WaveLabel(w2.timestamp, w2.price, "2", "impulse", round(score, 2)),
                    WaveLabel(w3.timestamp, w3.price, "3", "impulse", round(score, 2)),
                    WaveLabel(w4.timestamp, w4.price, "4", "impulse", round(score, 2)),
                    WaveLabel(w5.timestamp, w5.price, "5", "impulse", round(score, 2)),
                ]

        # Also try bearish
        for start_idx in range(len(pivots) - 5):
            candidate = pivots[start_idx : start_idx + 6]
            if not self._is_alternating(candidate):
                continue

            is_bearish = candidate[0].type == "high"
            if not is_bearish:
                continue

            w0 = candidate[0]  # Start (high)
            w1 = candidate[1]  # Wave 1 end (low)
            w2 = candidate[2]  # Wave 2 end (high)
            w3 = candidate[3]  # Wave 3 end (low)
            w4 = candidate[4]  # Wave 4 end (high)
            w5 = candidate[5]  # Wave 5 end (low)

            score = self._validate_impulse_bearish(w0, w1, w2, w3, w4, w5, bars)
            if score > best_score:
                best_score = score
                best_labels = [
                    WaveLabel(w1.timestamp, w1.price, "1", "impulse", round(score, 2)),
                    WaveLabel(w2.timestamp, w2.price, "2", "impulse", round(score, 2)),
                    WaveLabel(w3.timestamp, w3.price, "3", "impulse", round(score, 2)),
                    WaveLabel(w4.timestamp, w4.price, "4", "impulse", round(score, 2)),
                    WaveLabel(w5.timestamp, w5.price, "5", "impulse", round(score, 2)),
                ]

        return best_labels

    def _validate_impulse(
        self,
        w0: Pivot, w1: Pivot, w2: Pivot,
        w3: Pivot, w4: Pivot, w5: Pivot,
        bars: list[dict],
    ) -> float:
        """Validate bullish impulse wave rules. Returns confidence score 0-1."""
        score = 0.0

        wave1 = w1.price - w0.price
        wave2_retrace = w1.price - w2.price
        wave3 = w3.price - w2.price
        wave4_retrace = w3.price - w4.price
        wave5 = w5.price - w4.price

        # All impulse waves must be positive (bullish)
        if wave1 <= 0 or wave3 <= 0 or wave5 <= 0:
            return 0.0

        # Rule 1: Wave 2 cannot retrace more than 100% of Wave 1
        if wave2_retrace >= wave1:
            return 0.0
        score += 0.2

        # Rule 2: Wave 3 cannot be the shortest wave
        if wave3 < wave1 and wave3 < wave5:
            return 0.0
        score += 0.2

        # Rule 3: Wave 4 cannot overlap Wave 1 territory
        if w4.price <= w1.price:
            return 0.0  # Strict rule (except diagonals)
        score += 0.2

        # Fibonacci confirmation for Wave 2
        w2_ratio = wave2_retrace / wave1
        if 0.382 <= w2_ratio <= 0.786:
            score += 0.15

        # Fibonacci confirmation for Wave 3
        w3_ratio = wave3 / wave1
        if w3_ratio >= 1.382:
            score += 0.15

        # Wave 5 confirmation
        w5_ratio = wave5 / wave1
        if 0.618 <= w5_ratio <= 1.618:
            score += 0.1

        return min(score, 1.0)

    def _validate_impulse_bearish(
        self,
        w0: Pivot, w1: Pivot, w2: Pivot,
        w3: Pivot, w4: Pivot, w5: Pivot,
        bars: list[dict],
    ) -> float:
        """Validate bearish impulse wave rules. Returns confidence score 0-1."""
        score = 0.0

        wave1 = w0.price - w1.price
        wave2_retrace = w2.price - w1.price
        wave3 = w2.price - w3.price
        wave4_retrace = w4.price - w3.price
        wave5 = w4.price - w5.price

        if wave1 <= 0 or wave3 <= 0 or wave5 <= 0:
            return 0.0

        if wave2_retrace >= wave1:
            return 0.0
        score += 0.2

        if wave3 < wave1 and wave3 < wave5:
            return 0.0
        score += 0.2

        if w4.price >= w1.price:
            return 0.0
        score += 0.2

        w2_ratio = wave2_retrace / wave1
        if 0.382 <= w2_ratio <= 0.786:
            score += 0.15

        w3_ratio = wave3 / wave1
        if w3_ratio >= 1.382:
            score += 0.15

        w5_ratio = wave5 / wave1
        if 0.618 <= w5_ratio <= 1.618:
            score += 0.1

        return min(score, 1.0)

    def _find_corrective_wave(self, pivots: list[Pivot]) -> list[WaveLabel]:
        """Find corrective pattern in recent pivots.

        Tries triangle, zigzag, flat in order of specificity, falls back to
        simple A-B-C if none match.
        """
        # Try triangle first (needs 6+ pivots for A-B-C-D-E)
        result = self._detect_triangle(pivots)
        if result:
            return result

        # Try zigzag (sharp A, shallow B retrace)
        result = self._detect_zigzag(pivots)
        if result:
            return result

        # Try flat (B retraces nearly all of A)
        result = self._detect_flat(pivots)
        if result:
            return result

        # Fallback: generic A-B-C
        return self._detect_generic_abc(pivots)

    def _detect_zigzag(self, pivots: list[Pivot]) -> list[WaveLabel]:
        """Detect zigzag corrective pattern (5-3-5 internal structure).

        Key rule: B retraces 50-78.6% of A, C extends >= 61.8% of A.
        Zigzags are sharp, impulsive corrections.
        """
        if len(pivots) < 4:
            return []

        for start in range(len(pivots) - 3, max(-1, len(pivots) - 6), -1):
            if start < 0:
                break
            candidate = pivots[start : start + 4]
            if len(candidate) < 4:
                continue
            if not self._is_alternating(candidate):
                continue

            origin = candidate[0]
            a = candidate[1]
            b = candidate[2]
            c = candidate[3]

            a_move = abs(a.price - origin.price)
            if a_move == 0:
                continue

            b_retrace = abs(b.price - a.price)
            b_ratio = b_retrace / a_move
            c_move = abs(c.price - b.price)
            c_ratio = c_move / a_move

            # Zigzag: B retraces 50-78.6% of A (not too deep)
            if not (0.50 <= b_ratio <= 0.786):
                continue

            # C extends at least 61.8% of A, typically near 100% or 161.8%
            if c_ratio < 0.618:
                continue

            confidence = 0.55
            # Tighter B retrace (closer to 61.8%) = higher confidence
            if 0.55 <= b_ratio <= 0.70:
                confidence += 0.15
            # C near 100% or 161.8% of A
            if 0.90 <= c_ratio <= 1.15:
                confidence += 0.15
            elif 1.50 <= c_ratio <= 1.70:
                confidence += 0.10

            return [
                WaveLabel(a.timestamp, a.price, "A", "corrective", round(confidence, 2), corrective_type="zigzag"),
                WaveLabel(b.timestamp, b.price, "B", "corrective", round(confidence, 2), corrective_type="zigzag"),
                WaveLabel(c.timestamp, c.price, "C", "corrective", round(confidence, 2), corrective_type="zigzag"),
            ]
        return []

    def _detect_flat(self, pivots: list[Pivot]) -> list[WaveLabel]:
        """Detect flat corrective pattern (3-3-5 internal structure).

        Key rule: B retraces 80-138.2% of A (almost all of it or exceeds it).
        Regular flat: B ~ 90-105% of A. Expanded flat: B > 105% of A.
        """
        if len(pivots) < 4:
            return []

        for start in range(len(pivots) - 3, max(-1, len(pivots) - 6), -1):
            if start < 0:
                break
            candidate = pivots[start : start + 4]
            if len(candidate) < 4:
                continue
            if not self._is_alternating(candidate):
                continue

            origin = candidate[0]
            a = candidate[1]
            b = candidate[2]
            c = candidate[3]

            a_move = abs(a.price - origin.price)
            if a_move == 0:
                continue

            b_retrace = abs(b.price - a.price)
            b_ratio = b_retrace / a_move
            c_move = abs(c.price - b.price)
            c_ratio = c_move / a_move

            # Flat: B retraces 80-138.2% of A (deep retrace or exceeds)
            if not (0.80 <= b_ratio <= 1.382):
                continue

            # C should be at least 61.8% of A
            if c_ratio < 0.618:
                continue

            confidence = 0.55
            # Regular flat: B ~ 90-105%
            if 0.90 <= b_ratio <= 1.05:
                confidence += 0.15
            # Expanded flat: B exceeds A start
            elif 1.05 < b_ratio <= 1.382:
                confidence += 0.10
            # C near 100-161.8% of A
            if 0.90 <= c_ratio <= 1.70:
                confidence += 0.10

            return [
                WaveLabel(a.timestamp, a.price, "A", "corrective", round(confidence, 2), corrective_type="flat"),
                WaveLabel(b.timestamp, b.price, "B", "corrective", round(confidence, 2), corrective_type="flat"),
                WaveLabel(c.timestamp, c.price, "C", "corrective", round(confidence, 2), corrective_type="flat"),
            ]
        return []

    def _detect_triangle(self, pivots: list[Pivot]) -> list[WaveLabel]:
        """Detect contracting triangle pattern (3-3-3-3-3).

        Key rule: 5 alternating waves (A-E) where each successive wave is
        smaller than the previous. Convergence toward an apex.
        """
        if len(pivots) < 6:
            return []

        for start in range(len(pivots) - 5, max(-1, len(pivots) - 8), -1):
            if start < 0:
                break
            candidate = pivots[start : start + 6]
            if len(candidate) < 6:
                continue
            if not self._is_alternating(candidate):
                continue

            origin = candidate[0]
            a = candidate[1]
            b = candidate[2]
            c = candidate[3]
            d = candidate[4]
            e = candidate[5]

            # Compute wave magnitudes
            mag_a = abs(a.price - origin.price)
            mag_b = abs(b.price - a.price)
            mag_c = abs(c.price - b.price)
            mag_d = abs(d.price - c.price)
            mag_e = abs(e.price - d.price)

            if mag_a == 0:
                continue

            # Triangle: each wave should generally be smaller than the previous
            # Allow some tolerance: at least 3 of 4 successive pairs must contract
            contracting = 0
            if mag_b < mag_a:
                contracting += 1
            if mag_c < mag_b:
                contracting += 1
            if mag_d < mag_c:
                contracting += 1
            if mag_e < mag_d:
                contracting += 1

            if contracting < 3:
                continue

            # Overall: E should be significantly smaller than A
            if mag_e > mag_a * 0.8:
                continue

            confidence = 0.55
            if contracting == 4:
                confidence += 0.15
            # Convergence: highs getting lower, lows getting higher
            highs = [p.price for p in candidate if p.type == "high"]
            lows = [p.price for p in candidate if p.type == "low"]
            if len(highs) >= 2 and len(lows) >= 2:
                if highs[-1] < highs[0] and lows[-1] > lows[0]:
                    confidence += 0.15

            return [
                WaveLabel(a.timestamp, a.price, "A", "corrective", round(confidence, 2), corrective_type="triangle"),
                WaveLabel(b.timestamp, b.price, "B", "corrective", round(confidence, 2), corrective_type="triangle"),
                WaveLabel(c.timestamp, c.price, "C", "corrective", round(confidence, 2), corrective_type="triangle"),
                WaveLabel(d.timestamp, d.price, "D", "corrective", round(confidence, 2), corrective_type="triangle"),
                WaveLabel(e.timestamp, e.price, "E", "corrective", round(confidence, 2), corrective_type="triangle"),
            ]
        return []

    def _detect_generic_abc(self, pivots: list[Pivot]) -> list[WaveLabel]:
        """Fallback: detect generic A-B-C corrective without specific type."""
        if len(pivots) < 3:
            return []

        for start in range(len(pivots) - 3, max(-1, len(pivots) - 6), -1):
            if start < 0:
                break
            candidate = pivots[start : start + 4]
            if len(candidate) < 4:
                continue
            if not self._is_alternating(candidate):
                continue

            a = candidate[1]
            b = candidate[2]
            c = candidate[3]

            confidence = 0.5
            a_move = abs(a.price - candidate[0].price)
            b_retrace = abs(b.price - a.price)
            if a_move > 0 and 0.382 <= b_retrace / a_move <= 0.786:
                confidence += 0.2
            c_move = abs(c.price - b.price)
            if a_move > 0 and c_move >= a_move * 0.618:
                confidence += 0.15

            if confidence >= 0.5:
                return [
                    WaveLabel(a.timestamp, a.price, "A", "corrective", round(confidence, 2)),
                    WaveLabel(b.timestamp, b.price, "B", "corrective", round(confidence, 2)),
                    WaveLabel(c.timestamp, c.price, "C", "corrective", round(confidence, 2)),
                ]
        return []

    # ==================== Multi-Degree Wave Detection ====================

    def detect_multi_degree_waves(
        self, market_data: dict[str, Any], lookback: int = 5, max_depth: int = 2
    ) -> list[WaveLabel]:
        """
        Detect waves at multiple degrees of trend.
        Starts at Primary degree, then recursively finds sub-waves within each
        impulse wave at the next lower degree.
        """
        all_labels: list[WaveLabel] = []

        # Start at Primary degree
        start_degree_idx = WAVE_DEGREES.index("Primary")
        pivots = self.detect_pivots(market_data, lookback=lookback)
        self._detect_waves_recursive(
            pivots, market_data["bars"], start_degree_idx, max_depth, 0, all_labels
        )

        return all_labels

    def _detect_waves_recursive(
        self,
        pivots: list[Pivot],
        bars: list[dict],
        degree_idx: int,
        max_depth: int,
        current_depth: int,
        all_labels: list[WaveLabel],
    ) -> None:
        """Recursively detect wave patterns at decreasing degrees."""
        if current_depth >= max_depth or degree_idx >= len(WAVE_DEGREES):
            return

        degree = WAVE_DEGREES[degree_idx]
        labels = self.detect_wave_pattern(pivots, bars)

        if not labels:
            return

        # Get label formatting for this degree
        fmt = DEGREE_LABELS.get(degree, DEGREE_LABELS["Intermediate"])

        # Relabel with degree-specific formatting
        for lbl in labels:
            if lbl.wave_type == "impulse":
                idx = int(lbl.label) - 1 if lbl.label.isdigit() and 1 <= int(lbl.label) <= 5 else -1
                if 0 <= idx < len(fmt["impulse"]):
                    lbl.label = fmt["impulse"][idx]
            elif lbl.corrective_type == "triangle":
                idx = ord(lbl.label.upper()) - ord("A") if lbl.label.upper() in "ABCDE" else -1
                if 0 <= idx < len(fmt.get("triangle", [])):
                    lbl.label = fmt["triangle"][idx]
            else:
                idx = ord(lbl.label.upper()) - ord("A") if lbl.label.upper() in "ABC" else -1
                if 0 <= idx < len(fmt["corrective"]):
                    lbl.label = fmt["corrective"][idx]

            lbl.degree = degree
            all_labels.append(lbl)

        # For each impulse wave, try to detect sub-waves
        impulse_labels = [l for l in labels if l.wave_type == "impulse"]
        if len(impulse_labels) >= 2:
            for i in range(len(impulse_labels) - 1):
                w_start = impulse_labels[i]
                w_end = impulse_labels[i + 1]

                # Get sub-pivots within this wave's time range
                sub_pivots = [
                    p for p in pivots
                    if w_start.timestamp <= p.timestamp <= w_end.timestamp
                ]

                if len(sub_pivots) >= 6:
                    # Use smaller lookback for sub-waves
                    sub_lookback = max(3, lookback - 1)
                    sub_bars = [
                        b for b in bars
                        if w_start.timestamp <= b["timestamp"] <= w_end.timestamp
                    ]
                    if len(sub_bars) >= sub_lookback * 2 + 1:
                        self._detect_waves_recursive(
                            sub_pivots, sub_bars,
                            degree_idx + 1, max_depth, current_depth + 1, all_labels,
                        )

    # ==================== Trend Channels ====================

    def calculate_trend_channels(
        self, wave_labels: list[WaveLabel], pivots: list[Pivot]
    ) -> list[dict]:
        """Calculate Elliott Wave trend channels from detected wave patterns."""
        if len(wave_labels) < 5:
            return []

        channels = []

        # Find impulse wave sets (labels 1-5)
        impulse_labels = [lbl for lbl in wave_labels if lbl.wave_type == "impulse"]
        if len(impulse_labels) < 5:
            return []

        # Map by label number
        label_map: dict[str, WaveLabel] = {}
        for lbl in impulse_labels:
            label_map[lbl.label] = lbl

        # Try different label formats (plain, parenthesized, roman)
        label_sets = [
            ["1", "2", "3", "4", "5"],
            ["(1)", "(2)", "(3)", "(4)", "(5)"],
            ["i", "ii", "iii", "iv", "v"],
        ]
        found = False
        w1 = w2 = w3 = w4 = w5 = None
        for ls in label_sets:
            if all(k in label_map for k in ls):
                w1, w2, w3, w4, w5 = [label_map[k] for k in ls]
                found = True
                break
        if not found:
            return []

        # Find the wave start (w0) - the pivot just before wave 1
        w0_price = w2.price  # fallback
        for p in pivots:
            if p.timestamp < w1.timestamp and p.type != ("high" if w1.price > w2.price else "low"):
                w0_price = p.price
        # Use the most recent pivot before wave 1
        pre_w1_pivots = [p for p in pivots if p.timestamp < w1.timestamp]
        if pre_w1_pivots:
            w0_price = pre_w1_pivots[-1].price
            w0_ts = pre_w1_pivots[-1].timestamp
        else:
            w0_ts = w1.timestamp

        # Base channel: line from w0 through w2, parallel through w1
        # This is a 2-point trendline
        channels.append({
            "start_timestamp": w0_ts,
            "start_price": round(w0_price, 4),
            "end_timestamp": w2.timestamp,
            "end_price": round(w2.price, 4),
            "type": "base",
            "parallel_start_price": round(w1.price, 4),
            "parallel_end_price": round(w1.price + (w2.price - w0_price), 4),
        })

        # Acceleration channel: line from w2 through w4, parallel through w3
        time_span = w4.timestamp - w2.timestamp
        price_slope = (w4.price - w2.price) / time_span if time_span > 0 else 0
        parallel_end = w3.price + price_slope * (w4.timestamp - w3.timestamp) if time_span > 0 else w3.price

        channels.append({
            "start_timestamp": w2.timestamp,
            "start_price": round(w2.price, 4),
            "end_timestamp": w4.timestamp,
            "end_price": round(w4.price, 4),
            "type": "acceleration",
            "parallel_start_price": round(w3.price, 4),
            "parallel_end_price": round(parallel_end, 4),
        })

        return channels

    def _is_alternating(self, pivots: list[Pivot]) -> bool:
        """Check if pivot types alternate (high-low-high-low...)."""
        for i in range(1, len(pivots)):
            if pivots[i].type == pivots[i - 1].type:
                return False
        return True


# ==================== Response Builder ====================


def build_wave_analysis_response(
    analyzer: WaveAnalyzer,
    market_data: dict[str, Any],
    lookback: int = 5,
    zone_threshold_pct: float = 1.5,
    include_fibs: bool = True,
    include_sr: bool = True,
    include_waves: bool = True,
    include_divergences: bool = True,
    include_channels: bool = True,
    indicators: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Build complete wave analysis response combining all Phase 2+3 features."""
    pivots = analyzer.detect_pivots(market_data, lookback=lookback)

    response: dict[str, Any] = {
        "pivots": [asdict(p) for p in pivots],
    }

    if include_fibs:
        retracements = analyzer.calculate_fibonacci_retracements(pivots)
        extensions = analyzer.calculate_fibonacci_extensions(pivots)
        response["fibonacci"] = {
            "retracements": [r.to_dict() for r in retracements],
            "extensions": extensions,
        }

    if include_sr:
        zones = analyzer.detect_zones(
            pivots, market_data["bars"],
            zone_threshold_pct=zone_threshold_pct,
            indicators=indicators,
        )
        response["support_resistance"] = [asdict(z) for z in zones]

    wave_labels = []
    if include_waves:
        # Use multi-degree detection for richer wave analysis
        wave_labels = analyzer.detect_multi_degree_waves(market_data, lookback=lookback, max_depth=2)
        if not wave_labels:
            # Fallback to single-degree detection
            wave_labels = analyzer.detect_wave_pattern(pivots, market_data["bars"])
        response["wave_labels"] = [asdict(lbl) for lbl in wave_labels]

        # Generate alternative wave count scenarios
        scenarios = analyzer.detect_wave_scenarios(pivots, market_data["bars"], max_scenarios=3)
        if scenarios:
            response["scenarios"] = [asdict(s) for s in scenarios]

    if include_divergences and indicators:
        detector = DivergenceDetector()
        rsi_data = indicators.get("rsi")
        macd_data = indicators.get("macd")
        divergences = detector.detect_all(
            market_data["bars"],
            rsi_data=rsi_data,
            macd_data=macd_data,
            lookback=lookback,
        )
        response["divergences"] = [asdict(d) for d in divergences]

    if include_channels and wave_labels:
        channels = analyzer.calculate_trend_channels(wave_labels, pivots)
        response["trend_channels"] = channels

    return response
