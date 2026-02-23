import { create } from 'zustand';
import type {
  AppState,
  Timeframe,
  OverlayToggles,
  AnalysisSettings,
  EditMode,
  ScenarioViewMode,
  SelectedAnnotation,
  WaveValidationWarning,
  WaveLabel,
  FibonacciRetracement,
  SupportResistanceZone,
} from '../types';
import {
  fetchMarketData,
  fetchIndicators,
  fetchPivots,
  getSymbolInfo,
  fetchWaveAnalysis,
} from '../utils/api';
import {
  loadAnnotations,
  saveAnnotations,
  loadPreferences,
  savePreference,
  getWatchlist,
  addToWatchlist as apiAddToWatchlist,
  removeFromWatchlist as apiRemoveFromWatchlist,
  reorderWatchlist as apiReorderWatchlist,
  markAnalyzed,
} from '../utils/persistApi';

const DEFAULT_OVERLAYS: OverlayToggles = {
  ema8: true,
  ema20: true,
  ema55: true,
  sma200: true,
  volume: true,
  rsi: true,
  macd: true,
  compositeIndex: false,
  pivots: true,
  fibonacci: false,
  supportResistance: false,
  waveLabels: true,
  divergences: false,
  trendChannels: false,
  logScale: false,
  obv: false,
  mfi: false,
};

const DEFAULT_ANALYSIS_SETTINGS: AnalysisSettings = {
  lookback: 5,
  atrMultiplier: 1.5,
  zoneThresholdPct: 1.5,
};

