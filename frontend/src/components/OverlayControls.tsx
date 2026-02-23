import { useCallback } from 'react';
import { useAppStore } from '../stores/appStore';
import { useIsMobile, useIsTablet } from '../hooks/useMediaQuery';
import type { OverlayToggles, EditMode, ScenarioViewMode } from '../types';
import Watchlist from './Watchlist';

interface ToggleItem {
  key: keyof OverlayToggles;
  label: string;
  color: string;
}

const INDICATOR_TOGGLES: ToggleItem[] = [
  { key: 'ema8', label: 'EMA 8', color: '#FF6D00' },
  { key: 'ema20', label: 'EMA 20', color: '#2196F3' },
  { key: 'ema55', label: 'EMA 55', color: '#9C27B0' },
  { key: 'sma200', label: 'SMA 200', color: '#FFFFFF' },
  { key: 'volume', label: 'Volume', color: '#607D8B' },
  { key: 'obv', label: 'OBV', color: '#7E57C2' },
  { key: 'rsi', label: 'RSI', color: '#E040FB' },
  { key: 'mfi', label: 'MFI', color: '#26C6DA' },
  { key: 'macd', label: 'MACD', color: '#2196F3' },
  { key: 'compositeIndex', label: 'Composite', color: '#00E676' },
];

const ANALYSIS_TOGGLES: ToggleItem[] = [
  { key: 'pivots', label: 'Pivots', color: '#FF9800' },
  { key: 'fibonacci', label: 'Fibonacci', color: '#FFD700' },
  { key: 'supportResistance', label: 'S/R Zones', color: '#4CAF50' },
  { key: 'waveLabels', label: 'Wave Labels', color: '#00BCD4' },
  { key: 'divergences', label: 'Divergences', color: '#FF5722' },
  { key: 'trendChannels', label: 'Channels', color: '#8BC34A' },
];

function Toggle({ item, active, onToggle }: {
  item: ToggleItem;
  active: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      onClick={onToggle}
      className={`flex items-center gap-2 w-full px-2 py-1 rounded text-xs transition-colors ${
        active ? 'bg-chart-bg text-chart-text-bright' : 'text-chart-text opacity-50 hover:opacity-75'
      }`}
    >
      <span
        className="w-2 h-2 rounded-full shrink-0"
        style={{ backgroundColor: active ? item.color : '#555' }}
      />
      <span>{item.label}</span>
    </button>
  );
}

function RangeSlider({ label, value, min, max, step, onChange }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="px-2 py-1">
      <div className="flex justify-between text-[10px] text-chart-text mb-0.5">
        <span>{label}</span>
        <span className="text-chart-text-bright">{value}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full h-1 appearance-none bg-chart-border rounded cursor-pointer accent-wave-impulse"
      />
    </div>
  );
}

