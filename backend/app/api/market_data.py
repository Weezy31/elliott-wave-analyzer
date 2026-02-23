from fastapi import APIRouter, HTTPException, Query
from app.services.data_fetcher import DataFetcher

router = APIRouter()
data_fetcher = DataFetcher()


@router.get("/ohlcv/{symbol}")
async def get_ohlcv(
    symbol: str,
    interval: str = Query("1d", regex="^(15m|1h|4h|1d)$"),
    period: str = Query("3y", regex="^(1mo|3mo|6mo|1y|2y|3y|5y|max)$"),
):
    """Fetch OHLCV candlestick data for a symbol."""
    try:
        data = await data_fetcher.fetch_ohlcv(symbol, interval, period)
        return data
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch data: {str(e)}")


@router.get("/search")
async def search_symbols(q: str = Query(..., min_length=1)):
    """Search for ticker symbols."""
    try:
        results = await data_fetcher.search_symbols(q)
        return results
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Search failed: {str(e)}")


@router.get("/info/{symbol}")
async def get_symbol_info(symbol: str):
    """Get detailed information about a symbol."""
    try:
        info = await data_fetcher.get_symbol_info(symbol)
        return info
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to get info: {str(e)}")
