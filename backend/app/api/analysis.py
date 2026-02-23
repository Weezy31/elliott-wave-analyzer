from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
from typing import List, Optional

from app.services.data_fetcher import DataFetcher
from app.analysis.indicators import IndicatorCalculator
from app.analysis.wave_analysis import WaveAnalyzer, build_wave_analysis_response

router = APIRouter()
data_fetcher = DataFetcher()
indicator_calc = IndicatorCalculator()


# ==================== Pydantic Models ====================


class IndicatorPoint(BaseModel):
    timestamp: int
    value: float


class MACDPoint(BaseModel):
    timestamp: int
    macd: float
    signal: float
    histogram: float


class MovingAverageData(BaseModel):
    ema8: List[IndicatorPoint]
    ema20: List[IndicatorPoint]
    ema55: List[IndicatorPoint]
    sma200: List[IndicatorPoint]


class IndicatorsResponse(BaseModel):
    symbol: str
    interval: str
    rsi: List[IndicatorPoint]
    macd: List[MACDPoint]
    obv: List[IndicatorPoint]
    moving_averages: MovingAverageData
    composite_index: Optional[List[IndicatorPoint]] = None
    mfi: Optional[List[IndicatorPoint]] = None


class PivotPoint(BaseModel):
    timestamp: int
    price: float
    type: str


class PivotsResponse(BaseModel):
    symbol: str
    interval: str
    pivots: List[PivotPoint]


class FibLevel(BaseModel):
    level: float
    price: float
    label: str


class FibonacciRetracement(BaseModel):
    start_timestamp: int
    end_timestamp: int
    start_price: float
    end_price: float
    direction: str
    levels: List[FibLevel]


class FibonacciExtension(BaseModel):
    level: float
    price: float
    label: str
    from_timestamp: int


class FibonacciData(BaseModel):
    retracements: List[FibonacciRetracement]
    extensions: List[FibonacciExtension]


class SupportResistanceZone(BaseModel):
    price_low: float
    price_high: float
    price_mid: float
    strength: float
    zone_type: str
    pivot_count: int
    source: Optional[str] = "pivot"


class WaveLabelData(BaseModel):
    timestamp: int
    price: float
    label: str
    wave_type: str
    confidence: float
    degree: Optional[str] = "Intermediate"
    corrective_type: Optional[str] = None


class PivotWithStrength(BaseModel):
    timestamp: int
    price: float
    type: str
    strength: float


class DivergenceData(BaseModel):
    type: str
    indicator: str
    start_timestamp: int
    end_timestamp: int
    start_price: float
    end_price: float
    indicator_start: float
    indicator_end: float
    strength: float


class TrendChannelData(BaseModel):
    start_timestamp: int
    start_price: float
    end_timestamp: int
    end_price: float
    type: str
    parallel_start_price: float
    parallel_end_price: float


class WaveScenarioData(BaseModel):
    scenario_id: str
    name: str
    wave_labels: List[WaveLabelData]
    confidence: float
    invalidation_price: Optional[float] = None


class WaveAnalysisResponse(BaseModel):
    symbol: str
    interval: str
    pivots: List[PivotWithStrength]
    fibonacci: Optional[FibonacciData] = None
    support_resistance: Optional[List[SupportResistanceZone]] = None
    wave_labels: Optional[List[WaveLabelData]] = None
    divergences: Optional[List[DivergenceData]] = None
    trend_channels: Optional[List[TrendChannelData]] = None
    scenarios: Optional[List[WaveScenarioData]] = None


# ==================== Endpoints ====================


@router.get("/indicators/{symbol}", response_model=IndicatorsResponse)
async def get_indicators(
    symbol: str,
    interval: str = Query("1d", regex="^(15m|1h|4h|1d)$"),
    period: str = Query("3y", regex="^(1mo|3mo|6mo|1y|2y|3y|5y|max)$"),
):
    """Calculate RSI, MACD, OBV, and Moving Averages for a symbol."""
    try:
        market_data = await data_fetcher.fetch_ohlcv(symbol, interval, period)
        indicators = indicator_calc.calculate_all(market_data)
        indicators["symbol"] = symbol.upper()
        indicators["interval"] = interval
        return indicators
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to calculate indicators: {str(e)}")


