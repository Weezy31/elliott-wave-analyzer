import axios from 'axios';
import type {
  MarketDataResponse,
  IndicatorsResponse,
  PivotsResponse,
  WaveAnalysisResponse,
  SymbolSearchResult,
  SymbolInfo,
  Timeframe,
} from '../types';

const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
});

// ==================== Market Data ====================

export async function fetchMarketData(
  symbol: string,
  interval: Timeframe = '1d',
  period: string = '3y'
): Promise<MarketDataResponse> {
  const response = await api.get<MarketDataResponse>(`/market/ohlcv/${symbol}`, {
    params: { interval, period },
  });
  return response.data;
}

export async function searchSymbols(query: string): Promise<SymbolSearchResult[]> {
  const response = await api.get<SymbolSearchResult[]>('/market/search', {
    params: { q: query },
  });
  return response.data;
}

export async function getSymbolInfo(symbol: string): Promise<SymbolInfo> {
  const response = await api.get<SymbolInfo>(`/market/info/${symbol}`);
  return response.data;
}

// ==================== Indicators ====================

export async function fetchIndicators(
  symbol: string,
  interval: Timeframe = '1d',
  period: string = '3y'
): Promise<IndicatorsResponse> {
  const response = await api.get<IndicatorsResponse>(`/analysis/indicators/${symbol}`, {
    params: { interval, period },
  });
  return response.data;
}

// ==================== Pivots ====================

export async function fetchPivots(
  symbol: string,
  interval: Timeframe = '1d',
  period: string = '3y',
  threshold: number = 5.0
): Promise<PivotsResponse> {
  const response = await api.get<PivotsResponse>(`/analysis/pivots/${symbol}`, {
    params: { interval, period, threshold },
  });
  return response.data;
}

// ==================== Wave Analysis (Phase 2) ====================

export async function fetchWaveAnalysis(
  symbol: string,
  interval: Timeframe = '1d',
  period: string = '3y',
  lookback: number = 5,
  atr_multiplier: number = 1.5,
  zone_threshold_pct: number = 1.5,
  include_fibs: boolean = true,
  include_sr: boolean = true,
  include_waves: boolean = true,
  include_divergences: boolean = true,
  include_channels: boolean = true,
): Promise<WaveAnalysisResponse> {
  const response = await api.get<WaveAnalysisResponse>(`/analysis/wave-analysis/${symbol}`, {
    params: {
      interval,
      period,
      lookback,
      atr_multiplier,
      zone_threshold_pct,
      include_fibs,
      include_sr,
      include_waves,
      include_divergences,
      include_channels,
    },
  });
  return response.data;
}

// ==================== Error Handler ====================

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const message = error.response?.data?.detail || error.message || 'An error occurred';
    console.error('API Error:', message);
    return Promise.reject(new Error(message));
  }
);

export default api;
