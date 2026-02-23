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

const CHART_ID = 'composite-chart';

export default function CompositeChart() {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Line'> | null>(null);

  const { indicators } = useAppStore();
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
      rightPriceScale: {
        borderColor: '#3D3D3D',
        autoScale: true,
        scaleMargins: { top: 0.05, bottom: 0.05 },
      },
      timeScale: { borderColor: '#3D3D3D', visible: false },
      handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true },
      handleScroll: { horzTouchDrag: true, vertTouchDrag: false },
    });

    const series = chart.addLineSeries({
      color: '#00E676',
      lineWidth: 1,
      title: 'Composite',
      priceFormat: { type: 'custom', formatter: (v: number) => v.toFixed(1) },
    });

    // Reference lines
    series.createPriceLine({
      price: 50,
      color: 'rgba(38, 166, 154, 0.4)',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: '',
    });
    series.createPriceLine({
      price: -50,
      color: 'rgba(239, 83, 80, 0.4)',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: '',
    });
    series.createPriceLine({
      price: 0,
      color: 'rgba(176, 176, 176, 0.3)',
      lineWidth: 1,
      lineStyle: LineStyle.Dotted,
      axisLabelVisible: false,
      title: '',
    });

    chartRef.current = chart;
    seriesRef.current = series;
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
    if (!seriesRef.current || !indicators?.composite_index?.length) return;

    const data = indicators.composite_index.map((p) => ({
      time: p.timestamp as any,
      value: p.value,
    }));

    seriesRef.current.setData(data);
  }, [indicators]);

  return (
    <div className="w-full h-full relative">
      <span className="absolute top-1 left-2 text-[10px] text-chart-text z-10">Composite Index</span>
      <div ref={containerRef} className="w-full h-full" style={{ touchAction: 'manipulation' }} />
    </div>
  );
}
