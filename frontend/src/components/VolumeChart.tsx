import { useEffect, useRef } from 'react';
import { createChart, type IChartApi, type ISeriesApi, ColorType } from 'lightweight-charts';
import { useAppStore } from '../stores/appStore';
import { useChartSync } from '../contexts/ChartSyncContext';

const CHART_ID = 'volume-chart';

export default function VolumeChart() {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const obvSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);

  const { marketData, indicators, overlays } = useAppStore();
  const { registerChart, unregisterChart, syncCrosshair, syncTimeScale } = useChartSync();

  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: '#1E1E1E' },
        textColor: '#B0B0B0',
      },
      grid: {
        vertLines: { color: '#2A2A2A' },
        horzLines: { color: '#2A2A2A' },
      },
      rightPriceScale: { borderColor: '#3D3D3D' },
      timeScale: { borderColor: '#3D3D3D', visible: false },
      handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true },
      handleScroll: { horzTouchDrag: true, vertTouchDrag: false },
    });

    const series = chart.addHistogramSeries({
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
    });

    chart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.1, bottom: 0 },
    });

    // OBV line on a separate hidden price scale
    const obvLine = chart.addLineSeries({
      color: '#7E57C2',
      lineWidth: 1,
      priceScaleId: 'obv',
      priceLineVisible: false,
      lastValueVisible: false,
      visible: false,
    });
    chart.priceScale('obv').applyOptions({
      scaleMargins: { top: 0.1, bottom: 0.1 },
      visible: false,
    });

    chartRef.current = chart;
    seriesRef.current = series;
    obvSeriesRef.current = obvLine;
    registerChart(CHART_ID, chart);

    chart.subscribeCrosshairMove((param) => syncCrosshair(CHART_ID, param));
    chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      syncTimeScale(CHART_ID, range);
    });

    let rafId = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (containerRef.current) {
          chart.applyOptions({
            width: containerRef.current.clientWidth,
            height: containerRef.current.clientHeight,
          });
        }
      });
    });
    observer.observe(containerRef.current);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      unregisterChart(CHART_ID);
      chart.remove();
      chartRef.current = null;
    };
  }, [registerChart, unregisterChart, syncCrosshair, syncTimeScale]);

  useEffect(() => {
    if (!seriesRef.current || !marketData?.bars?.length) return;

    const data = marketData.bars.map((b, i) => ({
      time: b.timestamp as any,
      value: b.volume,
      color: i > 0 && b.close >= marketData.bars[i - 1].close
        ? 'rgba(38, 166, 154, 0.5)'
        : 'rgba(239, 83, 80, 0.5)',
    }));

    seriesRef.current.setData(data);
  }, [marketData]);

  // OBV line data and visibility
  useEffect(() => {
    if (!obvSeriesRef.current) return;

    if (!overlays.obv || !indicators?.obv?.length) {
      obvSeriesRef.current.applyOptions({ visible: false });
      return;
    }

    obvSeriesRef.current.applyOptions({ visible: true });
    const data = indicators.obv.map((p) => ({
      time: p.timestamp as any,
      value: p.value,
    }));
    obvSeriesRef.current.setData(data);
  }, [indicators, overlays.obv]);

  return <div ref={containerRef} className="w-full h-full" style={{ touchAction: 'manipulation' }} />;
}