function EditModeButton({ label, mode, active, onClick }: {
  label: string;
  mode: EditMode;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full px-2 py-1 rounded text-[10px] transition-colors border ${
        active
          ? 'bg-wave-impulse/20 border-wave-impulse text-wave-impulse'
          : 'border-chart-border text-chart-text hover:border-chart-text hover:text-chart-text-bright'
      }`}
    >
      {label}
    </button>
  );
}

export default function OverlayControls() {
  const {
    overlays, toggleOverlay,
    waveAnalysis, analysisSettings, updateAnalysisSettings,
    editMode, setEditMode,
    manualWaveLabels, clearManualLabels,
    manualFibonacci, clearManualFibs,
    manualSRZones, clearManualSR,
    activeScenario, setActiveScenario,
    scenarioViewMode, setScenarioViewMode,
    validationWarnings, clearValidationWarnings,
    selectedAnnotation,
  } = useAppStore();

  const isMobile = useIsMobile();
  const isTablet = useIsTablet();

  const handleEditMode = useCallback((mode: EditMode) => {
    setEditMode(editMode === mode ? 'none' : mode);
  }, [editMode, setEditMode]);

  // Width: 56 (224px) on mobile drawer, 36 (144px) on tablet, 40 (160px) on desktop
  const widthClass = isMobile ? 'w-56' : isTablet ? 'w-36' : 'w-40';

  return (
    <div className={`${widthClass} bg-chart-panel border-l border-chart-border p-2 flex flex-col gap-3 overflow-y-auto shrink-0 h-full`}>
      {/* Watchlist */}
      <Watchlist />

      {/* Indicators */}
      <div>
        <h3 className="text-[10px] uppercase tracking-wider text-chart-text mb-1 font-medium">
          Indicators
        </h3>
        {INDICATOR_TOGGLES.map((item) => (
          <Toggle
            key={item.key}
            item={item}
            active={overlays[item.key]}
            onToggle={() => toggleOverlay(item.key)}
          />
        ))}
      </div>

      {/* Analysis */}
      <div>
        <h3 className="text-[10px] uppercase tracking-wider text-chart-text mb-1 font-medium">
          Analysis
        </h3>
        {ANALYSIS_TOGGLES.map((item) => (
          <Toggle
            key={item.key}
            item={item}
            active={overlays[item.key]}
            onToggle={() => toggleOverlay(item.key)}
          />
        ))}
      </div>

      {/* Analysis Settings */}
      <div>
        <h3 className="text-[10px] uppercase tracking-wider text-chart-text mb-1 font-medium">
          Settings
        </h3>
        <RangeSlider
          label="Pivot Lookback"
          value={analysisSettings.lookback}
          min={3}
          max={20}
          step={1}
          onChange={(v) => updateAnalysisSettings({ lookback: v })}
        />
        <RangeSlider
          label="ATR Multiplier"
          value={analysisSettings.atrMultiplier}
          min={0.5}
          max={5.0}
          step={0.1}
          onChange={(v) => updateAnalysisSettings({ atrMultiplier: parseFloat(v.toFixed(1)) })}
        />
        <RangeSlider
          label="S/R Threshold %"
          value={analysisSettings.zoneThresholdPct}
          min={0.5}
          max={5.0}
          step={0.1}
          onChange={(v) => updateAnalysisSettings({ zoneThresholdPct: parseFloat(v.toFixed(1)) })}
        />
        <Toggle
          item={{ key: 'logScale', label: 'Log Scale', color: '#78909C' }}
          active={overlays.logScale}
          onToggle={() => toggleOverlay('logScale')}
        />
      </div>

      {/* Edit Tools */}
      <div>
        <h3 className="text-[10px] uppercase tracking-wider text-chart-text mb-1 font-medium">
          Drawing Tools
        </h3>
        <div className="space-y-1">
          <EditModeButton
            label="⇱ Select"
            mode="select"
            active={editMode === 'select'}
            onClick={() => handleEditMode('select')}
          />
          <EditModeButton
            label="+ Wave Label"
            mode="addWave"
            active={editMode === 'addWave'}
            onClick={() => handleEditMode('addWave')}
          />
          <EditModeButton
            label="+ Fibonacci"
            mode="addFib"
            active={editMode === 'addFib'}
            onClick={() => handleEditMode('addFib')}
          />
          <EditModeButton
            label="+ S/R Zone"
            mode="addSR"
            active={editMode === 'addSR'}
            onClick={() => handleEditMode('addSR')}
          />
        </div>
        {(manualWaveLabels.length > 0 || manualFibonacci.length > 0 || manualSRZones.length > 0) && (
          <div className="mt-1.5 space-y-0.5">
            {manualWaveLabels.length > 0 && (
              <button
                onClick={clearManualLabels}
                className="text-[9px] text-bearish hover:text-red-400 w-full text-left px-2"
              >
                Clear {manualWaveLabels.length} label{manualWaveLabels.length > 1 ? 's' : ''}
              </button>
            )}
            {manualFibonacci.length > 0 && (
              <button
                onClick={clearManualFibs}
                className="text-[9px] text-bearish hover:text-red-400 w-full text-left px-2"
              >
                Clear {manualFibonacci.length} fib{manualFibonacci.length > 1 ? 's' : ''}
              </button>
            )}
            {manualSRZones.length > 0 && (
              <button
                onClick={clearManualSR}
                className="text-[9px] text-bearish hover:text-red-400 w-full text-left px-2"
              >
                Clear {manualSRZones.length} zone{manualSRZones.length > 1 ? 's' : ''}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Selection Info */}
      {selectedAnnotation && editMode === 'select' && (
        <div className="bg-wave-impulse/10 border border-wave-impulse/30 rounded px-2 py-1.5">
          <div className="text-[10px] text-wave-impulse font-medium mb-0.5">Selected</div>
          <div className="text-[10px] text-chart-text">
            {selectedAnnotation.type === 'waveLabel' && (
              <span>Wave Label (drag to move, right-click for options)</span>
            )}
          </div>
        </div>
      )}

      {/* Validation Warnings */}
      {validationWarnings.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-[10px] uppercase tracking-wider text-yellow-500 font-medium">
              ⚠ Validation
            </h3>
            <button
              onClick={clearValidationWarnings}
              className="text-[9px] text-chart-text hover:text-chart-text-bright"
            >
              Clear
            </button>
          </div>
          <div className="space-y-0.5">
            {validationWarnings.map((w, i) => (
              <div
                key={i}
                className={`text-[9px] px-2 py-1 rounded ${
                  w.severity === 'error'
                    ? 'bg-red-900/30 text-red-400 border border-red-800/40'
                    : 'bg-yellow-900/30 text-yellow-400 border border-yellow-800/40'
                }`}
              >
                {w.message}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Scenarios */}
      {waveAnalysis?.scenarios && waveAnalysis.scenarios.length > 0 && (
        <div>
          <h3 className="text-[10px] uppercase tracking-wider text-chart-text mb-1 font-medium">
            Scenarios
          </h3>
          <div className="flex gap-1 mb-1.5 flex-wrap">
            {waveAnalysis.scenarios.map((s) => (
              <button
                key={s.scenario_id}
                onClick={() => setActiveScenario(s.scenario_id)}
                className={`px-2 py-0.5 text-[10px] rounded border transition-colors ${
                  activeScenario === s.scenario_id
                    ? 'bg-wave-impulse/20 border-wave-impulse text-wave-impulse font-medium'
                    : 'border-chart-border text-chart-text hover:text-chart-text-bright'
                }`}
              >
                {s.scenario_id === 'primary' ? 'Primary' : s.scenario_id === 'alt1' ? 'Alt 1' : 'Alt 2'}
              </button>
            ))}
          </div>
          {/* View mode toggle */}
          <div className="flex gap-1 mb-1">
            {(['single', 'overlay'] as ScenarioViewMode[]).map((mode) => (
              <button
                key={mode}
                onClick={() => setScenarioViewMode(mode)}
                className={`flex-1 px-1 py-0.5 text-[9px] rounded border transition-colors ${
                  scenarioViewMode === mode
                    ? 'bg-chart-bg border-chart-text text-chart-text-bright'
                    : 'border-chart-border text-chart-text hover:text-chart-text-bright'
                }`}
              >
                {mode === 'single' ? 'Single' : 'Overlay'}
              </button>
            ))}
          </div>
          {/* Active scenario info */}
          {waveAnalysis.scenarios.map((s) =>
            activeScenario === s.scenario_id ? (
              <div key={s.scenario_id} className="text-[10px] text-chart-text space-y-0.5 px-1">
                <div>Confidence: <span className="text-chart-text-bright">{(s.confidence * 100).toFixed(0)}%</span></div>
                {s.invalidation_price != null && (
                  <div>Invalidation: <span className="text-bearish">${s.invalidation_price.toFixed(2)}</span></div>
                )}
                <div>Labels: {s.wave_labels?.length ?? 0}</div>
              </div>
            ) : null
          )}
        </div>
      )}

      {/* Summary */}
      {waveAnalysis && (
        <div className="border-t border-chart-border pt-2">
          <h3 className="text-[10px] uppercase tracking-wider text-chart-text mb-1 font-medium">
            Summary
          </h3>
          <div className="text-[10px] text-chart-text space-y-0.5">
            <div>Pivots: {waveAnalysis.pivots?.length ?? 0}</div>
            <div>Fib Levels: {waveAnalysis.fibonacci?.retracements?.length ?? 0}</div>
            <div>S/R Zones: {waveAnalysis.support_resistance?.length ?? 0}</div>
            <div>Wave Labels: {waveAnalysis.wave_labels?.length ?? 0}</div>
            {waveAnalysis.divergences && (
              <div>Divergences: {waveAnalysis.divergences.length}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
