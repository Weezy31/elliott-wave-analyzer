// ==================== Market Data ====================

export interface OHLCVBar {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface MarketDataResponse {
  symbol: string;
  interval: string;
  bars: OHLCVBar[];
}

// ==================== Indicators ====================

export interface IndicatorPoint {
  timestamp: number;
  value: number;
}

export interface MACDPoint {
  timestamp: number;
  macd: number;
  signal: number;
  histogram: number;
}

export interface MovingAverageData {
  ema8: IndicatorPoint[];
  ema20: IndicatorPoint[];
  ema55: IndicatorPoint[];
  sma200: IndicatorPoint[];
}

export interface IndicatorsResponse {
  symbol: string;
  interval: string;
  rsi: IndicatorPoint[];
  macd: MACDPoint[];
  obv: IndicatorPoint[];
  moving_averages: MovingAverageData;
  composite_index?: IndicatorPoint[];
  mfi?: IndicatorPoint[];
}

// ==================== Pivots ====================

export interface PivotPoint {
  timestamp: number;
  price: number;
  type: 'high' | 'low';
  strength?: number;
}

export interface PivotsResponse {
  symbol: string;
  interval: string;
  pivots: PivotPoint[];
}

// ==================== Phase 2: Fibonacci ====================

export interface FibLevel {
  level: number;
  price: number;
  label: string;
}

export interface FibonacciRetracement {
  start_timestamp: number;
  end_timestamp: number;
  start_price: number;
  end_price: number;
  direction: 'up' | 'down';
  levels: FibLevel[];
}

export interface FibonacciExtension {
  level: number;
  price: number;
  label: string;
  from_timestamp: number;
}

export interface FibonacciData {
  retracements: FibonacciRetracement[];
  extensions: FibonacciExtension[];
}

// ==================== Phase 2: S/R Zones ====================

export interface SupportResistanceZone {
  price_low: number;
  price_high: number;
  price_mid: number;
  strength: number;
  zone_type: 'support' | 'resistance' | 'both';
  pivot_count: number;
  source?: 'pivot' | 'volume' | 'gap' | 'ma_confluence' | 'fib_confluence';
}

// ==================== Phase 2: Wave Labels ====================

export interface WaveLabel {
  timestamp: number;
  price: number;
  label: string;
  wave_type: 'impulse' | 'corrective';
  confidence: number;
  id?: string;
  degree?: string;
  corrective_type?: 'zigzag' | 'flat' | 'triangle';
}

// ==================== Phase 3: Divergences ====================

export interface Divergence {
  type: 'negative' | 'positive' | 'hidden_bearish' | 'hidden_bullish';
  indicator: 'rsi' | 'macd';
  start_timestamp: number;
  end_timestamp: number;
  start_price: number;
  end_price: number;
  indicator_start: number;
  indicator_end: number;
  strength: number;
}

// ==================== Phase 3: Trend Channels ====================

export interface TrendChannel {
  start_timestamp: number;
  start_price: number;
  end_timestamp: number;
  end_price: number;
  type: 'base' | 'acceleration';
  parallel_start_price: number;
  parallel_end_price: number;
}

// ==================== Phase 3: Analysis Settings ====================

export interface AnalysisSettings {
  lookback: number;
  atrMultiplier: number;
  zoneThresholdPct: number;
}

// ==================== Wave Scenarios ====================

export interface WaveScenario {
  scenario_id: string; // "primary", "alt1", "alt2"
  name: string;
  wave_labels: WaveLabel[];
  confidence: number;
  invalidation_price?: number | null;
}

export type ScenarioViewMode = 'single' | 'overlay';

// ==================== Wave Analysis Response ====================

export interface WaveAnalysisResponse {
  symbol: string;
  interval: string;
  pivots: PivotPoint[];
  fibonacci?: FibonacciData;
  support_resistance?: SupportResistanceZone[];
  wave_labels?: WaveLabel[];
  divergences?: Divergence[];
  trend_channels?: TrendChannel[];
  scenarios?: WaveScenario[];
}

// ==================== Symbol ====================

export interface SymbolSearchResult {
  symbol: string;
  name: string;
  exchange: string;
  type: string;
}

export interface SymbolInfo {
  symbol: string;
  name: string;
  exchange: string;
  currency: string;
  type: string;
  sector?: string;
  industry?: string;
}

// ==================== Watchlist ====================

export interface WatchlistItem {
  id: number;
  symbol: string;
  name: string | null;
  exchange: string | null;
  display_order: number;
  last_analysis_at: string | null;
}

// ==================== App State ====================

export type Timeframe = '15m' | '1h' | '4h' | '1d';

export type EditMode = 'none' | 'select' | 'addWave' | 'addFib' | 'addSR';

// ==================== Selection & Editing ====================

export interface SelectedAnnotation {
  type: 'waveLabel' | 'fibonacci' | 'srZone';
  id: string;       // WaveLabel id, or generated id for fib/SR
  index?: number;    // Array index for fibonacci/SR (for deletion)
}

export interface WaveValidationWarning {
  rule: string;
  message: string;
  severity: 'warning' | 'error';
}

export interface OverlayToggles {
  ema8: boolean;
  ema20: boolean;
  ema55: boolean;
  sma200: boolean;
  volume: boolean;
  rsi: boolean;
  macd: boolean;
  compositeIndex: boolean;
  pivots: boolean;
  fibonacci: boolean;
  supportResistance: boolean;
  waveLabels: boolean;
  divergences: boolean;
  trendChannels: boolean;
  logScale: boolean;
  obv: boolean;
  mfi: boolean;
}

export interface AppState {
  symbol: string | null;
  symbolInfo: SymbolInfo | null;
  timeframe: Timeframe;
  marketData: MarketDataResponse | null;
  indicators: IndicatorsResponse | null;
  pivots: PivotPoint[];
  waveAnalysis: WaveAnalysisResponse | null;
  isLoading: boolean;
  error: string | null;
  overlays: OverlayToggles;
  analysisSettings: AnalysisSettings;
  editMode: EditMode;
  manualWaveLabels: WaveLabel[];
  manualFibonacci: FibonacciRetracement[];
  manualSRZones: SupportResistanceZone[];
  watchlist: WatchlistItem[];
  isInitialized: boolean;
  activeScenario: string; // "primary", "alt1", "alt2"
  scenarioViewMode: ScenarioViewMode;
  selectedAnnotation: SelectedAnnotation | null;
  validationWarnings: WaveValidationWarning[];