@router.get("/pivots/{symbol}", response_model=PivotsResponse)
async def get_pivot_points(
    symbol: str,
    interval: str = Query("1d", regex="^(15m|1h|4h|1d)$"),
    period: str = Query("3y", regex="^(1mo|3mo|6mo|1y|2y|3y|5y|max)$"),
    threshold: float = Query(5.0, ge=1.0, le=20.0),
):
    """Detect swing high/low pivot points using basic local extrema."""
    try:
        market_data = await data_fetcher.fetch_ohlcv(symbol, interval, period)
        pivots = indicator_calc.detect_pivots(market_data, threshold)
        return {
            "symbol": symbol.upper(),
            "interval": interval,
            "pivots": pivots,
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to detect pivots: {str(e)}")


@router.get("/wave-analysis/{symbol}", response_model=WaveAnalysisResponse)
async def get_wave_analysis(
    symbol: str,
    interval: str = Query("1d", regex="^(15m|1h|4h|1d)$"),
    period: str = Query("3y", regex="^(1mo|3mo|6mo|1y|2y|3y|5y|max)$"),
    lookback: int = Query(5, ge=3, le=20),
    atr_multiplier: float = Query(1.5, ge=0.5, le=5.0),
    zone_threshold_pct: float = Query(1.5, ge=0.5, le=5.0),
    include_fibs: bool = Query(True),
    include_sr: bool = Query(True),
    include_waves: bool = Query(True),
    include_divergences: bool = Query(True),
    include_channels: bool = Query(True),
):
    """
    Complete Elliott Wave analysis with all Phase 2+3 features:
    pivots, Fibonacci levels, S/R zones, wave labels, divergences, trend channels.
    """
    try:
        market_data = await data_fetcher.fetch_ohlcv(symbol, interval, period)

        # Compute indicators for divergence detection
        indicators = None
        if include_divergences:
            indicators = indicator_calc.calculate_all(market_data)

        analyzer = WaveAnalyzer(atr_multiplier=atr_multiplier)
        analysis = build_wave_analysis_response(
            analyzer, market_data,
            lookback=lookback,
            zone_threshold_pct=zone_threshold_pct,
            include_fibs=include_fibs,
            include_sr=include_sr,
            include_waves=include_waves,
            include_divergences=include_divergences,
            include_channels=include_channels,
            indicators=indicators,
        )
        analysis["symbol"] = symbol.upper()
        analysis["interval"] = interval
        return analysis
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Wave analysis failed: {str(e)}")


@router.get("/fibonacci/{symbol}")
async def get_fibonacci_levels(
    symbol: str,
    interval: str = Query("1d", regex="^(15m|1h|4h|1d)$"),
    period: str = Query("1y", regex="^(1mo|3mo|6mo|1y|2y|3y|5y|max)$"),
    start_timestamp: Optional[int] = Query(None),
    end_timestamp: Optional[int] = Query(None),
):
    """Get Fibonacci retracement and extension levels, auto or manual range."""
    try:
        market_data = await data_fetcher.fetch_ohlcv(symbol, interval, period)
        analyzer = WaveAnalyzer()

        if start_timestamp and end_timestamp:
            # Manual range
            bars = market_data["bars"]
            start_bar = next((b for b in bars if b["timestamp"] >= start_timestamp), None)
            end_bar = next((b for b in bars if b["timestamp"] >= end_timestamp), None)

            if not start_bar or not end_bar:
                raise ValueError("Invalid timestamps - not found in data range")

            start_price = start_bar["high"] if end_bar["close"] > start_bar["close"] else start_bar["low"]
            end_price = end_bar["high"] if end_bar["close"] > start_bar["close"] else end_bar["low"]
            direction = "up" if end_price > start_price else "down"
            price_range = end_price - start_price

            levels = []
            for ratio in analyzer.FIB_RETRACEMENT_LEVELS:
                if direction == "up":
                    fib_price = end_price - (price_range * ratio)
                else:
                    fib_price = end_price + (abs(price_range) * ratio)
                levels.append({
                    "level": ratio,
                    "price": round(fib_price, 4),
                    "label": f"{ratio * 100:.1f}%",
                })

            return {
                "symbol": symbol.upper(),
                "interval": interval,
                "mode": "manual",
                "retracement": {
                    "start_timestamp": start_timestamp,
                    "end_timestamp": end_timestamp,
                    "start_price": round(start_price, 4),
                    "end_price": round(end_price, 4),
                    "direction": direction,
                    "levels": levels,
                },
            }
        else:
            # Auto from pivots
            pivots = analyzer.detect_pivots(market_data)
            fibs = analyzer.calculate_fibonacci_retracements(pivots)
            extensions = analyzer.calculate_fibonacci_extensions(pivots)
            return {
                "symbol": symbol.upper(),
                "interval": interval,
                "mode": "auto",
                "retracements": [f.to_dict() for f in fibs],
                "extensions": extensions,
            }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Fibonacci calculation failed: {str(e)}")
