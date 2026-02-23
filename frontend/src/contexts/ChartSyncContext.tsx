import React, { createContext, useContext, useRef, useCallback } from 'react';
import type { IChartApi, MouseEventParams, LogicalRange } from 'lightweight-charts';

interface ChartSyncContextValue {
  registerChart: (id: string, chart: IChartApi) => void;
  unregisterChart: (id: string) => void;
  syncCrosshair: (sourceId: string, param: MouseEventParams) => void;
  syncTimeScale: (sourceId: string, range: LogicalRange | null) => void;
}

const ChartSyncContext = createContext<ChartSyncContextValue | null>(null);

export function ChartSyncProvider({ children }: { children: React.ReactNode }) {
  const chartsRef = useRef<Map<string, IChartApi>>(new Map());
  const isSyncingRef = useRef(false);

  const registerChart = useCallback((id: string, chart: IChartApi) => {
    chartsRef.current.set(id, chart);
  }, []);

  const unregisterChart = useCallback((id: string) => {
    chartsRef.current.delete(id);
  }, []);

  const syncCrosshair = useCallback((sourceId: string, param: MouseEventParams) => {
    chartsRef.current.forEach((chart, id) => {
      if (id !== sourceId) {
        if (param.time) {
          chart.setCrosshairPosition(NaN, param.time as any, chart.timeScale() as any);
        } else {
          chart.clearCrosshairPosition();
        }
      }
    });
  }, []);

  const syncTimeScale = useCallback((sourceId: string, range: LogicalRange | null) => {
    if (isSyncingRef.current || !range) return;
    isSyncingRef.current = true;

    chartsRef.current.forEach((chart, id) => {
      if (id !== sourceId) {
        chart.timeScale().setVisibleLogicalRange(range);
      }
    });

    // Release the lock after a short delay to prevent feedback loops
    requestAnimationFrame(() => {
      isSyncingRef.current = false;
    });
  }, []);

  return (
    <ChartSyncContext.Provider value={{ registerChart, unregisterChart, syncCrosshair, syncTimeScale }}>
      {children}
    </ChartSyncContext.Provider>
  );
}

export function useChartSync() {
  const ctx = useContext(ChartSyncContext);
  if (!ctx) throw new Error('useChartSync must be used within ChartSyncProvider');
  return ctx;
}