  initApp: () => Promise<void>;
  setSymbol: (symbol: string) => Promise<void>;
  setTimeframe: (tf: Timeframe) => Promise<void>;
  toggleOverlay: (overlay: keyof OverlayToggles) => void;
  refreshData: () => Promise<void>;
  updateAnalysisSettings: (settings: Partial<AnalysisSettings>) => void;
  setEditMode: (mode: EditMode) => void;
  addWaveLabel: (label: WaveLabel) => void;
  updateWaveLabel: (id: string, updates: Partial<WaveLabel>) => void;
  deleteWaveLabel: (id: string) => void;
  clearManualLabels: () => void;
  addManualFib: (fib: FibonacciRetracement) => void;
  deleteManualFib: (index: number) => void;
  clearManualFibs: () => void;
  addManualSR: (zone: SupportResistanceZone) => void;
  deleteManualSR: (index: number) => void;
  clearManualSR: () => void;
  addToWatchlist: (symbol: string) => Promise<void>;
  removeFromWatchlist: (symbol: string) => Promise<void>;
  reorderWatchlist: (symbols: string[]) => Promise<void>;
  setActiveScenario: (scenarioId: string) => void;
  setScenarioViewMode: (mode: ScenarioViewMode) => void;
  selectAnnotation: (annotation: SelectedAnnotation | null) => void;
  moveWaveLabel: (id: string, timestamp: number, price: number) => void;
  changeWaveDegree: (id: string, degree: string) => void;
  validateWaveLabels: () => void;
  clearValidationWarnings: () => void;
}
