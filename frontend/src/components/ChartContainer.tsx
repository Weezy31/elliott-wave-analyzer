import { useEffect, useRef, useCallback, useMemo, useState } from 'react';
import {
  createChart,
  type IChartApi,
  type ISeriesApi,
  ColorType,
  CrosshairMode,
  LineStyle,
  PriceScaleMode,
} from 'lightweight-charts';
import { useAppStore } from '../stores/appStore';
import { useChartSync } from '../contexts/ChartSyncContext';
import type { Divergence, TrendChannel, WaveLabel } from '../types';
import ContextMenu, { type ContextMenuItem } from './ContextMenu';

const CHART_ID = 'main-chart';

const FIB_RATIOS = [0.236, 0.382, 0.5, 0.618, 0.764];

const DIVERGENCE_COLORS: Record<string, string> = {
  negative: '#EF5350',      // bearish regular — red
  positive: '#26A69A',      // bullish regular — green
  hidden_bearish: '#FF9800', // hidden bearish — orange
  hidden_bullish: '#8BC34A', // hidden bullish — light green
};

export default function ChartContainer() {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const ema8Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const ema20Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const ema55Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const sma200Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const divLinesRef = useRef<ISeriesApi<'Line'>[]>([]);
  const channelLinesRef = useRef<ISeriesApi<'Line'>[]>([]);
  const fibClickState = useRef<{ timestamp: number; price: number } | null>(null);
  const srClickState = useRef<{ price: number } | null>(null);
  const dragState = useRef<{
    isDragging: boolean;
    labelId: string;
    startX: number;
    startY: number;
  } | null>(null);

  // Context menu state
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    items: ContextMenuItem[];
  } | null>(null);

  const {
    marketData, indicators, waveAnalysis, overlays,
    editMode, setEditMode,
    addWaveLabel, addManualFib, addManualSR,
    manualWaveLabels, manualFibonacci, manualSRZones,
    activeScenario, scenarioViewMode,
    selectedAnnotation, selectAnnotation,
    moveWaveLabel, deleteWaveLabel, changeWaveDegree,
    validateWaveLabels, validationWarnings,
  } = useAppStore();
  const { registerChart, unregisterChart, syncCrosshair, syncTimeScale } = useChartSync();

  // Create chart once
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
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: {
        borderColor: '#3D3D3D',
      },
      timeScale: {
        borderColor: '#3D3D3D',
        timeVisible: true,
        secondsVisible: false,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
      handleScroll: {
        horzTouchDrag: true,
        vertTouchDrag: false,
      },
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor: '#26A69A',
      downColor: '#EF5350',
      borderUpColor: '#26A69A',
      borderDownColor: '#EF5350',
      wickUpColor: '#26A69A',
      wickDownColor: '#EF5350',
    });

    const ema8 = chart.addLineSeries({ color: '#FF6D00', lineWidth: 1, title: '', priceLineVisible: false });
    const ema20 = chart.addLineSeries({ color: '#2196F3', lineWidth: 1, title: '', priceLineVisible: false });
    const ema55 = chart.addLineSeries({ color: '#9C27B0', lineWidth: 1, title: '', priceLineVisible: false });
    const sma200 = chart.addLineSeries({ color: '#FFFFFF', lineWidth: 1, lineStyle: LineStyle.Dashed, title: '', priceLineVisible: false });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    ema8Ref.current = ema8;
    ema20Ref.current = ema20;
    ema55Ref.current = ema55;
    sma200Ref.current = sma200;

    registerChart(CHART_ID, chart);

    chart.subscribeCrosshairMove((param) => {
      syncCrosshair(CHART_ID, param);
    });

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

  // Update candlestick data
  useEffect(() => {
    if (!candleSeriesRef.current || !marketData?.bars?.length) return;

    const data = marketData.bars.map((b) => ({
      time: b.timestamp as any,
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
    }));

    candleSeriesRef.current.setData(data);
    chartRef.current?.timeScale().fitContent();
  }, [marketData]);

  // Update moving averages
  useEffect(() => {
    if (!indicators?.moving_averages) return;

    const ma = indicators.moving_averages;
    const toLineData = (points: { timestamp: number; value: number }[]) =>
      points.map((p) => ({ time: p.timestamp as any, value: p.value }));

    if (ema8Ref.current) ema8Ref.current.setData(toLineData(ma.ema8));
    if (ema20Ref.current) ema20Ref.current.setData(toLineData(ma.ema20));
    if (ema55Ref.current) ema55Ref.current.setData(toLineData(ma.ema55));
    if (sma200Ref.current) sma200Ref.current.setData(toLineData(ma.sma200));
  }, [indicators]);

  // Toggle MA visibility
  useEffect(() => {
    ema8Ref.current?.applyOptions({ visible: overlays.ema8 });
    ema20Ref.current?.applyOptions({ visible: overlays.ema20 });
    ema55Ref.current?.applyOptions({ visible: overlays.ema55 });
    sma200Ref.current?.applyOptions({ visible: overlays.sma200 });
  }, [overlays.ema8, overlays.ema20, overlays.ema55, overlays.sma200]);

  // Toggle log / linear price scale
  useEffect(() => {
    if (!chartRef.current) return;
    chartRef.current.applyOptions({
      rightPriceScale: {
        mode: overlays.logScale ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal,
      },
    });
  }, [overlays.logScale]);

  /** Find the nearest manual wave label to a given chart coordinate */
  const findNearestLabel = useCallback((clientX: number, clientY: number): WaveLabel | null => {
    if (!chartRef.current || !candleSeriesRef.current || !containerRef.current) return null;
    if (manualWaveLabels.length === 0) return null;

    const chart = chartRef.current;
    const series = candleSeriesRef.current;
    const rect = containerRef.current.getBoundingClientRect();
    const clickX = clientX - rect.left;
    const clickY = clientY - rect.top;

    let nearest: WaveLabel | null = null;
    let minDist = Infinity;
    const MAX_CLICK_DIST = 30; // px threshold

    manualWaveLabels.forEach((label) => {
      const labelX = chart.timeScale().timeToCoordinate(label.timestamp as any);
      const labelY = series.priceToCoordinate(label.price);
      if (labelX === null || labelY === null) return;

      const dist = Math.sqrt((clickX - labelX) ** 2 + (clickY - labelY) ** 2);
      if (dist < minDist && dist < MAX_CLICK_DIST) {
        minDist = dist;
        nearest = label;
      }
    });

    return nearest;
  }, [manualWaveLabels]);

  // Pre-compute sorted marker arrays outside effects
  const sortedMarkers = useMemo(() => {
    const markers: any[] = [];

    // Pivot markers
    if (overlays.pivots && waveAnalysis?.pivots) {
      waveAnalysis.pivots.forEach((p) => {
        markers.push({
          time: p.timestamp as any,
          position: p.type === 'high' ? 'aboveBar' : 'belowBar',
          color: p.type === 'high' ? '#EF5350' : '#26A69A',
          shape: p.type === 'high' ? 'arrowDown' : 'arrowUp',
          text: '',
        });
      });
    }

    // Scenario-aware wave label rendering
    if (overlays.waveLabels) {
      const degreeColors: Record<string, string> = {
        Primary: '#00BCD4',
        Intermediate: '#4FC3F7',
        Minor: '#81D4FA',
      };

      const scenarios = waveAnalysis?.scenarios;
      const hasScenarios = scenarios && scenarios.length > 0;

      if (hasScenarios && scenarioViewMode === 'overlay') {
        // Overlay mode: show all scenarios with visual differentiation
        const scenarioStyles: Record<string, { shape: string; opacity: number }> = {
          primary: { shape: 'circle', opacity: 1.0 },
          alt1: { shape: 'square', opacity: 0.6 },
          alt2: { shape: 'arrowUp', opacity: 0.4 },
        };

        scenarios.forEach((scenario) => {
          const style = scenarioStyles[scenario.scenario_id] || scenarioStyles.primary;
          scenario.wave_labels?.forEach((wl) => {
            const baseColor = wl.wave_type === 'impulse'
              ? (degreeColors[wl.degree || 'Intermediate'] || '#00BCD4')
              : '#E91E63';
            // Apply opacity by lightening the color for alt scenarios
            const color = style.opacity < 1.0
              ? baseColor + Math.round(style.opacity * 255).toString(16).padStart(2, '0')
              : baseColor;
            markers.push({
              time: wl.timestamp as any,
              position: wl.wave_type === 'impulse' ? 'aboveBar' : 'belowBar',
              color,
              shape: style.shape,
              text: wl.label,
            });
          });
        });
      } else if (hasScenarios && scenarioViewMode === 'single') {
        // Single mode: show only the active scenario's labels
        const activeScen = scenarios.find((s) => s.scenario_id === activeScenario);
        const labelsToShow = activeScen?.wave_labels || waveAnalysis?.wave_labels || [];
        labelsToShow.forEach((wl) => {
          const baseColor = wl.wave_type === 'impulse'
            ? (degreeColors[wl.degree || 'Intermediate'] || '#00BCD4')
            : '#E91E63';
          markers.push({
            time: wl.timestamp as any,
            position: wl.wave_type === 'impulse' ? 'aboveBar' : 'belowBar',
            color: baseColor,
            shape: 'circle',
            text: wl.label,
          });
        });
      } else if (waveAnalysis?.wave_labels) {
        // Fallback: no scenarios, use wave_labels directly
        waveAnalysis.wave_labels.forEach((wl) => {
          const baseColor = wl.wave_type === 'impulse'
            ? (degreeColors[wl.degree || 'Intermediate'] || '#00BCD4')
            : '#E91E63';
          markers.push({
            time: wl.timestamp as any,
            position: wl.wave_type === 'impulse' ? 'aboveBar' : 'belowBar',
            color: baseColor,
            shape: 'circle',
            text: wl.label,
          });
        });
      }
    }

    // Manual wave label markers (highlight selected)
    if (overlays.waveLabels && manualWaveLabels.length > 0) {
      manualWaveLabels.forEach((wl) => {
        const isSelected = selectedAnnotation?.type === 'waveLabel' && selectedAnnotation?.id === wl.id;
        markers.push({
          time: wl.timestamp as any,
          position: wl.wave_type === 'impulse' ? 'aboveBar' : 'belowBar',
          color: isSelected ? '#FFFF00' : (wl.wave_type === 'impulse' ? '#00E5FF' : '#FF4081'),
          shape: isSelected ? 'circle' : 'square',
          text: isSelected ? `▸${wl.label}◂` : wl.label,
        });
      });
    }

    markers.sort((a, b) => (a.time as number) - (b.time as number));
    return markers;
  }, [waveAnalysis?.pivots, waveAnalysis?.wave_labels, waveAnalysis?.scenarios, overlays.pivots, overlays.waveLabels, manualWaveLabels, activeScenario, scenarioViewMode, selectedAnnotation]);

  // Effect 1: Render markers (pivots + wave labels)
  useEffect(() => {
    if (!candleSeriesRef.current) return;
    candleSeriesRef.current.setMarkers(sortedMarkers);
  }, [sortedMarkers]);

  // Effect 2: Render fibonacci price lines
  useEffect(() => {
    if (!candleSeriesRef.current) return;
    const series = candleSeriesRef.current;

    // Cleanup old fib lines
    if ((series as any).__fibLines) {
      (series as any).__fibLines.forEach((line: any) => {
        try { series.removePriceLine(line); } catch {}
      });
    }
    (series as any).__fibLines = [];

    if (overlays.fibonacci && waveAnalysis?.fibonacci?.retracements) {
      waveAnalysis.fibonacci.retracements.forEach((ret) => {
        ret.levels.forEach((lv) => {
          const line = series.createPriceLine({
            price: lv.price,
            color: '#FFD700',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: lv.label,
          });
          (series as any).__fibLines.push(line);
        });
      });
    }

    // Manual fibonacci price lines
    if (overlays.fibonacci && manualFibonacci.length > 0) {
      manualFibonacci.forEach((fib) => {
        fib.levels.forEach((lv) => {
          const line = series.createPriceLine({
            price: lv.price,
            color: '#FFA000',
            lineWidth: 1,
            lineStyle: LineStyle.Solid,
            axisLabelVisible: true,
            title: `M ${lv.label}`,
          });
          (series as any).__fibLines.push(line);
        });
      });
    }
  }, [waveAnalysis?.fibonacci, overlays.fibonacci, manualFibonacci]);

  // Effect 3: Render S/R zone price lines
  useEffect(() => {
    if (!candleSeriesRef.current) return;
    const series = candleSeriesRef.current;

    // Cleanup old S/R lines
    if ((series as any).__srLines) {
      (series as any).__srLines.forEach((line: any) => {
        try { series.removePriceLine(line); } catch {}
      });
    }
    (series as any).__srLines = [];

    if (overlays.supportResistance && waveAnalysis?.support_resistance) {
      waveAnalysis.support_resistance.forEach((zone) => {
        const color = zone.zone_type === 'support' ? 'rgba(239, 83, 80, 0.6)' : 'rgba(38, 166, 154, 0.6)';
        const line = series.createPriceLine({
          price: zone.price_mid,
          color,
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: `${zone.zone_type.charAt(0).toUpperCase()}${zone.zone_type.slice(1)} (${zone.pivot_count})`,
        });
        (series as any).__srLines.push(line);
      });
    }

    // Manual S/R zones
    if (overlays.supportResistance && manualSRZones.length > 0) {
      manualSRZones.forEach((zone) => {
        const color = zone.zone_type === 'support' ? 'rgba(239, 83, 80, 0.8)' : 'rgba(38, 166, 154, 0.8)';
        const lineTop = series.createPriceLine({
          price: zone.price_high,
          color,
          lineWidth: 1,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: false,
          title: '',
        });
        const lineMid = series.createPriceLine({
          price: zone.price_mid,
          color,
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: `M-${zone.zone_type.charAt(0).toUpperCase()}`,
        });
        const lineBot = series.createPriceLine({
          price: zone.price_low,
          color,
          lineWidth: 1,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: false,
          title: '',
        });
        (series as any).__srLines.push(lineTop, lineMid, lineBot);
      });
    }
  }, [waveAnalysis?.support_resistance, overlays.supportResistance, manualSRZones]);

  // Render invalidation price line for active scenario
  useEffect(() => {
    if (!candleSeriesRef.current) return;
    const series = candleSeriesRef.current;

    // Cleanup old invalidation line
    if ((series as any).__invalidationLine) {
      try { series.removePriceLine((series as any).__invalidationLine); } catch {}
      (series as any).__invalidationLine = null;
    }

    if (!overlays.waveLabels || !waveAnalysis?.scenarios?.length) return;

    const activeScen = waveAnalysis.scenarios.find((s) => s.scenario_id === activeScenario);
    if (!activeScen?.invalidation_price) return;

    const line = series.createPriceLine({
      price: activeScen.invalidation_price,
      color: 'rgba(239, 83, 80, 0.7)',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: 'Invalidation',
    });
    (series as any).__invalidationLine = line;
  }, [waveAnalysis?.scenarios, activeScenario, overlays.waveLabels]);

  // Render divergence lines on price chart
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    // Remove old divergence line series
    divLinesRef.current.forEach((s) => {
      try { chart.removeSeries(s); } catch {}
    });
    divLinesRef.current = [];

    if (!overlays.divergences || !waveAnalysis?.divergences?.length) return;

    waveAnalysis.divergences.forEach((div: Divergence) => {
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
        { time: div.start_timestamp as any, value: div.start_price },
        { time: div.end_timestamp as any, value: div.end_price },
      ]);
      divLinesRef.current.push(lineSeries);
    });
  }, [waveAnalysis?.divergences, overlays.divergences]);

  // Render trend channel lines
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    channelLinesRef.current.forEach((s) => {
      try { chart.removeSeries(s); } catch {}
    });
    channelLinesRef.current = [];

    if (!overlays.trendChannels || !waveAnalysis?.trend_channels?.length) return;

    waveAnalysis.trend_channels.forEach((ch: TrendChannel) => {
      const color = ch.type === 'base' ? '#8BC34A' : '#03A9F4';

      // Main trendline
      const mainLine = chart.addLineSeries({
        color,
        lineWidth: 1,
        lineStyle: LineStyle.Solid,
        crosshairMarkerVisible: false,
        priceLineVisible: false,
        lastValueVisible: false,
        title: '',
      });
      mainLine.setData([
        { time: ch.start_timestamp as any, value: ch.start_price },
        { time: ch.end_timestamp as any, value: ch.end_price },
      ]);
      channelLinesRef.current.push(mainLine);

      // Parallel line
      const parallelLine = chart.addLineSeries({
        color,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        crosshairMarkerVisible: false,
        priceLineVisible: false,
        lastValueVisible: false,
        title: '',
      });
      parallelLine.setData([
        { time: ch.start_timestamp as any, value: ch.parallel_start_price },
        { time: ch.end_timestamp as any, value: ch.parallel_end_price },
      ]);
      channelLinesRef.current.push(parallelLine);
    });
  }, [waveAnalysis?.trend_channels, overlays.trendChannels]);

  // Chart click handler for edit modes
  const handleChartClick = useCallback((e: React.MouseEvent) => {
    if (!chartRef.current || !candleSeriesRef.current) return;

    // In select mode, click to select/deselect
    if (editMode === 'select') {
      // If we were dragging, don't also select
      if (dragState.current?.isDragging) {
        dragState.current = null;
        return;
      }
      const nearest = findNearestLabel(e.clientX, e.clientY);
      if (nearest && nearest.id) {
        selectAnnotation({ type: 'waveLabel', id: nearest.id });
      } else {
        selectAnnotation(null);
      }
      return;
    }

    if (editMode === 'none') return;

    const chart = chartRef.current;
    const series = candleSeriesRef.current;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;

    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const time = chart.timeScale().coordinateToTime(x);
    const price = series.coordinateToPrice(y);

    if (time === null || price === null) return;

    const timestamp = time as number;

    if (editMode === 'addWave') {
      const label = prompt('Wave label (1-5, A-C, or custom):');
      if (!label) return;
      const waveType = ['A', 'B', 'C', 'a', 'b', 'c'].includes(label) ? 'corrective' : 'impulse';
      addWaveLabel({
        timestamp,
        price: price as number,
        label: label.toUpperCase(),
        wave_type: waveType as 'impulse' | 'corrective',
        confidence: 1.0,
      });
      setEditMode('none');
      // Trigger validation after adding
      setTimeout(() => validateWaveLabels(), 100);
    }

    if (editMode === 'addFib') {
      if (!fibClickState.current) {
        fibClickState.current = { timestamp, price: price as number };
      } else {
        const start = fibClickState.current;
        const end = { timestamp, price: price as number };
        const direction = end.price > start.price ? 'up' : 'down';
        const priceRange = end.price - start.price;

        const levels = FIB_RATIOS.map((ratio) => ({
          level: ratio,
          price: direction === 'up'
            ? Math.round((end.price - priceRange * ratio) * 10000) / 10000
            : Math.round((end.price + Math.abs(priceRange) * ratio) * 10000) / 10000,
          label: `${(ratio * 100).toFixed(1)}%`,
        }));

        addManualFib({
          start_timestamp: start.timestamp,
          end_timestamp: end.timestamp,
          start_price: start.price,
          end_price: end.price,
          direction: direction as 'up' | 'down',
          levels,
        });
        fibClickState.current = null;
        setEditMode('none');
      }
    }

    if (editMode === 'addSR') {
      if (!srClickState.current) {
        srClickState.current = { price: price as number };
      } else {
        const p1 = srClickState.current.price;
        const p2 = price as number;
        const high = Math.max(p1, p2);
        const low = Math.min(p1, p2);
        const mid = (high + low) / 2;
        const currentPrice = marketData?.bars?.length ? marketData.bars[marketData.bars.length - 1].close : mid;
        const zoneType = mid < currentPrice ? 'support' : 'resistance';

        addManualSR({
          price_low: Math.round(low * 10000) / 10000,
          price_high: Math.round(high * 10000) / 10000,
          price_mid: Math.round(mid * 10000) / 10000,
          strength: 1.0,
          zone_type: zoneType as 'support' | 'resistance',
          pivot_count: 0,
        });
        srClickState.current = null;
        setEditMode('none');
      }
    }
  }, [editMode, setEditMode, addWaveLabel, addManualFib, addManualSR, marketData, findNearestLabel, selectAnnotation, validateWaveLabels]);

  // Double-click to quickly add a wave label without switching to addWave mode
  const handleDoubleClick = useCallback((e: React.MouseEvent) => {
    if (editMode !== 'none' && editMode !== 'select') return;
    if (!chartRef.current || !candleSeriesRef.current || !containerRef.current) return;

    const chart = chartRef.current;
    const series = candleSeriesRef.current;
    const rect = containerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const time = chart.timeScale().coordinateToTime(x);
    const price = series.coordinateToPrice(y);
    if (time === null || price === null) return;

    const label = prompt('Quick add wave label (1-5, A-E, or custom):');
    if (!label) return;

    const waveType = ['A', 'B', 'C', 'D', 'E', 'a', 'b', 'c', 'd', 'e'].includes(label)
      ? 'corrective' : 'impulse';

    addWaveLabel({
      timestamp: time as number,
      price: price as number,
      label: label.toUpperCase(),
      wave_type: waveType as 'impulse' | 'corrective',
      confidence: 1.0,
    });
    setTimeout(() => validateWaveLabels(), 100);
  }, [editMode, addWaveLabel, validateWaveLabels]);

  // Mouse down for drag-to-reposition in select mode
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (editMode !== 'select' || e.button !== 0) return;

    const nearest = findNearestLabel(e.clientX, e.clientY);
    if (!nearest?.id) return;

    selectAnnotation({ type: 'waveLabel', id: nearest.id });
    dragState.current = {
      isDragging: false,
      labelId: nearest.id,
      startX: e.clientX,
      startY: e.clientY,
    };

    e.preventDefault(); // Prevent text selection during drag
  }, [editMode, findNearestLabel, selectAnnotation]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!dragState.current) return;

    const dx = e.clientX - dragState.current.startX;
    const dy = e.clientY - dragState.current.startY;
    const dist = Math.sqrt(dx * dx + dy * dy);

    // Only start dragging after 5px movement to avoid accidental drags
    if (dist > 5) {
      dragState.current.isDragging = true;
    }
  }, []);

  const handleMouseUp = useCallback((e: React.MouseEvent) => {
    if (!dragState.current?.isDragging) {
      dragState.current = null;
      return;
    }

    if (!chartRef.current || !candleSeriesRef.current || !containerRef.current) {
      dragState.current = null;
      return;
    }

    const chart = chartRef.current;
    const series = candleSeriesRef.current;
    const rect = containerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const time = chart.timeScale().coordinateToTime(x);
    const price = series.coordinateToPrice(y);

    if (time !== null && price !== null) {
      moveWaveLabel(dragState.current.labelId, time as number, price as number);
      setTimeout(() => validateWaveLabels(), 100);
    }

    dragState.current = null;
  }, [moveWaveLabel, validateWaveLabels]);

  // Right-click context menu
  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    if (!chartRef.current || !candleSeriesRef.current) return;

    const nearest = findNearestLabel(e.clientX, e.clientY);
    if (!nearest?.id) return;

    e.preventDefault();
    selectAnnotation({ type: 'waveLabel', id: nearest.id });

    const items: ContextMenuItem[] = [
      {
        label: `Wave: ${nearest.label}`,
        icon: '🏷️',
        action: () => {},
        disabled: true,
      },
      { label: '', action: () => {}, divider: true },
      {
        label: 'Change Degree → Primary',
        icon: '📐',
        action: () => changeWaveDegree(nearest.id!, 'Primary'),
      },
      {
        label: 'Change Degree → Intermediate',
        icon: '📐',
        action: () => changeWaveDegree(nearest.id!, 'Intermediate'),
      },
      {
        label: 'Change Degree → Minor',
        icon: '📐',
        action: () => changeWaveDegree(nearest.id!, 'Minor'),
      },
      { label: '', action: () => {}, divider: true },
      {
        label: 'Edit Label...',
        icon: '✏️',
        action: () => {
          const newLabel = prompt('New wave label:', nearest.label);
          if (newLabel && nearest.id) {
            const { updateWaveLabel } = useAppStore.getState();
            const waveType = ['A', 'B', 'C', 'D', 'E'].includes(newLabel.toUpperCase())
              ? 'corrective' : 'impulse';
            updateWaveLabel(nearest.id, {
              label: newLabel.toUpperCase(),
              wave_type: waveType as 'impulse' | 'corrective',
            });
          }
        },
      },
      {
        label: 'Delete',
        icon: '🗑️',
        action: () => {
          if (nearest.id) {
            deleteWaveLabel(nearest.id);
            selectAnnotation(null);
          }
        },
        danger: true,
      },
    ];

    setContextMenu({ x: e.clientX, y: e.clientY, items });
  }, [findNearestLabel, selectAnnotation, changeWaveDegree, deleteWaveLabel]);

  const cursorClass = editMode === 'select'
    ? (dragState.current?.isDragging ? 'cursor-grabbing' : 'cursor-pointer')
    : editMode !== 'none' ? 'cursor-crosshair' : '';

  return (
    <div className="relative w-full h-full">
      <div
        ref={containerRef}
        className={`w-full h-full ${cursorClass}`}
        style={{ touchAction: 'manipulation' }}
        onClick={handleChartClick}
        onDoubleClick={handleDoubleClick}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onContextMenu={handleContextMenu}
      />

      {/* Context menu */}
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenu.items}
          onClose={() => setContextMenu(null)}
        />
      )}

      {/* Validation warnings */}
      {validationWarnings.length > 0 && (
        <div className="absolute top-2 left-2 z-40 space-y-1 max-w-xs">
          {validationWarnings.map((w, i) => (
            <div
              key={i}
              className={`px-3 py-1.5 rounded text-xs shadow-lg ${
                w.severity === 'error'
                  ? 'bg-red-900/80 text-red-200 border border-red-700'
                  : 'bg-yellow-900/80 text-yellow-200 border border-yellow-700'
              }`}
            >
              {w.severity === 'error' ? '⚠️' : '⚡'} {w.message}
            </div>
          ))}
        </div>
      )}

      {/* Select mode hint */}
      {editMode === 'select' && (
        <div className="absolute bottom-2 left-2 z-40 px-3 py-1.5 bg-[#2A2A2A]/90 rounded text-[10px] text-[#B0B0B0] border border-[#3D3D3D]">
          Click to select • Drag to move • Right-click for options • Double-click to add
        </div>
      )}
    </div>
  );
}
