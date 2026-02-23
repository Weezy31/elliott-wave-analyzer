/**
 * Persistence API client — annotations, preferences, and watchlist.
 * Reuses the shared axios instance from api.ts.
 */

import api from './api';
import type {
  WaveLabel,
  FibonacciRetracement,
  SupportResistanceZone,
  OverlayToggles,
  AnalysisSettings,
  Timeframe,
} from '../types';

// ==================== Types ====================

export interface AnnotationsResponse {
  symbol: string;
  timeframe: string;
  wave_labels: WaveLabel[];
  fibonacci: FibonacciRetracement[];
  sr_zones: SupportResistanceZone[];
}

export interface PreferencesResponse {
  overlay_toggles: OverlayToggles | null;
  analysis_settings: AnalysisSettings | null;
  last_symbol: string | null;
  last_timeframe: Timeframe | null;
}

export interface WatchlistItem {
  id: number;
  symbol: string;
  name: string | null;
  exchange: string | null;
  display_order: number;
  last_analysis_at: string | null;
}

// ==================== Annotations ====================

export async function loadAnnotations(
  symbol: string,
  timeframe: Timeframe,
): Promise<AnnotationsResponse> {
  const response = await api.get<AnnotationsResponse>(
    `/persist/annotations/${symbol}`,
    { params: { timeframe } },
  );
  return response.data;
}

export async function saveAnnotations(
  symbol: string,
  timeframe: Timeframe,
  data: {
    wave_labels?: WaveLabel[];
    fibonacci?: FibonacciRetracement[];
    sr_zones?: SupportResistanceZone[];
  },
): Promise<AnnotationsResponse> {
  const response = await api.put<AnnotationsResponse>(
    `/persist/annotations/${symbol}`,
    { symbol, timeframe, ...data },
  );
  return response.data;
}

// ==================== Preferences ====================

export async function loadPreferences(): Promise<PreferencesResponse> {
  const response = await api.get<PreferencesResponse>('/persist/preferences');
  return response.data;
}

export async function savePreference(key: string, value: unknown): Promise<void> {
  await api.put(`/persist/preferences/${key}`, { key, value });
}

// ==================== Watchlist ====================

export async function getWatchlist(): Promise<WatchlistItem[]> {
  const response = await api.get<WatchlistItem[]>('/persist/watchlist');
  return response.data;
}

export async function addToWatchlist(
  symbol: string,
  name?: string,
  exchange?: string,
): Promise<WatchlistItem> {
  const response = await api.post<WatchlistItem>('/persist/watchlist', {
    symbol,
    name,
    exchange,
  });
  return response.data;
}

export async function removeFromWatchlist(symbol: string): Promise<void> {
  await api.delete(`/persist/watchlist/${symbol}`);
}

export async function markAnalyzed(symbol: string): Promise<void> {
  await api.post(`/persist/watchlist/${symbol}/analyzed`);
}

export async function reorderWatchlist(symbols: string[]): Promise<WatchlistItem[]> {
  const response = await api.put<WatchlistItem[]>('/persist/watchlist/reorder', {
    symbols,
  });
  return response.data;
}
