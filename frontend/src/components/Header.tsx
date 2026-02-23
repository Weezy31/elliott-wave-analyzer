import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useAppStore } from '../stores/appStore';
import { searchSymbols, fetchWaveAnalysis } from '../utils/api';
import { exportChartAsPng, exportChartAsPdf } from '../utils/exportChart';
import type { ExportOptions, MultiTfEntry } from '../utils/exportChart';
import type { Timeframe, SymbolSearchResult } from '../types';

const TIMEFRAMES: { label: string; value: Timeframe }[] = [
  { label: '15m', value: '15m' },
  { label: '1H', value: '1h' },
  { label: '4H', value: '4h' },
  { label: '1D', value: '1d' },
];

interface HeaderProps {
  onToggleSidebar?: () => void;
  isMobile?: boolean;
}

export default function Header({ onToggleSidebar, isMobile }: HeaderProps) {
  const { symbol, symbolInfo, timeframe, isLoading, error, setSymbol, setTimeframe, refreshData, activeScenario, waveAnalysis } =
    useAppStore();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SymbolSearchResult[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [showTfDropdown, setShowTfDropdown] = useState(false);
  const [searchExpanded, setSearchExpanded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const tfDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      setShowDropdown(false);
      return;
    }

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await searchSymbols(query);
        setResults(res);
        setShowDropdown(true);
      } catch {
        setResults([]);
      }
    }, 300);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  // Close export menu when clicking outside
  useEffect(() => {
    if (!showExportMenu) return;
    const handleClick = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setShowExportMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [showExportMenu]);

  // Close timeframe dropdown when clicking outside (mobile)
  useEffect(() => {
    if (!showTfDropdown) return;
    const handleClick = (e: MouseEvent) => {
      if (tfDropdownRef.current && !tfDropdownRef.current.contains(e.target as Node)) {
        setShowTfDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [showTfDropdown]);

  const handleSelect = (sym: string) => {
    setQuery('');
    setResults([]);
    setShowDropdown(false);
    setSearchExpanded(false);
    setSymbol(sym);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && query.trim()) {
      handleSelect(query.trim().toUpperCase());
    }
    if (e.key === 'Escape') {
      setShowDropdown(false);
      setSearchExpanded(false);
      inputRef.current?.blur();
    }
  };

  const getChartContainer = (): HTMLElement | null => {
    return document.getElementById('chart-panels');
  };

  const getScenarioName = useCallback(() => {
    const scenarios = waveAnalysis?.scenarios;
    if (scenarios?.length) {
      const active = scenarios.find((s) => s.scenario_id === activeScenario);
      return active?.name || 'Primary';
    }
    return 'Primary';
  }, [waveAnalysis?.scenarios, activeScenario]);

  const handleExportPng = useCallback(async () => {
    const container = getChartContainer();
    if (!container || !symbol) return;
    setIsExporting(true);
    setShowExportMenu(false);
    try {
      const opts: ExportOptions = {
        watermark: 'Elliott Wave Analyzer',
        scenarioName: getScenarioName(),
      };
      await exportChartAsPng(container, symbol, timeframe, opts);
    } catch (e) {
      console.error('PNG export failed:', e);
    } finally {
      setIsExporting(false);
    }
  }, [symbol, timeframe, getScenarioName]);

  const handleExportPdf = useCallback(async () => {
    const container = getChartContainer();
    if (!container || !symbol) return;
    setIsExporting(true);
    setShowExportMenu(false);
    try {
      const opts: ExportOptions = {
        watermark: 'Elliott Wave Analyzer',
        scenarioName: getScenarioName(),
      };
      await exportChartAsPdf(container, symbol, timeframe, opts);
    } catch (e) {
      console.error('PDF export failed:', e);
    } finally {
      setIsExporting(false);
    }
  }, [symbol, timeframe, getScenarioName]);

  const handleExportMultiTfPdf = useCallback(async () => {
    const container = getChartContainer();
    if (!container || !symbol) return;
    setIsExporting(true);
    setShowExportMenu(false);
    try {
      // Fetch wave analysis for other timeframes in parallel
      const otherTfs: Timeframe[] = (['15m', '1h', '4h', '1d'] as Timeframe[]).filter(
        (tf) => tf !== timeframe,
      );

      const results = await Promise.allSettled(
        otherTfs.map((tf) => fetchWaveAnalysis(symbol, tf)),
      );

      const multiTfData: MultiTfEntry[] = [];

      // Add current timeframe entry
      const currentWa = useAppStore.getState().waveAnalysis;
      if (currentWa?.wave_labels?.length) {
        const labels = currentWa.wave_labels;
        const lastLabel = labels[labels.length - 1];
        const trend = lastLabel.wave_type === 'impulse' ? 'Bullish Impulse' : 'Corrective';
        const waveCount = labels.map((l) => l.label).join(' ');
        const avgConf = labels.reduce((s, l) => s + l.confidence, 0) / labels.length;
        multiTfData.push({
          timeframe,
          trend,
          waveCount: waveCount.length > 30 ? waveCount.slice(0, 30) + '...' : waveCount,
          confidence: avgConf,
        });
      }

      // Add other timeframe entries
      results.forEach((res, idx) => {
        if (res.status === 'fulfilled' && res.value?.wave_labels?.length) {
          const labels = res.value.wave_labels;
          const lastLabel = labels[labels.length - 1];
          const trend = lastLabel.wave_type === 'impulse' ? 'Bullish Impulse' : 'Corrective';
          const waveCount = labels.map((l) => l.label).join(' ');
          const avgConf = labels.reduce((s, l) => s + l.confidence, 0) / labels.length;
          multiTfData.push({
            timeframe: otherTfs[idx],
            trend,
            waveCount: waveCount.length > 30 ? waveCount.slice(0, 30) + '...' : waveCount,
            confidence: avgConf,
          });
        } else {
          multiTfData.push({
            timeframe: otherTfs[idx],
            trend: 'N/A',
            waveCount: 'No data',
            confidence: 0,
          });
        }
      });

      // Sort by timeframe order
      const tfOrder: Record<string, number> = { '15m': 0, '1h': 1, '4h': 2, '1d': 3 };
      multiTfData.sort((a, b) => (tfOrder[a.timeframe] ?? 99) - (tfOrder[b.timeframe] ?? 99));

      const opts: ExportOptions = {
        watermark: 'Elliott Wave Analyzer',
        scenarioName: getScenarioName(),
        includeMultiTfSummary: true,
        multiTfData,
      };
      await exportChartAsPdf(container, symbol, timeframe, opts);
    } catch (e) {
      console.error('Multi-TF PDF export failed:', e);
    } finally {
      setIsExporting(false);
    }
  }, [symbol, timeframe, getScenarioName]);

  const handleTfSelect = (tf: Timeframe) => {
    setTimeframe(tf);
    setShowTfDropdown(false);
  };

  // --- Mobile Layout ---
  if (isMobile) {
    return (
      <header className="flex items-center gap-2 px-2 py-1.5 bg-chart-panel border-b border-chart-border h-11 shrink-0">
        {/* Search icon / expanded search */}
        {searchExpanded ? (
          <div className="relative flex-1">
            <input
              ref={inputRef}
              id="symbol-search"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              onBlur={() => {
                setTimeout(() => {
                  setShowDropdown(false);
                  if (!query.trim()) setSearchExpanded(false);
                }, 200);
              }}
              autoFocus
              placeholder="Symbol..."
              className="w-full px-2 py-1 bg-chart-bg border border-chart-border rounded text-chart-text-bright text-sm focus:outline-none focus:border-wave-impulse"
            />
            {showDropdown && results.length > 0 && (
              <div className="absolute top-full left-0 mt-1 w-full bg-chart-panel border border-chart-border rounded shadow-lg z-50 max-h-48 overflow-y-auto">
                {results.map((r) => (
                  <button
                    key={r.symbol}
                    onMouseDown={() => handleSelect(r.symbol)}
                    className="w-full text-left px-3 py-2 hover:bg-chart-bg text-sm"
                  >
                    <span className="text-chart-text-bright font-medium">{r.symbol}</span>
                    <span className="text-chart-text ml-2 text-xs">{r.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <button
            onClick={() => setSearchExpanded(true)}
            className="px-2 py-1 text-xs bg-chart-bg border border-chart-border rounded text-chart-text hover:text-chart-text-bright"
          >
            🔍
          </button>
        )}

        {/* Symbol */}
        {!searchExpanded && symbol && (
          <span className="text-chart-text-bright font-bold text-sm truncate max-w-[80px]">{symbol}</span>
        )}

        {/* Timeframe dropdown */}
        {!searchExpanded && (
          <div className="relative" ref={tfDropdownRef}>
            <button
              onClick={() => setShowTfDropdown(!showTfDropdown)}
              className="px-2 py-1 text-xs bg-wave-impulse text-white rounded font-medium"
            >
              {timeframe.toUpperCase()}
            </button>
            {showTfDropdown && (
              <div className="absolute top-full left-0 mt-1 bg-chart-panel border border-chart-border rounded shadow-lg z-50 min-w-[60px]">
                {TIMEFRAMES.map((tf) => (
                  <button
                    key={tf.value}
                    onMouseDown={() => handleTfSelect(tf.value)}
                    className={`w-full text-left px-3 py-1.5 text-xs ${
                      timeframe === tf.value ? 'text-wave-impulse font-bold' : 'text-chart-text hover:text-chart-text-bright'
                    }`}
                  >
                    {tf.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Spacer */}
        <div className="flex-1" />

        {/* Loading */}
        {isLoading && (
          <div className="w-3 h-3 border-2 border-wave-impulse border-t-transparent rounded-full animate-spin" />
        )}

        {/* Error indicator */}
        {error && !isLoading && (
          <span className="text-bearish text-[10px]">⚠</span>
        )}

        {/* Sidebar toggle */}
        {symbol && (
          <button
            onClick={onToggleSidebar}
            className="px-2 py-1 text-xs bg-chart-bg border border-chart-border rounded text-chart-text hover:text-chart-text-bright"
          >
            ☰
          </button>
        )}
      </header>
    );
  }

  // --- Desktop Layout ---
  return (
    <header className="flex items-center gap-4 px-4 py-2 bg-chart-panel border-b border-chart-border h-12 shrink-0">
      {/* Symbol Search */}
      <div className="relative">
        <input
          ref={inputRef}
          id="symbol-search"
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => results.length > 0 && setShowDropdown(true)}
          onBlur={() => setTimeout(() => setShowDropdown(false), 200)}
          placeholder="Search symbol..."
          className="w-48 px-3 py-1 bg-chart-bg border border-chart-border rounded text-chart-text-bright text-sm focus:outline-none focus:border-wave-impulse"
        />
        {showDropdown && results.length > 0 && (
          <div className="absolute top-full left-0 mt-1 w-72 bg-chart-panel border border-chart-border rounded shadow-lg z-50 max-h-60 overflow-y-auto">
            {results.map((r) => (
              <button
                key={r.symbol}
                onMouseDown={() => handleSelect(r.symbol)}
                className="w-full text-left px-3 py-2 hover:bg-chart-bg text-sm"
              >
                <span className="text-chart-text-bright font-medium">{r.symbol}</span>
                <span className="text-chart-text ml-2 text-xs">{r.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Current Symbol */}
      {symbol && (
        <div className="flex items-center gap-2">
          <span className="text-chart-text-bright font-bold text-lg">{symbol}</span>
          {symbolInfo && (
            <span className="text-chart-text text-xs">{symbolInfo.name}</span>
          )}
        </div>
      )}

      {/* Timeframe Selector */}
      <div className="flex gap-1 ml-4">
        {TIMEFRAMES.map((tf) => (
          <button
            key={tf.value}
            onClick={() => setTimeframe(tf.value)}
            className={`px-3 py-1 text-xs rounded font-medium transition-colors ${
              timeframe === tf.value
                ? 'bg-wave-impulse text-white'
                : 'bg-chart-bg text-chart-text hover:text-chart-text-bright'
            }`}
          >
            {tf.label}
          </button>
        ))}
      </div>

      {/* Refresh */}
      <button
        onClick={refreshData}
        disabled={isLoading || !symbol}
        className="px-3 py-1 text-xs bg-chart-bg border border-chart-border rounded text-chart-text hover:text-chart-text-bright disabled:opacity-50"
      >
        {isLoading ? 'Loading...' : 'Refresh'}
      </button>

      {/* Export */}
      {symbol && (
        <div className="relative" ref={exportMenuRef}>
          <button
            onClick={() => setShowExportMenu(!showExportMenu)}
            disabled={isExporting}
            className="px-3 py-1 text-xs bg-chart-bg border border-chart-border rounded text-chart-text hover:text-chart-text-bright disabled:opacity-50"
          >
            {isExporting ? 'Exporting...' : 'Export'}
          </button>
          {showExportMenu && (
            <div className="absolute right-0 top-full mt-1 bg-chart-panel border border-chart-border rounded shadow-lg z-50 min-w-[120px]">
              <button
                onClick={handleExportPng}
                className="w-full text-left px-3 py-2 text-xs text-chart-text hover:bg-chart-bg hover:text-chart-text-bright"
              >
                Export PNG
              </button>
              <button
                onClick={handleExportPdf}
                className="w-full text-left px-3 py-2 text-xs text-chart-text hover:bg-chart-bg hover:text-chart-text-bright border-t border-chart-border"
              >
                Export PDF
              </button>
              <button
                onClick={handleExportMultiTfPdf}
                className="w-full text-left px-3 py-2 text-xs text-chart-text hover:bg-chart-bg hover:text-chart-text-bright border-t border-chart-border"
              >
                PDF (Multi-TF)
              </button>
            </div>
          )}
        </div>
      )}

      {/* Spacer */}
      <div className="flex-1" />

      {/* Error */}
      {error && (
        <span className="text-bearish text-xs truncate max-w-xs">{error}</span>
      )}

      {/* Loading Indicator */}
      {isLoading && (
        <div className="w-4 h-4 border-2 border-wave-impulse border-t-transparent rounded-full animate-spin" />
      )}
    </header>
  );
}