const generateId = () => `label_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

/** Helper to fetch wave analysis using current settings */
async function fetchWaveWithSettings(symbol: string, timeframe: Timeframe, settings: AnalysisSettings) {
  return fetchWaveAnalysis(
    symbol,
    timeframe,
    '3y',
    settings.lookback,
    settings.atrMultiplier,
    settings.zoneThresholdPct,
  );
}

/** Fire-and-forget: update watchlist last_analysis_at if symbol is in watchlist */
function markWatchlistAnalyzed(symbol: string, get: () => AppState, set: (partial: Partial<AppState> | ((state: AppState) => Partial<AppState>)) => void) {
  const wl = get().watchlist;
  const sym = symbol.toUpperCase();
  if (wl.some((w) => w.symbol === sym)) {
    markAnalyzed(symbol).then(() => {
      set((state) => ({
        watchlist: state.watchlist.map((w) =>
          w.symbol === sym
            ? { ...w, last_analysis_at: new Date().toISOString() }
            : w
        ),
      }));
    }).catch(() => {});
  }
}

// ==================== Debounced Persistence ====================

let annotationSaveTimer: ReturnType<typeof setTimeout> | null = null;
let preferenceSaveTimer: ReturnType<typeof setTimeout> | null = null;

function debouncedSaveAnnotations(get: () => AppState) {
  if (annotationSaveTimer) clearTimeout(annotationSaveTimer);
  annotationSaveTimer = setTimeout(async () => {
    const { symbol, timeframe, manualWaveLabels, manualFibonacci, manualSRZones } = get();
    if (!symbol) return;
    try {
      await saveAnnotations(symbol, timeframe, {
        wave_labels: manualWaveLabels,
        fibonacci: manualFibonacci,
        sr_zones: manualSRZones,
      });
    } catch (e) {
      console.warn('Failed to save annotations:', e);
    }
  }, 500);
}

function debouncedSavePreferences(get: () => AppState) {
  if (preferenceSaveTimer) clearTimeout(preferenceSaveTimer);
  preferenceSaveTimer = setTimeout(async () => {
    const { overlays, analysisSettings } = get();
    try {
      await savePreference('overlay_toggles', overlays);
      await savePreference('analysis_settings', analysisSettings);
    } catch (e) {
      console.warn('Failed to save preferences:', e);
    }
  }, 1000);
}

// ==================== Store ====================

export const useAppStore = create<AppState>((set, get) => ({
  symbol: null,
  symbolInfo: null,
  timeframe: '1d',
  marketData: null,
  indicators: null,
  pivots: [],
  waveAnalysis: null,
  isLoading: false,
  error: null,
  overlays: DEFAULT_OVERLAYS,
  analysisSettings: DEFAULT_ANALYSIS_SETTINGS,
  editMode: 'none',
  manualWaveLabels: [],
  manualFibonacci: [],
  manualSRZones: [],
  watchlist: [],
  isInitialized: false,
  activeScenario: 'primary',
  scenarioViewMode: 'single' as ScenarioViewMode,
  selectedAnnotation: null,
  validationWarnings: [],

  // ==================== App Initialization ====================

  initApp: async () => {
    try {
      const prefs = await loadPreferences();
      const updates: Partial<AppState> = { isInitialized: true };

      if (prefs.overlay_toggles) {
        // Merge with defaults to handle any new toggles added in future
        updates.overlays = { ...DEFAULT_OVERLAYS, ...prefs.overlay_toggles };
      }
      if (prefs.analysis_settings) {
        updates.analysisSettings = { ...DEFAULT_ANALYSIS_SETTINGS, ...prefs.analysis_settings };
      }
      if (prefs.last_timeframe) {
        updates.timeframe = prefs.last_timeframe;
      }

      set(updates);

      // Load watchlist
      try {
        const wl = await getWatchlist();
        set({ watchlist: wl });
      } catch {
        // First run, no watchlist
      }

      // Auto-load last symbol if available
      if (prefs.last_symbol) {
        get().setSymbol(prefs.last_symbol);
      }
    } catch {
      // Backend not ready or first run — use defaults
      set({ isInitialized: true });
    }
  },

  // ==================== Symbol & Timeframe ====================

  setSymbol: async (symbol: string) => {
    const { timeframe, analysisSettings } = get();
    set({ isLoading: true, error: null, symbol });

    // Save last symbol preference (fire-and-forget)
    savePreference('last_symbol', symbol).catch(() => {});

    try {
      const [marketData, indicators, pivotsResponse, symbolInfo] = await Promise.all([
        fetchMarketData(symbol, timeframe),
        fetchIndicators(symbol, timeframe),
        fetchPivots(symbol, timeframe),
        getSymbolInfo(symbol),
      ]);

      // Load saved annotations from DB instead of clearing to empty
      let savedWaveLabels: WaveLabel[] = [];
      let savedFibonacci: FibonacciRetracement[] = [];
      let savedSRZones: SupportResistanceZone[] = [];
      try {
        const saved = await loadAnnotations(symbol, timeframe);
        savedWaveLabels = saved.wave_labels || [];
        savedFibonacci = saved.fibonacci || [];
        savedSRZones = saved.sr_zones || [];
      } catch {
        // No saved annotations yet
      }

      set({
        marketData,
        indicators,
        pivots: pivotsResponse.pivots,
        symbolInfo,
        isLoading: false,
        manualWaveLabels: savedWaveLabels,
        manualFibonacci: savedFibonacci,
        manualSRZones: savedSRZones,
      });

      try {
        const waveAnalysis = await fetchWaveWithSettings(symbol, timeframe, analysisSettings);
        set({ waveAnalysis });
        markWatchlistAnalyzed(symbol, get, set);
      } catch {
        console.warn('Phase 2 wave analysis failed, continuing without it');
        set({ waveAnalysis: null });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to fetch data';
      set({ error: message, isLoading: false });
    }
  },

  setTimeframe: async (timeframe: Timeframe) => {
    const { symbol, analysisSettings } = get();
    if (!symbol) return;

    set({ isLoading: true, error: null, timeframe });

    // Save last timeframe preference (fire-and-forget)
    savePreference('last_timeframe', timeframe).catch(() => {});

    try {
      const [marketData, indicators, pivotsResponse] = await Promise.all([
        fetchMarketData(symbol, timeframe),
        fetchIndicators(symbol, timeframe),
        fetchPivots(symbol, timeframe),
      ]);

      // Load saved annotations for this symbol+timeframe
      let savedWaveLabels: WaveLabel[] = [];
      let savedFibonacci: FibonacciRetracement[] = [];
      let savedSRZones: SupportResistanceZone[] = [];
      try {
        const saved = await loadAnnotations(symbol, timeframe);
        savedWaveLabels = saved.wave_labels || [];
        savedFibonacci = saved.fibonacci || [];
        savedSRZones = saved.sr_zones || [];
      } catch {
        // No saved annotations
      }

      set({
        marketData,
        indicators,
        pivots: pivotsResponse.pivots,
        isLoading: false,
        manualWaveLabels: savedWaveLabels,
        manualFibonacci: savedFibonacci,
        manualSRZones: savedSRZones,
      });

      try {
        const waveAnalysis = await fetchWaveWithSettings(symbol, timeframe, analysisSettings);
        set({ waveAnalysis });
        markWatchlistAnalyzed(symbol, get, set);
      } catch {
        set({ waveAnalysis: null });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to fetch data';
      set({ error: message, isLoading: false });
    }
  },

  // ==================== Overlays & Settings ====================

  toggleOverlay: (overlay: keyof OverlayToggles) => {
    set((state) => ({
      overlays: {
        ...state.overlays,
        [overlay]: !state.overlays[overlay],
      },
    }));
    debouncedSavePreferences(get);
  },

  refreshData: async () => {
    const { symbol, timeframe, analysisSettings } = get();
    if (!symbol) return;

    set({ isLoading: true, error: null });

    try {
      const [marketData, indicators, pivotsResponse] = await Promise.all([
        fetchMarketData(symbol, timeframe),
        fetchIndicators(symbol, timeframe),
        fetchPivots(symbol, timeframe),
      ]);

      set({
        marketData,
        indicators,
        pivots: pivotsResponse.pivots,
        isLoading: false,
      });

      try {
        const waveAnalysis = await fetchWaveWithSettings(symbol, timeframe, analysisSettings);
        set({ waveAnalysis });
        markWatchlistAnalyzed(symbol, get, set);
      } catch {
        set({ waveAnalysis: null });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to refresh data';
      set({ error: message, isLoading: false });
    }
  },

  updateAnalysisSettings: async (updates: Partial<AnalysisSettings>) => {
    const { symbol, timeframe, analysisSettings } = get();
    const newSettings = { ...analysisSettings, ...updates };
    set({ analysisSettings: newSettings });
    debouncedSavePreferences(get);

    // Re-fetch wave analysis with new settings
    if (!symbol) return;
    try {
      const waveAnalysis = await fetchWaveWithSettings(symbol, timeframe, newSettings);
      set({ waveAnalysis });
      markWatchlistAnalyzed(symbol, get, set);
    } catch {
      set({ waveAnalysis: null });
    }
  },

  setEditMode: (mode: EditMode) => {
    set({ editMode: mode });
  },

  // ==================== Manual Wave Labels ====================

  addWaveLabel: (label: WaveLabel) => {
    set((state) => ({
      manualWaveLabels: [
        ...state.manualWaveLabels,
        { ...label, id: label.id || generateId() },
      ],
    }));
    debouncedSaveAnnotations(get);
  },

  updateWaveLabel: (id: string, updates: Partial<WaveLabel>) => {
    set((state) => ({
      manualWaveLabels: state.manualWaveLabels.map((label) =>
        label.id === id ? { ...label, ...updates } : label
      ),
    }));
    debouncedSaveAnnotations(get);
  },

  deleteWaveLabel: (id: string) => {
    set((state) => ({
      manualWaveLabels: state.manualWaveLabels.filter((label) => label.id !== id),
    }));
    debouncedSaveAnnotations(get);
  },

  clearManualLabels: () => {
    set({ manualWaveLabels: [] });
    debouncedSaveAnnotations(get);
  },

  // ==================== Manual Fibonacci ====================

  addManualFib: (fib: FibonacciRetracement) => {
    set((state) => ({
      manualFibonacci: [...state.manualFibonacci, fib],
    }));
    debouncedSaveAnnotations(get);
  },

  deleteManualFib: (index: number) => {
    set((state) => ({
      manualFibonacci: state.manualFibonacci.filter((_, i) => i !== index),
    }));
    debouncedSaveAnnotations(get);
  },

  clearManualFibs: () => {
    set({ manualFibonacci: [] });
    debouncedSaveAnnotations(get);
  },

  // ==================== Manual S/R Zones ====================

  addManualSR: (zone: SupportResistanceZone) => {
    set((state) => ({
      manualSRZones: [...state.manualSRZones, zone],
    }));
    debouncedSaveAnnotations(get);
  },

  deleteManualSR: (index: number) => {
    set((state) => ({
      manualSRZones: state.manualSRZones.filter((_, i) => i !== index),
    }));
    debouncedSaveAnnotations(get);
  },

  clearManualSR: () => {
    set({ manualSRZones: [] });
    debouncedSaveAnnotations(get);
  },

  // ==================== Watchlist ====================

  addToWatchlist: async (symbol: string) => {
    try {
      const { symbolInfo } = get();
      const item = await apiAddToWatchlist(
        symbol,
        symbolInfo?.name || undefined,
        symbolInfo?.exchange || undefined,
      );
      set((state) => ({
        watchlist: [...state.watchlist, item],
      }));
    } catch (e) {
      console.warn('Failed to add to watchlist:', e);
    }
  },

  removeFromWatchlist: async (symbol: string) => {
    try {
      await apiRemoveFromWatchlist(symbol);
      set((state) => ({
        watchlist: state.watchlist.filter((w) => w.symbol !== symbol.toUpperCase()),
      }));
    } catch (e) {
      console.warn('Failed to remove from watchlist:', e);
    }
  },

  reorderWatchlist: async (symbols: string[]) => {
    try {
      const updated = await apiReorderWatchlist(symbols);
      set({ watchlist: updated });
    } catch (e) {
      console.warn('Failed to reorder watchlist:', e);
    }
  },

  // ==================== Scenarios ====================

  setActiveScenario: (scenarioId: string) => {
    set({ activeScenario: scenarioId });
  },

  setScenarioViewMode: (mode: ScenarioViewMode) => {
    set({ scenarioViewMode: mode });
  },

  // ==================== Selection & Editing ====================

  selectAnnotation: (annotation: SelectedAnnotation | null) => {
    set({ selectedAnnotation: annotation });
  },

  moveWaveLabel: (id: string, timestamp: number, price: number) => {
    set((state) => ({
      manualWaveLabels: state.manualWaveLabels.map((label) =>
        label.id === id ? { ...label, timestamp, price } : label
      ),
    }));
    debouncedSaveAnnotations(get);
  },

  changeWaveDegree: (id: string, degree: string) => {
    set((state) => ({
      manualWaveLabels: state.manualWaveLabels.map((label) =>
        label.id === id ? { ...label, degree } : label
      ),
    }));
    debouncedSaveAnnotations(get);
  },

  validateWaveLabels: () => {
    const { manualWaveLabels } = get();
    const warnings: WaveValidationWarning[] = [];

    // Sort impulse labels by timestamp to find wave sequences
    const impulseLabels = manualWaveLabels
      .filter((l) => l.wave_type === 'impulse')
      .sort((a, b) => a.timestamp - b.timestamp);

    // Find wave groups (1-5 sequences)
    const waveMap = new Map<string, WaveLabel>();
    impulseLabels.forEach((l) => {
      waveMap.set(l.label, l);
    });

    const w1 = waveMap.get('1') || waveMap.get('(1)') || waveMap.get('i');
    const w2 = waveMap.get('2') || waveMap.get('(2)') || waveMap.get('ii');
    const w3 = waveMap.get('3') || waveMap.get('(3)') || waveMap.get('iii');
    const w4 = waveMap.get('4') || waveMap.get('(4)') || waveMap.get('iv');
    const w5 = waveMap.get('5') || waveMap.get('(5)') || waveMap.get('v');

    // Rule 1: Wave 2 must not retrace more than 100% of Wave 1
    if (w1 && w2) {
      // For bullish: wave 2 low must not go below wave 1 start (wave 0)
      // Simplified: wave 2 should be above wave 1 start
      // We check that wave 2 price hasn't crossed wave 1's origin
      const w0Price = impulseLabels.find((l) =>
        l.timestamp < w1.timestamp
      )?.price;
      if (w0Price !== undefined) {
        const bullish = w1.price > w0Price;
        if (bullish && w2.price < w0Price) {
          warnings.push({
            rule: 'wave2_retrace',
            message: 'Wave 2 retraces more than 100% of Wave 1 (price below Wave 0)',
            severity: 'error',
          });
        } else if (!bullish && w2.price > w0Price) {
          warnings.push({
            rule: 'wave2_retrace',
            message: 'Wave 2 retraces more than 100% of Wave 1 (price above Wave 0)',
            severity: 'error',
          });
        }
      }
    }

    // Rule 2: Wave 3 must not be the shortest impulse wave
    if (w1 && w3 && w5) {
      const w1Length = Math.abs(w1.price - (w2?.price || w1.price));
      const w3Length = Math.abs(w3.price - (w2?.price || w3.price));
      const w5Length = Math.abs(w5.price - (w4?.price || w5.price));
      if (w3Length > 0 && w3Length < w1Length && w3Length < w5Length) {
        warnings.push({
          rule: 'wave3_shortest',
          message: 'Wave 3 is the shortest impulse wave — this violates Elliott Wave rules',
          severity: 'error',
        });
      }
    }

    // Rule 3: Wave 4 must not overlap Wave 1's territory
    if (w1 && w4) {
      // In a bullish impulse, wave 4 low should not go below wave 1 high
      if (w1.price > 0 && w4.price < w1.price) {
        // Check if it's bullish by comparing w3 vs w2
        const isBullish = w3 && w2 && w3.price > w2.price;
        if (isBullish) {
          warnings.push({
            rule: 'wave4_overlap',
            message: 'Wave 4 overlaps with Wave 1 territory — this violates Elliott Wave rules',
            severity: 'error',
          });
        }
      }
    }

    set({ validationWarnings: warnings });
  },

  clearValidationWarnings: () => {
    set({ validationWarnings: [] });
  },
}));
