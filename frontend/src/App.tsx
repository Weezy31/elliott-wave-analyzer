import { useEffect, useState, useCallback, useRef } from 'react';
import { ChartSyncProvider } from './contexts/ChartSyncContext';
import { useAppStore } from './stores/appStore';
import { useIsMobile } from './hooks/useMediaQuery';
import Header from './components/Header';
import ChartContainer from './components/ChartContainer';
import VolumeChart from './components/VolumeChart';
import RSIChart from './components/RSIChart';
import MFIChart from './components/MFIChart';
import MACDChart from './components/MACDChart';
import CompositeChart from './components/CompositeChart';
import OverlayControls from './components/OverlayControls';
import ResizeHandle from './components/ResizeHandle';
import type { Timeframe } from './types';

const TF_KEYS: Record<string, Timeframe> = {
  '1': '15m',
  '2': '1h',
  '3': '4h',
  '4': '1d',
};

// Default panel heights in pixels
const DEFAULT_VOLUME_HEIGHT = 80;
const DEFAULT_RSI_HEIGHT = 120;
const DEFAULT_MFI_HEIGHT = 120;
const DEFAULT_MACD_HEIGHT = 120;
const DEFAULT_COMPOSITE_HEIGHT = 120;
const MIN_PANEL_HEIGHT = 40;
const MIN_CHART_HEIGHT = 150;
const MOBILE_CHART_HEIGHT = 300;

