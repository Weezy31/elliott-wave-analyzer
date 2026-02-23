import { useEffect, useRef } from 'react';
import {
  createChart,
  type IChartApi,
  type ISeriesApi,
  ColorType,
  LineStyle,
} from 'lightweight-charts';
import { useAppStore } from '../stores/appStore';
import { useChartSync } from '../contexts/ChartSyncContext';

const CHART_ID = 'macd-chart';

const DIVERGENCE_COLORS: Record<string, string> = {
  negative: '#EF5350',
  positive: '#26A69A',
  hidden_bearish: '#FF9800',
  hidden_bullish: '#8BC34A',
};

export default function MACDChart() {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const macdLineRef = useRef<ISeriesApi<'Line'> | null>(null);
  const signalLineRef = useRef<ISeriesApi<'Line'> | null>(null);
  const histogramRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const divLinesRef = useRef<ISeriesApi<'Line'>[]>([]);

  const { indicators, waveAnalysis, overlays } = useAppStore();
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
      timeScale: { borderColor: '#3D3D3D', timeVisible: true, secondsVisible: false },
      handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true },
      handleScroll: { horzTouchDrag: true, vertTouchDrag: false },
    });

    const histogram = chart.addHistogramSeries({
      priceFormat: { type: 'price', precision: 4, minMove: 0.0001 },
    });

    const macdLine = chart.addLineSeries({
      color: '#2196F3',
      lineWidth: 1,
      title: 'MACD',
    });

    const signalLine = chart.addLineSeries({
      color: '#FF6D00',
      lineWidth: 1,
      title: 'Signal',
    });

    chartRef.current = chart;
    macdLineRef.current = macdLine;
    signalLineRef.current = signalLine;
    histogramRef.current = histogram;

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
    if (!indicators?.macd?.length) return;

    const macdData = indicators.macd.map((p) => ({
      time: p.timestamp as any,
      value: p.macd,
    }));

    const signalData = indicators.macd.map((p) => ({
      time: p.timestamp as any,
      value: p.signal,
    }));

    const histData = indicators.macd.map((p) => ({
      time: p.timestamp as any,
      value: p.histogram,
      color: p.histogram >= 0
        ? 'rgba(38, 166, 154, 0.6)'
        : 'rgba(239, 83, 80, 0.6)',
    }));

    macdLineRef.current?.setData(macdData);
    signalLineRef.current?.setData(signalData);
    histogramRef.current?.setData(histData);
  }, [indicators]);

  // Render MACD divergence lines
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    divLinesRef.current.forEach((s) => {
      try { chart.removeSeries(s); } catch {}
    });
    divLinesRef.current = [];

    if (!overlays.divergences || !waveAnalysis?.divergences?.length) return;

    const macdDivs = waveAnalysis.divergences.filter((d) => d.indicator === 'macd');
    macdDivs.forEach((div) => {
      const color = DIVERGENCE_COLORS[div.type] || '#FFFFFF';
      const lineSeries = chart.addLineSeries({
        color,
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        crosshairMarkerVisible: false,
        priceLineVisible: false,
        lastValueVisible: false,
        title: '',
      });
      lineSeries.setData([
        { time: div.start_timestamp as any, value: div.indicator_start },
        { time: div.end_timestamp as any, value: div.indicator_end },
      ]);
      divLinesRef.current.push(lineSeries);
    });
  }, [waveAnalysis?.divergences, overlays.divergences]);

  return (
    <div className="w-full h-full relative">
      <span className="absolute top-1 left-2 text-[10px] text-chart-text z-10">MACD(12,26,9)</span>
      <div ref={containerRef} className="w-full h-full" style={{ touchAction: 'manipulation' }} />
    </div>
  );
}