export default function App() {
  const { symbol, overlays, isInitialized, initApp, setTimeframe, refreshData } = useAppStore();
  const isMobile = useIsMobile();

  // Initialize app: load saved preferences, watchlist, and last symbol
  useEffect(() => {
    if (!isInitialized) {
      initApp();
    }
  }, [isInitialized, initApp]);
  const containerRef = useRef<HTMLDivElement>(null);

  const [volumeHeight, setVolumeHeight] = useState(DEFAULT_VOLUME_HEIGHT);
  const [rsiHeight, setRsiHeight] = useState(DEFAULT_RSI_HEIGHT);
  const [mfiHeight, setMfiHeight] = useState(DEFAULT_MFI_HEIGHT);
  const [macdHeight, setMacdHeight] = useState(DEFAULT_MACD_HEIGHT);
  const [compositeHeight, setCompositeHeight] = useState(DEFAULT_COMPOSITE_HEIGHT);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return;

      if (TF_KEYS[e.key]) {
        e.preventDefault();
        setTimeframe(TF_KEYS[e.key]);
        return;
      }

      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        refreshData();
        return;
      }

      if (e.key === '/') {
        e.preventDefault();
        document.getElementById('symbol-search')?.focus();
        return;
      }

      if (e.key === 'Escape' && sidebarOpen) {
        setSidebarOpen(false);
        return;
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [setTimeframe, refreshData, sidebarOpen]);

  // Resize handlers: each handle resizes the panel above vs below
  const handleVolumeResize = useCallback(
    (delta: number) => {
      setVolumeHeight((prev) => Math.max(MIN_PANEL_HEIGHT, prev - delta));
    },
    []
  );

  const handleRsiResize = useCallback(
    (delta: number) => {
      setRsiHeight((prev) => Math.max(MIN_PANEL_HEIGHT, prev - delta));
    },
    []
  );

  const handleMfiResize = useCallback(
    (delta: number) => {
      setMfiHeight((prev) => Math.max(MIN_PANEL_HEIGHT, prev - delta));
    },
    []
  );

  const handleMacdResize = useCallback(
    (delta: number) => {
      setMacdHeight((prev) => Math.max(MIN_PANEL_HEIGHT, prev - delta));
    },
    []
  );

  const handleCompositeResize = useCallback(
    (delta: number) => {
      setCompositeHeight((prev) => Math.max(MIN_PANEL_HEIGHT, prev - delta));
    },
    []
  );

  const showVolume = overlays.volume;
  const showRSI = overlays.rsi;
  const showMFI = overlays.mfi;
  const showMACD = overlays.macd;
  const showComposite = overlays.compositeIndex;

  // Calculate fixed heights for bottom panels
  const bottomPanelsHeight =
    (showVolume ? volumeHeight + 4 : 0) + // 4px for handle
    (showRSI ? rsiHeight + 4 : 0) +
    (showMFI ? mfiHeight + 4 : 0) +
    (showMACD ? macdHeight + 4 : 0) +
    (showComposite ? compositeHeight + 4 : 0);

  return (
    <ChartSyncProvider>
      <div className={`flex flex-col bg-chart-bg ${isMobile ? 'min-h-screen' : 'h-screen'}`}>
        <Header onToggleSidebar={() => setSidebarOpen(!sidebarOpen)} isMobile={isMobile} />

        {!symbol ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center px-4">
              <h1 className="text-2xl text-chart-text-bright mb-2">Elliott Wave Analyzer</h1>
              <p className="text-chart-text text-sm mb-4">
                Enter a symbol to start analysis
              </p>
              <div className="text-chart-text text-xs space-y-1">
                <p>Press <kbd className="px-1 bg-chart-panel border border-chart-border rounded">/</kbd> to search</p>
                <p>Keys <kbd className="px-1 bg-chart-panel border border-chart-border rounded">1-4</kbd> switch timeframes</p>
                <p>Press <kbd className="px-1 bg-chart-panel border border-chart-border rounded">R</kbd> to refresh</p>
              </div>
            </div>
          </div>
        ) : (
          <div className={`flex-1 ${isMobile ? 'flex flex-col' : 'flex min-h-0'}`} ref={containerRef}>
            {/* Chart Panels */}
            <div id="chart-panels" className={`flex flex-col ${isMobile ? 'w-full' : 'flex-1 min-w-0 min-h-0'}`}>
              {/* Main Price Chart */}
              <div
                className={isMobile ? 'shrink-0' : 'flex-1 min-h-0'}
                style={{ minHeight: isMobile ? MOBILE_CHART_HEIGHT : MIN_CHART_HEIGHT, height: isMobile ? MOBILE_CHART_HEIGHT : undefined }}
              >
                <ChartContainer />
              </div>

              {/* Volume */}
              {showVolume && (
                <>
                  {!isMobile && <ResizeHandle onResize={handleVolumeResize} />}
                  <div style={{ height: isMobile ? 60 : volumeHeight, minHeight: MIN_PANEL_HEIGHT }} className="shrink-0">
                    <VolumeChart />
                  </div>
                </>
              )}

              {/* RSI */}
              {showRSI && (
                <>
                  {!isMobile && <ResizeHandle onResize={handleRsiResize} />}
                  <div style={{ height: isMobile ? 80 : rsiHeight, minHeight: MIN_PANEL_HEIGHT }} className="shrink-0">
                    <RSIChart />
                  </div>
                </>
              )}

              {/* MFI */}
              {showMFI && (
                <>
                  {!isMobile && <ResizeHandle onResize={handleMfiResize} />}
                  <div style={{ height: isMobile ? 80 : mfiHeight, minHeight: MIN_PANEL_HEIGHT }} className="shrink-0">
                    <MFIChart />
                  </div>
                </>
              )}

              {/* MACD */}
              {showMACD && (
                <>
                  {!isMobile && <ResizeHandle onResize={handleMacdResize} />}
                  <div style={{ height: isMobile ? 80 : macdHeight, minHeight: MIN_PANEL_HEIGHT }} className="shrink-0">
                    <MACDChart />
                  </div>
                </>
              )}

              {/* Composite Index */}
              {showComposite && (
                <>
                  {!isMobile && <ResizeHandle onResize={handleCompositeResize} />}
                  <div style={{ height: isMobile ? 80 : compositeHeight, minHeight: MIN_PANEL_HEIGHT }} className="shrink-0">
                    <CompositeChart />
                  </div>
                </>
              )}
            </div>

            {/* Sidebar — drawer on mobile, fixed on desktop */}
            {isMobile ? (
              <>
                {/* Overlay backdrop */}
                {sidebarOpen && (
                  <div
                    className="fixed inset-0 bg-black/50 z-40"
                    onClick={() => setSidebarOpen(false)}
                  />
                )}
                {/* Slide-out drawer */}
                <div
                  className={`fixed top-0 right-0 h-full z-50 transform transition-transform duration-200 ease-in-out ${
                    sidebarOpen ? 'translate-x-0' : 'translate-x-full'
                  }`}
                >
                  <div className="relative h-full">
                    <button
                      onClick={() => setSidebarOpen(false)}
                      className="absolute top-2 right-2 z-10 w-6 h-6 flex items-center justify-center rounded bg-chart-bg text-chart-text hover:text-chart-text-bright text-xs"
                    >
                      ✕
                    </button>
                    <OverlayControls />
                  </div>
                </div>
              </>
            ) : (
              <OverlayControls />
            )}
          </div>
        )}
      </div>
    </ChartSyncProvider>
  );
}
