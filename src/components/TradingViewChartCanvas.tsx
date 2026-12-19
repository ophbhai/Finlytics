import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import {
  computeAtr,
  computeBollingerBands,
  computeEma,
  computeFibRetracements,
  computeMacd,
  computeRsi,
  computeSma,
  computeStochastic,
  computeVwap,
  formatCompactVolume,
  toHeikinAshi,
  type ChartDrawing,
  type ChartSeriesType,
  type ChartTimeframe,
  type CorporateEventMarker,
  type DrawingTool,
  type OhlcCandle,
} from '../utils/chartTerminalMath.ts';
import type { PaperPosition } from './PaperTradingPanel.tsx';

export interface IndicatorToggles {
  sma20: boolean;
  ema20: boolean;
  ema50: boolean;
  vwap: boolean;
  bb: boolean;
  rsi14: boolean;
  macd: boolean;
  stoch: boolean;
  atr14: boolean;
  volume: boolean;
}

export interface HoverDataSnapshot {
  candle: OhlcCandle;
  sma20: number | null;
  ema20: number | null;
  ema50: number | null;
  vwap: number | null;
  rsi14: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHist: number | null;
  stochK: number | null;
  stochD: number | null;
  atr14: number | null;
  bbUpper: number | null;
  bbLower: number | null;
}

interface CompareSeries {
  ticker: string;
  candles: OhlcCandle[];
}

interface TradingViewChartCanvasProps {
  ticker: string;
  exchange?: string;
  currencySymbol: string;
  timeframe: ChartTimeframe;
  candles: OhlcCandle[];
  seriesType: ChartSeriesType;
  indicators: IndicatorToggles;
  onToggleIndicator?: (key: keyof IndicatorToggles) => void;
  activeTool: DrawingTool;
  drawings: ChartDrawing[];
  onChangeDrawings: (next: ChartDrawing[]) => void;
  magnetMode?: boolean;
  lockDrawings?: boolean;
  hideDrawings?: boolean;
  compareSeries?: CompareSeries | null;
  externalHoverIdx?: number | null;
  onHoverIdxChange?: (idx: number | null) => void;
  onHoverData?: (data: HoverDataSnapshot | null) => void;
  onSvgReady?: (el: SVGSVGElement | null) => void;
  compact?: boolean;
  // Bar Replay
  replayPicking?: boolean;
  onPickReplayIndex?: (idx: number) => void;
  // Paper Trading on-chart lines & quick order buttons
  showQuickTrade?: boolean;
  onQuickOrder?: (side: 'buy' | 'sell') => void;
  openPositions?: PaperPosition[];
  // Corporate Event Markers (E & D)
  events?: CorporateEventMarker[];
  onAskEventGemini?: (prompt: string) => void;
  // Active Split Pane focus highlight
  isFocused?: boolean;
}

const BULL = '#089981';
const BEAR = '#F23645';
const RIGHT_AXIS_W = 74;
const BOTTOM_AXIS_H = 24;
const TOP_PAD = 46;

export function TradingViewChartCanvas({
  ticker,
  exchange = 'NSE',
  currencySymbol,
  timeframe,
  candles,
  seriesType,
  indicators,
  onToggleIndicator,
  activeTool,
  drawings,
  onChangeDrawings,
  magnetMode = false,
  lockDrawings = false,
  hideDrawings = false,
  compareSeries = null,
  externalHoverIdx = null,
  onHoverIdxChange,
  onHoverData,
  onSvgReady,
  compact = false,
  replayPicking = false,
  onPickReplayIndex,
  showQuickTrade = false,
  onQuickOrder,
  openPositions = [],
  events = [],
  onAskEventGemini,
  isFocused = false,
}: TradingViewChartCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [size, setSize] = useState({ width: 920, height: 520 });
  const [hoveredEventId, setHoveredEventId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(78);
  const [panOffset, setPanOffset] = useState(0);
  const [logScale, setLogScale] = useState(false);
  const [autoScale, setAutoScale] = useState(true);
  const [subPaneRatio, setSubPaneRatio] = useState(0.24);
  const [resizingSubPane, setResizingSubPane] = useState(false);
  const [hiddenOverlays, setHiddenOverlays] = useState<Partial<Record<keyof IndicatorToggles, boolean>>>({});

  const [localHoverIdx, setLocalHoverIdx] = useState<number | null>(null);
  const [hoverPrice, setHoverPrice] = useState<number | null>(null);
  const [draftPoint, setDraftPoint] = useState<{ index: number; price: number } | null>(null);
  const [textDraft, setTextDraft] = useState<{
    index: number;
    price: number;
    x: number;
    y: number;
    value: string;
  } | null>(null);
  const panDragRef = useRef<{ startX: number; startOffset: number } | null>(null);

  useEffect(() => {
    onSvgReady?.(svgRef.current);
  }, [onSvgReady]);

  useEffect(() => {
    setPanOffset(0);
    setDraftPoint(null);
    setTextDraft(null);
  }, [ticker, timeframe]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 120 && rect.height > 120) {
        setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!resizingSubPane) return;
    const onMove = (e: MouseEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || rect.height <= 0) return;
      const fromBottom = rect.bottom - e.clientY - BOTTOM_AXIS_H;
      const next = Math.max(0.14, Math.min(0.42, fromBottom / rect.height));
      setSubPaneRatio(next);
    };
    const onUp = () => setResizingSubPane(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [resizingSubPane]);

  const effectiveCandles = useMemo(
    () => (seriesType === 'heikin' ? toHeikinAshi(candles) : candles),
    [candles, seriesType],
  );

  const total = effectiveCandles.length;
  const maxVisible = Math.max(20, Math.min(total, visibleCount));
  const maxOffset = Math.max(0, total - maxVisible);
  const safeOffset = Math.max(0, Math.min(panOffset, maxOffset));
  const startIdx = Math.max(0, total - maxVisible - safeOffset);
  const endIdx = Math.min(total, startIdx + maxVisible);

  const visibleCandles = useMemo(
    () => effectiveCandles.slice(startIdx, endIdx),
    [effectiveCandles, startIdx, endIdx],
  );
  const allCloses = useMemo(() => candles.map((c) => c.close), [candles]);

  const sma20 = useMemo(() => (indicators.sma20 ? computeSma(allCloses, 20) : []), [indicators.sma20, allCloses]);
  const ema20 = useMemo(() => (indicators.ema20 ? computeEma(allCloses, 20) : []), [indicators.ema20, allCloses]);
  const ema50 = useMemo(() => (indicators.ema50 ? computeEma(allCloses, 50) : []), [indicators.ema50, allCloses]);
  const vwap = useMemo(() => (indicators.vwap ? computeVwap(candles) : []), [indicators.vwap, candles]);
  const bb = useMemo(
    () => (indicators.bb ? computeBollingerBands(allCloses, 20, 2) : null),
    [indicators.bb, allCloses],
  );
  const rsi14 = useMemo(() => (indicators.rsi14 ? computeRsi(allCloses, 14) : []), [indicators.rsi14, allCloses]);
  const macdData = useMemo(() => (indicators.macd ? computeMacd(allCloses) : null), [indicators.macd, allCloses]);
  const stochData = useMemo(() => (indicators.stoch ? computeStochastic(candles) : null), [indicators.stoch, candles]);
  const atr14 = useMemo(() => (indicators.atr14 ? computeAtr(candles, 14) : []), [indicators.atr14, candles]);

  const activeSubPanes = useMemo(() => {
    const list: Array<'rsi14' | 'macd' | 'stoch' | 'atr14'> = [];
    if (indicators.rsi14 && !hiddenOverlays.rsi14) list.push('rsi14');
    if (indicators.macd && !hiddenOverlays.macd) list.push('macd');
    if (indicators.stoch && !hiddenOverlays.stoch) list.push('stoch');
    if (indicators.atr14 && !hiddenOverlays.atr14) list.push('atr14');
    return list;
  }, [indicators.rsi14, indicators.macd, indicators.stoch, indicators.atr14, hiddenOverlays]);

  const plotW = Math.max(120, size.width - RIGHT_AXIS_W);
  const totalSubPaneH = activeSubPanes.length > 0 ? Math.max(76, Math.floor((size.height - BOTTOM_AXIS_H) * subPaneRatio)) : 0;
  const subPaneH = activeSubPanes.length > 0 ? totalSubPaneH / activeSubPanes.length : 0;
  const mainH = Math.max(150, size.height - BOTTOM_AXIS_H - totalSubPaneH);
  const volH = indicators.volume && !hiddenOverlays.volume ? Math.max(32, Math.floor(mainH * 0.18)) : 0;
  const pricePlotTop = compact ? 38 : TOP_PAD;
  const pricePlotBottom = mainH - volH - 8;
  const pricePlotH = Math.max(80, pricePlotBottom - pricePlotTop);

  // Price bounds
  const { minPrice, maxPrice, maxVol } = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    let mv = 1;
    const scanStart = autoScale ? startIdx : 0;
    const scanEnd = autoScale ? endIdx : total;
    for (let i = scanStart; i < scanEnd; i += 1) {
      const c = effectiveCandles[i];
      if (!c) continue;
      if (c.low < lo) lo = c.low;
      if (c.high > hi) hi = c.high;
      if (c.volume > mv) mv = c.volume;
      if (bb && !hiddenOverlays.bb) {
        if (bb.lower[i] != null && bb.lower[i]! < lo) lo = bb.lower[i]!;
        if (bb.upper[i] != null && bb.upper[i]! > hi) hi = bb.upper[i]!;
      }
      if (!hiddenOverlays.sma20 && sma20[i] != null) {
        if (sma20[i]! < lo) lo = sma20[i]!;
        if (sma20[i]! > hi) hi = sma20[i]!;
      }
      if (!hiddenOverlays.ema20 && ema20[i] != null) {
        if (ema20[i]! < lo) lo = ema20[i]!;
        if (ema20[i]! > hi) hi = ema20[i]!;
      }
      if (!hiddenOverlays.ema50 && ema50[i] != null) {
        if (ema50[i]! < lo) lo = ema50[i]!;
        if (ema50[i]! > hi) hi = ema50[i]!;
      }
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      return { minPrice: 0, maxPrice: 100, maxVol: 1 };
    }
    const pad = Math.max((hi - lo) * 0.08, hi * 0.005);
    return { minPrice: Math.max(0.01, lo - pad), maxPrice: hi + pad, maxVol: mv };
  }, [effectiveCandles, startIdx, endIdx, total, autoScale, bb, sma20, ema20, ema50, hiddenOverlays]);

  const toScale = (p: number) => (logScale ? Math.log(Math.max(0.01, p)) : p);
  const fromScale = (s: number) => (logScale ? Math.exp(s) : s);
  const scaledMin = toScale(minPrice);
  const scaledMax = toScale(maxPrice);
  const scaledSpan = Math.max(1e-6, scaledMax - scaledMin);

  const stepX = plotW / Math.max(1, visibleCandles.length);
  const candleW = Math.max(2, Math.min(14, stepX * 0.66));

  const xForIndex = (idx: number) => (idx - startIdx + 0.5) * stepX;
  const yForPrice = (price: number) =>
    pricePlotTop + ((scaledMax - toScale(price)) / scaledSpan) * pricePlotH;
  const priceForY = (y: number) => {
    const ratio = Math.max(0, Math.min(1, (y - pricePlotTop) / pricePlotH));
    return fromScale(scaledMax - ratio * scaledSpan);
  };
  const indexForX = (x: number) => {
    const raw = Math.floor(x / stepX) + startIdx;
    return Math.max(0, Math.min(total - 1, raw));
  };

  const snapPriceToOhlc = (idx: number, rawPrice: number): number => {
    if (!magnetMode) return rawPrice;
    const c = effectiveCandles[idx];
    if (!c) return rawPrice;
    const candidates = [c.open, c.high, c.low, c.close];
    return candidates.reduce((best, p) => (Math.abs(p - rawPrice) < Math.abs(best - rawPrice) ? p : best), candidates[0]);
  };

  const hoverIdx = externalHoverIdx !== null ? externalHoverIdx : localHoverIdx;
  const lastCandle = effectiveCandles[effectiveCandles.length - 1];
  const prevCandle = effectiveCandles[effectiveCandles.length - 2] ?? lastCandle;
  const activeIdx = hoverIdx !== null && hoverIdx >= 0 && hoverIdx < total ? hoverIdx : total - 1;
  const activeCandle = effectiveCandles[activeIdx] ?? lastCandle;
  const activeDelta = activeCandle ? activeCandle.close - activeCandle.open : 0;
  const activeDeltaPct = activeCandle && activeCandle.open > 0 ? (activeDelta / activeCandle.open) * 100 : 0;
  const lastIsUp = lastCandle && prevCandle ? lastCandle.close >= prevCandle.close : true;
  const lastPriceY = lastCandle ? Math.max(pricePlotTop, Math.min(pricePlotBottom, yForPrice(lastCandle.close))) : pricePlotTop;

  // Report live Data Window snapshot
  useEffect(() => {
    if (!onHoverData || !activeCandle) return;
    onHoverData({
      candle: candles[activeIdx] ?? activeCandle,
      sma20: sma20[activeIdx] ?? null,
      ema20: ema20[activeIdx] ?? null,
      ema50: ema50[activeIdx] ?? null,
      vwap: vwap[activeIdx] ?? null,
      rsi14: rsi14[activeIdx] ?? null,
      macd: macdData?.macd[activeIdx] ?? null,
      macdSignal: macdData?.signal[activeIdx] ?? null,
      macdHist: macdData?.histogram[activeIdx] ?? null,
      stochK: stochData?.k[activeIdx] ?? null,
      stochD: stochData?.d[activeIdx] ?? null,
      atr14: atr14[activeIdx] ?? null,
      bbUpper: bb?.upper[activeIdx] ?? null,
      bbLower: bb?.lower[activeIdx] ?? null,
    });
  }, [activeIdx, activeCandle, candles, sma20, ema20, ema50, vwap, rsi14, macdData, stochData, atr14, bb, onHoverData]);

  const priceTicks = useMemo(() => {
    const count = 6;
    return Array.from({ length: count }, (_, i) => {
      const ratio = i / (count - 1);
      const val = fromScale(scaledMax - ratio * scaledSpan);
      return { val, y: pricePlotTop + ratio * pricePlotH };
    });
  }, [scaledMax, scaledSpan, pricePlotTop, pricePlotH, logScale]);

  const timeTicks = useMemo(() => {
    const targetTicks = Math.max(4, Math.min(9, Math.floor(plotW / 115)));
    const every = Math.max(1, Math.floor(visibleCandles.length / targetTicks));
    const out: Array<{ x: number; label: string }> = [];
    for (let i = 0; i < visibleCandles.length; i += every) {
      const c = visibleCandles[i];
      if (!c) continue;
      out.push({ x: (i + 0.5) * stepX, label: c.label });
    }
    return out;
  }, [visibleCandles, plotW, stepX]);

  const buildPathFromSeries = (series: Array<number | null>) => {
    let d = '';
    for (let i = startIdx; i < endIdx; i += 1) {
      const v = series[i];
      if (v === null || v === undefined || !Number.isFinite(v)) continue;
      d += `${d ? 'L' : 'M'} ${xForIndex(i).toFixed(1)} ${yForPrice(v).toFixed(1)} `;
    }
    return d.trim();
  };

  const closeLinePath = useMemo(() => {
    let d = '';
    visibleCandles.forEach((c, i) => {
      const x = (i + 0.5) * stepX;
      const y = yForPrice(c.close);
      d += `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)} `;
    });
    return d.trim();
  }, [visibleCandles, stepX, scaledMin, scaledMax, pricePlotH, pricePlotTop, logScale]);

  const areaPath = useMemo(() => {
    if (!closeLinePath || visibleCandles.length === 0) return '';
    const lastX = (visibleCandles.length - 0.5) * stepX;
    const firstX = 0.5 * stepX;
    return `${closeLinePath} L ${lastX.toFixed(1)} ${pricePlotBottom.toFixed(1)} L ${firstX.toFixed(1)} ${pricePlotBottom.toFixed(1)} Z`;
  }, [closeLinePath, visibleCandles.length, stepX, pricePlotBottom]);

  const compareLinePath = useMemo(() => {
    if (!compareSeries || compareSeries.candles.length === 0 || visibleCandles.length === 0) return '';
    const cSlice = compareSeries.candles.slice(startIdx, endIdx);
    const activeBase = visibleCandles[0]?.close || 1;
    const compBase = cSlice[0]?.close || 1;
    if (activeBase <= 0 || compBase <= 0) return '';
    let d = '';
    cSlice.forEach((c, i) => {
      const mapped = activeBase * (c.close / compBase);
      const x = (i + 0.5) * stepX;
      const y = Math.max(pricePlotTop, Math.min(pricePlotBottom, yForPrice(mapped)));
      d += `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)} `;
    });
    return d.trim();
  }, [compareSeries, startIdx, endIdx, visibleCandles, stepX, scaledMin, scaledMax, pricePlotTop, pricePlotBottom, pricePlotH, logScale]);

  const handleMouseMove = (e: ReactMouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (panDragRef.current) {
      const dx = x - panDragRef.current.startX;
      const candleShift = Math.round(dx / stepX);
      setPanOffset(Math.max(0, Math.min(maxOffset, panDragRef.current.startOffset + candleShift)));
    }

    if (x >= 0 && x <= plotW && y >= pricePlotTop && y <= mainH) {
      const idx = indexForX(x);
      setLocalHoverIdx(idx);
      onHoverIdxChange?.(idx);
      setHoverPrice(snapPriceToOhlc(idx, priceForY(y)));
    } else {
      setLocalHoverIdx(null);
      onHoverIdxChange?.(null);
      setHoverPrice(null);
    }
  };

  const handleMouseDown = (e: ReactMouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (x < 0 || x > plotW || y < pricePlotTop || y > mainH) return;

    const idx = indexForX(x);
    if (replayPicking && onPickReplayIndex) {
      onPickReplayIndex(idx);
      return;
    }

    const snapped = Number(snapPriceToOhlc(idx, priceForY(y)).toFixed(2));
    const pt = { index: idx, price: snapped };

    if (activeTool === 'crosshair') {
      panDragRef.current = { startX: x, startOffset: safeOffset };
      return;
    }

    if (lockDrawings) return;

    if (activeTool === 'erase') {
      const hitIdx = drawings.findIndex((d) => {
        const x1 = xForIndex(d.p1.index);
        const y1 = yForPrice(d.p1.price);
        if (d.type === 'hray') return Math.abs(y - y1) < 12;
        if (d.type === 'text') return Math.hypot(x - x1, y - y1) < 28;
        if (!d.p2) return Math.hypot(x - x1, y - y1) < 16;
        const x2 = xForIndex(d.p2.index);
        const y2 = yForPrice(d.p2.price);
        return (
          x >= Math.min(x1, x2) - 12 &&
          x <= Math.max(x1, x2) + 12 &&
          y >= Math.min(y1, y2) - 24 &&
          y <= Math.max(y1, y2) + 24
        );
      });
      if (hitIdx >= 0) {
        onChangeDrawings(drawings.filter((_, i) => i !== hitIdx));
      }
      return;
    }

    if (activeTool === 'hray') {
      onChangeDrawings([...drawings, { id: `d-${Date.now()}`, type: 'hray', p1: pt }]);
      return;
    }

    if (activeTool === 'text') {
      setTextDraft({ index: pt.index, price: pt.price, x, y, value: '' });
      return;
    }

    if (activeTool === 'longpos' || activeTool === 'shortpos') {
      const span = Math.max(pt.price * 0.025, (maxPrice - minPrice) * 0.14);
      const isLong = activeTool === 'longpos';
      const endIndex = Math.min(total - 1, pt.index + 16);
      onChangeDrawings([
        ...drawings,
        {
          id: `d-${Date.now()}`,
          type: activeTool,
          p1: pt,
          p2: { index: endIndex, price: pt.price },
          stopPrice: Number((isLong ? pt.price - span * 0.45 : pt.price + span * 0.45).toFixed(2)),
          targetPrice: Number((isLong ? pt.price + span * 1.1 : pt.price - span * 1.1).toFixed(2)),
        },
      ]);
      return;
    }

    if (activeTool === 'trendline' || activeTool === 'channel' || activeTool === 'fib' || activeTool === 'measure') {
      if (!draftPoint) {
        setDraftPoint(pt);
      } else {
        onChangeDrawings([
          ...drawings,
          { id: `d-${Date.now()}`, type: activeTool, p1: draftPoint, p2: pt },
        ]);
        setDraftPoint(null);
      }
    }
  };

  const handleMouseUp = () => {
    panDragRef.current = null;
  };

  const handleWheel = (e: ReactWheelEvent<SVGSVGElement>) => {
    if (e.deltaY === 0) return;
    setVisibleCount((prev) => Math.max(20, Math.min(total, prev + (e.deltaY > 0 ? 8 : -8))));
  };

  const commitTextDrawing = () => {
    if (textDraft && textDraft.value.trim()) {
      onChangeDrawings([
        ...drawings,
        {
          id: `d-${Date.now()}`,
          type: 'text',
          p1: { index: textDraft.index, price: textDraft.price },
          text: textDraft.value.trim(),
        },
      ]);
    }
    setTextDraft(null);
  };

  const cursorClass =
    activeTool === 'erase'
      ? 'cursor-not-allowed'
      : activeTool === 'text'
        ? 'cursor-text'
        : activeTool === 'crosshair'
          ? 'cursor-crosshair'
          : 'cursor-cell';

  const renderDrawing = (d: ChartDrawing, isPreview = false) => {
    if (d.hidden && !isPreview) return null;
    const x1 = xForIndex(d.p1.index);
    const y1 = yForPrice(d.p1.price);
    const opacity = isPreview ? 0.72 : 1;

    if (d.type === 'hray') {
      return (
        <g key={d.id} opacity={opacity}>
          <line x1={0} x2={plotW} y1={y1} y2={y1} stroke="#10b981" strokeWidth={1.25} strokeDasharray="5 4" />
          <rect x={plotW + 2} y={y1 - 9} width={RIGHT_AXIS_W - 6} height={18} rx={3} fill="#10b981" />
          <text
            x={plotW + RIGHT_AXIS_W / 2 - 1}
            y={y1 + 3.5}
            textAnchor="middle"
            fontSize={10}
            fontFamily="JetBrains Mono, monospace"
            fontWeight={600}
            fill="#050506"
          >
            {d.p1.price.toFixed(2)}
          </text>
        </g>
      );
    }

    if (d.type === 'text') {
      return (
        <g key={d.id} opacity={opacity}>
          <circle cx={x1} cy={y1} r={3} fill="#10b981" />
          <rect
            x={x1 + 5}
            y={y1 - 18}
            width={Math.max(48, (d.text?.length ?? 4) * 6.8 + 12)}
            height={18}
            rx={3}
            fill="var(--bg-elevated)"
            stroke="rgba(16,185,129,0.5)"
            strokeWidth={0.8}
          />
          <text x={x1 + 11} y={y1 - 5.5} fontSize={10.5} fontWeight={600} fill="var(--text-primary)">
            {d.text}
          </text>
        </g>
      );
    }

    if (!d.p2) return null;
    const x2 = xForIndex(d.p2.index);
    const y2 = yForPrice(d.p2.price);

    if (d.type === 'trendline') {
      return (
        <g key={d.id} opacity={opacity}>
          <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#10b981" strokeWidth={1.8} />
          <circle cx={x1} cy={y1} r={3.5} fill="#10b981" />
          <circle cx={x2} cy={y2} r={3.5} fill="#10b981" />
        </g>
      );
    }

    if (d.type === 'channel') {
      const offset = 36;
      return (
        <g key={d.id} opacity={opacity}>
          <polygon
            points={`${x1},${y1} ${x2},${y2} ${x2},${y2 - offset} ${x1},${y1 - offset}`}
            fill="rgba(16,185,129,0.09)"
          />
          <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#10b981" strokeWidth={1.5} />
          <line x1={x1} y1={y1 - offset} x2={x2} y2={y2 - offset} stroke="#10b981" strokeWidth={1.2} strokeDasharray="4 3" />
          <circle cx={x1} cy={y1} r={3} fill="#10b981" />
          <circle cx={x2} cy={y2} r={3} fill="#10b981" />
        </g>
      );
    }

    if (d.type === 'longpos' || d.type === 'shortpos') {
      const isLong = d.type === 'longpos';
      const entry = d.p1.price;
      const stop = d.stopPrice ?? (isLong ? entry * 0.96 : entry * 1.04);
      const target = d.targetPrice ?? (isLong ? entry * 1.08 : entry * 0.92);
      const yEntry = yForPrice(entry);
      const yStop = yForPrice(stop);
      const yTarget = yForPrice(target);
      const left = Math.min(x1, x2);
      const width = Math.max(92, Math.abs(x2 - x1));
      const risk = Math.max(0.01, Math.abs(entry - stop));
      const reward = Math.abs(target - entry);
      const rr = reward / risk;

      return (
        <g key={d.id} opacity={opacity}>
          {/* Profit Zone */}
          <rect
            x={left}
            y={Math.min(yEntry, yTarget)}
            width={width}
            height={Math.max(4, Math.abs(yTarget - yEntry))}
            fill="rgba(8,153,129,0.2)"
            stroke={BULL}
            strokeWidth={0.9}
          />
          {/* Loss Zone */}
          <rect
            x={left}
            y={Math.min(yEntry, yStop)}
            width={width}
            height={Math.max(4, Math.abs(yStop - yEntry))}
            fill="rgba(242,54,69,0.2)"
            stroke={BEAR}
            strokeWidth={0.9}
          />
          <line x1={left} x2={left + width} y1={yEntry} y2={yEntry} stroke="#F5F5F7" strokeWidth={1.2} />
          <rect x={left + 4} y={yEntry - 10} width={88} height={18} rx={3} fill="#111114" stroke="rgba(255,255,255,0.22)" />
          <text
            x={left + 48}
            y={yEntry + 2.5}
            textAnchor="middle"
            fontSize={9.5}
            fontFamily="JetBrains Mono, monospace"
            fontWeight={700}
            fill="#F5F5F7"
          >
            {isLong ? 'LONG' : 'SHORT'} R:R {rr.toFixed(2)}
          </text>
        </g>
      );
    }

    if (d.type === 'measure') {
      const left = Math.min(x1, x2);
      const top = Math.min(y1, y2);
      const w = Math.max(2, Math.abs(x2 - x1));
      const h = Math.max(2, Math.abs(y2 - y1));
      const delta = d.p2.price - d.p1.price;
      const pct = d.p1.price > 0 ? (delta / d.p1.price) * 100 : 0;
      const bars = Math.abs(d.p2.index - d.p1.index);
      const pos = delta >= 0;
      return (
        <g key={d.id} opacity={opacity}>
          <rect
            x={left}
            y={top}
            width={w}
            height={h}
            fill={pos ? 'rgba(8,153,129,0.14)' : 'rgba(242,54,69,0.14)'}
            stroke={pos ? BULL : BEAR}
            strokeWidth={1}
            strokeDasharray="3 3"
          />
          <rect
            x={left + w / 2 - 58}
            y={top + h / 2 - 14}
            width={116}
            height={28}
            rx={4}
            fill={pos ? BULL : BEAR}
          />
          <text
            x={left + w / 2}
            y={top + h / 2 - 2}
            textAnchor="middle"
            fontSize={9.5}
            fontFamily="JetBrains Mono, monospace"
            fontWeight={700}
            fill="#FFFFFF"
          >
            {delta >= 0 ? '+' : ''}{delta.toFixed(2)} ({pct >= 0 ? '+' : ''}{pct.toFixed(2)}%)
          </text>
          <text
            x={left + w / 2}
            y={top + h / 2 + 10}
            textAnchor="middle"
            fontSize={8.5}
            fontFamily="JetBrains Mono, monospace"
            fill="#FFFFFF"
          >
            {bars} bars
          </text>
        </g>
      );
    }

    // Fib Retracement
    const levels = computeFibRetracements(d.p1.price, d.p2.price);
    const leftX = Math.max(0, Math.min(x1, x2));
    const rightX = Math.min(plotW, Math.max(x1, x2, leftX + 70));
    return (
      <g key={d.id} opacity={opacity}>
        {levels.map((lv) => {
          const ly = yForPrice(lv.price);
          const gold = lv.ratio === 0.5 || lv.ratio === 0.618;
          return (
            <g key={lv.label}>
              <line
                x1={leftX}
                x2={rightX}
                y1={ly}
                y2={ly}
                stroke={gold ? '#10b981' : 'rgba(161,161,170,0.45)'}
                strokeWidth={gold ? 1.25 : 1}
                strokeDasharray="3 3"
              />
              <text
                x={leftX + 4}
                y={ly - 3}
                fontSize={9.5}
                fontFamily="JetBrains Mono, monospace"
                fill="var(--text-secondary)"
              >
                {lv.label} ({lv.price.toFixed(2)})
              </text>
            </g>
          );
        })}
      </g>
    );
  };

  // Active overlay indicator pills displayed cleanly below OHLCV legend
  const activeIndicatorPills: Array<{
    key: keyof IndicatorToggles;
    label: string;
    value: string;
    color: string;
  }> = [];
  if (indicators.sma20) {
    const v = sma20[activeIdx];
    activeIndicatorPills.push({ key: 'sma20', label: 'SMA 20', value: v != null ? v.toFixed(2) : '—', color: '#f59e0b' });
  }
  if (indicators.ema20) {
    const v = ema20[activeIdx];
    activeIndicatorPills.push({ key: 'ema20', label: 'EMA 20', value: v != null ? v.toFixed(2) : '—', color: '#10b981' });
  }
  if (indicators.ema50) {
    const v = ema50[activeIdx];
    activeIndicatorPills.push({ key: 'ema50', label: 'EMA 50', value: v != null ? v.toFixed(2) : '—', color: '#38bdf8' });
  }
  if (indicators.vwap) {
    const v = vwap[activeIdx];
    activeIndicatorPills.push({ key: 'vwap', label: 'VWAP', value: v != null ? v.toFixed(2) : '—', color: '#ec4899' });
  }
  if (indicators.bb) {
    const u = bb?.upper[activeIdx];
    activeIndicatorPills.push({ key: 'bb', label: 'BB 20,2', value: u != null ? u.toFixed(2) : '—', color: '#94a3b8' });
  }

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full overflow-hidden select-none bg-[var(--bg-base)] transition-shadow ${
        isFocused ? 'ring-1 ring-inset ring-[#10B981]/60' : ''
      }`}
    >
      {/* Floating TradingView OHLCV Legend (Top-Left, Unobstructed) */}
      <div className="pointer-events-auto absolute top-2 left-3 right-[82px] z-10 space-y-1">
        <div className="pointer-events-none flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono tabular-nums">
          <span className="font-semibold text-[var(--text-primary)] font-sans">
            {ticker} · {timeframe} · {exchange}
          </span>
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#089981]" />
          {activeCandle && (
            <>
              <span><span className="text-[var(--text-muted)]">O </span><span className={activeDelta >= 0 ? 'text-[#089981]' : 'text-[#F23645]'}>{currencySymbol}{activeCandle.open.toFixed(2)}</span></span>
              <span><span className="text-[var(--text-muted)]">H </span><span className={activeDelta >= 0 ? 'text-[#089981]' : 'text-[#F23645]'}>{currencySymbol}{activeCandle.high.toFixed(2)}</span></span>
              <span><span className="text-[var(--text-muted)]">L </span><span className={activeDelta >= 0 ? 'text-[#089981]' : 'text-[#F23645]'}>{currencySymbol}{activeCandle.low.toFixed(2)}</span></span>
              <span><span className="text-[var(--text-muted)]">C </span><span className={activeDelta >= 0 ? 'text-[#089981]' : 'text-[#F23645]'}>{currencySymbol}{activeCandle.close.toFixed(2)}</span></span>
              <span className={activeDelta >= 0 ? 'text-[#089981]' : 'text-[#F23645]'}>
                {activeDelta >= 0 ? '+' : ''}{activeDelta.toFixed(2)} ({activeDeltaPct >= 0 ? '+' : ''}{activeDeltaPct.toFixed(2)}%)
              </span>
              <span className="text-[var(--text-secondary)]">Vol {formatCompactVolume(activeCandle.volume)}</span>
            </>
          )}
          {compareSeries && (
            <span className="text-[#fb923c] font-medium">vs {compareSeries.ticker}</span>
          )}
        </div>

        {/* Active Indicator Pills with Eye Toggle & Remove */}
        {!compact && activeIndicatorPills.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {activeIndicatorPills.map((pill) => {
              const hidden = Boolean(hiddenOverlays[pill.key]);
              return (
                <div
                  key={pill.key}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--bg-surface)]/85 border border-white/[0.08] text-[10px] font-mono tabular-nums ${
                    hidden ? 'opacity-45' : ''
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: pill.color }} />
                  <span className="text-[var(--text-secondary)]">{pill.label}</span>
                  <span style={{ color: pill.color }}>{pill.value}</span>
                  <button
                    type="button"
                    onClick={() => setHiddenOverlays((prev) => ({ ...prev, [pill.key]: !prev[pill.key] }))}
                    className="p-0.5 bg-transparent border-0 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    aria-label={hidden ? `Show ${pill.label}` : `Hide ${pill.label}`}
                  >
                    {hidden ? <EyeOff className="w-2.5 h-2.5" /> : <Eye className="w-2.5 h-2.5" />}
                  </button>
                  {onToggleIndicator && (
                    <button
                      type="button"
                      onClick={() => onToggleIndicator(pill.key)}
                      className="p-0.5 bg-transparent border-0 text-[var(--text-muted)] hover:text-[#F23645] cursor-pointer"
                      aria-label={`Remove ${pill.label}`}
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Optional Quick Buy / Sell Order Buttons */}
        {!compact && showQuickTrade && onQuickOrder && lastCandle && (
          <div className="inline-flex items-center gap-1 pt-0.5 font-mono tabular-nums text-[10px]">
            <button
              type="button"
              onClick={() => onQuickOrder('sell')}
              className="px-2 py-0.5 rounded bg-[#F23645]/90 hover:bg-[#F23645] text-white font-bold border-0 cursor-pointer btn-tactile"
            >
              SELL {currencySymbol}{lastCandle.close.toFixed(2)}
            </button>
            <button
              type="button"
              onClick={() => onQuickOrder('buy')}
              className="px-2 py-0.5 rounded bg-[#089981]/90 hover:bg-[#089981] text-white font-bold border-0 cursor-pointer btn-tactile"
            >
              BUY {currencySymbol}{lastCandle.close.toFixed(2)}
            </button>
          </div>
        )}

        {replayPicking && (
          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#10B981]/20 border border-[#10B981]/50 text-[#10B981] text-[10.5px] font-medium">
            Click any historical candle to start Bar Replay
          </div>
        )}
      </div>

      {/* Draft prompt for 2-click drawings */}
      {draftPoint && (activeTool === 'trendline' || activeTool === 'channel' || activeTool === 'fib' || activeTool === 'measure') && (
        <div className="pointer-events-none absolute bottom-8 left-3 z-10 text-[10.5px] px-2 py-0.5 rounded border border-[#10B981]/40 bg-[#111114] text-[#F5F5F7]">
          Click second point to finish {activeTool} · Esc to cancel
        </div>
      )}

      {/* Non-blocking inline annotation editor */}
      {textDraft && (
        <div
          className="absolute z-20"
          style={{ left: Math.min(textDraft.x, plotW - 180), top: Math.max(44, textDraft.y - 16) }}
        >
          <input
            type="text"
            autoFocus
            value={textDraft.value}
            placeholder="Annotation… (Enter)"
            onChange={(e) => setTextDraft({ ...textDraft, value: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitTextDrawing();
              if (e.key === 'Escape') setTextDraft(null);
            }}
            onBlur={commitTextDrawing}
            className="fs-input text-[11px] py-1 px-2 w-44 shadow-lg border-[#10B981]"
          />
        </div>
      )}

      {/* Resizable Divider above sub-panes */}
      {activeSubPanes.length > 0 && (
        <div
          role="separator"
          aria-orientation="horizontal"
          title="Drag to resize indicator pane"
          onMouseDown={(e) => {
            e.preventDefault();
            setResizingSubPane(true);
          }}
          className="absolute left-0 right-0 h-1.5 z-20 cursor-row-resize hover:bg-[#10B981]/40 transition-colors"
          style={{ top: `${mainH - 3}px`, right: `${RIGHT_AXIS_W}px` }}
        />
      )}

      {/* Bottom-Right Axis Controls: Log | Auto | Reset */}
      <div className="absolute bottom-[3px] right-[4px] z-10 flex items-center gap-0.5">
        <button
          type="button"
          onClick={() => setLogScale((v) => !v)}
          className={`px-1 h-[17px] rounded-[2px] text-[9px] font-mono border-0 cursor-pointer ${
            logScale ? 'bg-[#10B981]/20 text-[#10B981]' : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
          title="Toggle logarithmic price scale"
        >
          Log
        </button>
        <button
          type="button"
          onClick={() => setAutoScale((v) => !v)}
          className={`px-1 h-[17px] rounded-[2px] text-[9px] font-mono border-0 cursor-pointer ${
            autoScale ? 'bg-[#10B981]/20 text-[#10B981]' : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
          title="Toggle auto-scale to visible bars"
        >
          Auto
        </button>
        <button
          type="button"
          onClick={() => {
            setVisibleCount(78);
            setPanOffset(0);
            setLogScale(false);
            setAutoScale(true);
          }}
          className="px-1 h-[17px] rounded-[2px] text-[9px] font-mono border-0 cursor-pointer bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          title="Reset chart zoom and pan"
        >
          R
        </button>
      </div>

      <svg
        ref={svgRef}
        width={size.width}
        height={size.height}
        className={`block w-full h-full ${cursorClass}`}
        onMouseMove={handleMouseMove}
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          panDragRef.current = null;
          setLocalHoverIdx(null);
          onHoverIdxChange?.(null);
          setHoverPrice(null);
        }}
        onWheel={handleWheel}
        role="img"
        aria-label={`${ticker} ${timeframe} ${seriesType} chart`}
      >
        <defs>
          <linearGradient id={`tvArea-${ticker}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={BULL} stopOpacity="0.28" />
            <stop offset="100%" stopColor={BULL} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal Gridlines & Right Price Axis */}
        {priceTicks.map((t, i) => (
          <g key={i}>
            <line x1={0} x2={plotW} y1={t.y} y2={t.y} stroke="var(--chart-grid)" strokeWidth={1} />
            <text
              x={plotW + 8}
              y={t.y + 3.5}
              fontSize={10}
              fontFamily="JetBrains Mono, monospace"
              fill="var(--text-muted)"
            >
              {t.val.toFixed(t.val >= 1000 ? 1 : 2)}
            </text>
          </g>
        ))}

        {/* Vertical Time Gridlines & Axis */}
        {timeTicks.map((t, i) => (
          <g key={i}>
            <line
              x1={t.x}
              x2={t.x}
              y1={pricePlotTop}
              y2={size.height - BOTTOM_AXIS_H}
              stroke="var(--chart-grid)"
              strokeWidth={1}
              strokeDasharray="2 4"
            />
            <text
              x={t.x}
              y={size.height - 7}
              textAnchor="middle"
              fontSize={10}
              fontFamily="JetBrains Mono, monospace"
              fill="var(--text-muted)"
            >
              {t.label}
            </text>
          </g>
        ))}

        {/* Axis Hairline Dividers */}
        <line x1={plotW} x2={plotW} y1={0} y2={size.height - BOTTOM_AXIS_H} stroke="var(--border-subtle)" strokeWidth={1} />
        <line x1={0} x2={size.width} y1={size.height - BOTTOM_AXIS_H} y2={size.height - BOTTOM_AXIS_H} stroke="var(--border-subtle)" strokeWidth={1} />

        {/* Bollinger Bands */}
        {bb && !hiddenOverlays.bb && (
          <>
            <path d={buildPathFromSeries(bb.upper)} fill="none" stroke="rgba(148,163,184,0.45)" strokeWidth={1} strokeDasharray="3 3" />
            <path d={buildPathFromSeries(bb.middle)} fill="none" stroke="rgba(148,163,184,0.68)" strokeWidth={1} />
            <path d={buildPathFromSeries(bb.lower)} fill="none" stroke="rgba(148,163,184,0.45)" strokeWidth={1} strokeDasharray="3 3" />
          </>
        )}

        {/* Volume Histogram */}
        {volH > 0 &&
          visibleCandles.map((c, i) => {
            const x = (i + 0.5) * stepX;
            const barH = Math.max(1.5, (c.volume / maxVol) * volH);
            const up = c.close >= c.open;
            return (
              <rect
                key={`v-${c.index}`}
                x={x - candleW / 2}
                y={mainH - barH}
                width={candleW}
                height={barH}
                fill={up ? 'rgba(8, 153, 129, 0.28)' : 'rgba(242, 54, 69, 0.28)'}
              />
            );
          })}

        {/* Price Series Styles */}
        {(seriesType === 'candles' || seriesType === 'heikin') &&
          visibleCandles.map((c, i) => {
            const x = (i + 0.5) * stepX;
            const up = c.close >= c.open;
            const color = up ? BULL : BEAR;
            const yTop = yForPrice(Math.max(c.open, c.close));
            const yBot = yForPrice(Math.min(c.open, c.close));
            const bodyH = Math.max(1.5, yBot - yTop);
            return (
              <g key={c.index}>
                <line x1={x} x2={x} y1={yForPrice(c.high)} y2={yForPrice(c.low)} stroke={color} strokeWidth={1.1} />
                <rect x={x - candleW / 2} y={yTop} width={candleW} height={bodyH} fill={color} rx={0.4} />
              </g>
            );
          })}

        {seriesType === 'hollow' &&
          visibleCandles.map((c, i) => {
            const x = (i + 0.5) * stepX;
            const up = c.close >= c.open;
            const color = up ? BULL : BEAR;
            const yTop = yForPrice(Math.max(c.open, c.close));
            const yBot = yForPrice(Math.min(c.open, c.close));
            const bodyH = Math.max(2, yBot - yTop);
            return (
              <g key={c.index}>
                <line x1={x} x2={x} y1={yForPrice(c.high)} y2={yForPrice(c.low)} stroke={color} strokeWidth={1.1} />
                <rect
                  x={x - candleW / 2}
                  y={yTop}
                  width={candleW}
                  height={bodyH}
                  fill={up ? 'transparent' : color}
                  stroke={color}
                  strokeWidth={1.15}
                  rx={0.4}
                />
              </g>
            );
          })}

        {seriesType === 'bars' &&
          visibleCandles.map((c, i) => {
            const x = (i + 0.5) * stepX;
            const up = c.close >= c.open;
            const color = up ? BULL : BEAR;
            const half = Math.max(2, candleW * 0.48);
            const yO = yForPrice(c.open);
            const yC = yForPrice(c.close);
            return (
              <g key={c.index}>
                <line x1={x} x2={x} y1={yForPrice(c.high)} y2={yForPrice(c.low)} stroke={color} strokeWidth={1.3} />
                <line x1={x - half} x2={x} y1={yO} y2={yO} stroke={color} strokeWidth={1.3} />
                <line x1={x} x2={x + half} y1={yC} y2={yC} stroke={color} strokeWidth={1.3} />
              </g>
            );
          })}

        {seriesType === 'line' && <path d={closeLinePath} fill="none" stroke={BULL} strokeWidth={2} />}

        {seriesType === 'area' && (
          <>
            <path d={areaPath} fill={`url(#tvArea-${ticker})`} />
            <path d={closeLinePath} fill="none" stroke={BULL} strokeWidth={2} />
          </>
        )}

        {/* Compare Overlay */}
        {compareLinePath && (
          <path d={compareLinePath} fill="none" stroke="#fb923c" strokeWidth={1.75} strokeDasharray="4 2" />
        )}

        {/* Trend Overlays */}
        {indicators.sma20 && !hiddenOverlays.sma20 && (
          <path d={buildPathFromSeries(sma20)} fill="none" stroke="#f59e0b" strokeWidth={1.35} />
        )}
        {indicators.ema20 && !hiddenOverlays.ema20 && (
          <path d={buildPathFromSeries(ema20)} fill="none" stroke="#10b981" strokeWidth={1.35} />
        )}
        {indicators.ema50 && !hiddenOverlays.ema50 && (
          <path d={buildPathFromSeries(ema50)} fill="none" stroke="#38bdf8" strokeWidth={1.35} />
        )}
        {indicators.vwap && !hiddenOverlays.vwap && (
          <path d={buildPathFromSeries(vwap)} fill="none" stroke="#ec4899" strokeWidth={1.35} strokeDasharray="4 2" />
        )}

        {/* Current Price Dashed Line & Right Tag */}
        {lastCandle && (
          <g>
            <line
              x1={0}
              x2={plotW}
              y1={lastPriceY}
              y2={lastPriceY}
              stroke={lastIsUp ? 'rgba(8,153,129,0.55)' : 'rgba(242,54,69,0.55)'}
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            <rect
              x={plotW + 1}
              y={lastPriceY - 10}
              width={RIGHT_AXIS_W - 4}
              height={20}
              rx={3}
              fill={lastIsUp ? BULL : BEAR}
            />
            <text
              x={plotW + RIGHT_AXIS_W / 2 - 1}
              y={lastPriceY + 3.5}
              textAnchor="middle"
              fontSize={10}
              fontFamily="JetBrains Mono, monospace"
              fontWeight={700}
              fill="#FFFFFF"
            >
              {lastCandle.close.toFixed(lastCandle.close >= 1000 ? 1 : 2)}
            </text>
          </g>
        )}

        {/* Paper Trading Open Position Order Lines (Entry / SL / TP) */}
        {openPositions
          .filter((p) => p.ticker === ticker)
          .map((pos) => {
            const mark = lastCandle?.close ?? pos.entryPrice;
            const diff = pos.side === 'buy' ? mark - pos.entryPrice : pos.entryPrice - mark;
            const pnl = diff * pos.qty;
            const pct = pos.entryPrice > 0 ? (diff / pos.entryPrice) * 100 : 0;
            const yE = Math.max(pricePlotTop, Math.min(pricePlotBottom, yForPrice(pos.entryPrice)));
            const isPos = pnl >= 0;
            return (
              <g key={pos.id} pointerEvents="none">
                <line x1={0} x2={plotW} y1={yE} y2={yE} stroke={pos.side === 'buy' ? BULL : BEAR} strokeWidth={1.3} strokeDasharray="5 3" />
                <rect x={8} y={yE - 10} width={178} height={18} rx={3} fill="#0B0B0D" stroke={isPos ? BULL : BEAR} strokeWidth={0.9} />
                <text x={14} y={yE + 2.5} fontSize={9.5} fontFamily="JetBrains Mono, monospace" fontWeight={700} fill={isPos ? BULL : BEAR}>
                  {pos.side.toUpperCase()} {pos.qty} · {pnl >= 0 ? '+' : ''}{currencySymbol}{pnl.toFixed(0)} ({pct >= 0 ? '+' : ''}{pct.toFixed(1)}%)
                </text>
                {pos.stopLoss && (
                  <>
                    <line x1={0} x2={plotW} y1={yForPrice(pos.stopLoss)} y2={yForPrice(pos.stopLoss)} stroke={BEAR} strokeWidth={1} strokeDasharray="3 3" />
                    <text x={plotW - 58} y={yForPrice(pos.stopLoss) - 3} fontSize={8.5} fontFamily="JetBrains Mono, monospace" fill={BEAR}>SL {pos.stopLoss.toFixed(1)}</text>
                  </>
                )}
                {pos.takeProfit && (
                  <>
                    <line x1={0} x2={plotW} y1={yForPrice(pos.takeProfit)} y2={yForPrice(pos.takeProfit)} stroke={BULL} strokeWidth={1} strokeDasharray="3 3" />
                    <text x={plotW - 58} y={yForPrice(pos.takeProfit) - 3} fontSize={8.5} fontFamily="JetBrains Mono, monospace" fill={BULL}>TP {pos.takeProfit.toFixed(1)}</text>
                  </>
                )}
              </g>
            );
          })}

        {/* Replay Cut-Line Highlight */}
        {replayPicking && hoverIdx !== null && hoverIdx >= startIdx && hoverIdx < endIdx && (
          <g pointerEvents="none">
            <rect
              x={xForIndex(hoverIdx)}
              y={pricePlotTop}
              width={Math.max(0, plotW - xForIndex(hoverIdx))}
              height={size.height - BOTTOM_AXIS_H - pricePlotTop}
              fill="rgba(5, 5, 6, 0.52)"
            />
            <line
              x1={xForIndex(hoverIdx)}
              x2={xForIndex(hoverIdx)}
              y1={pricePlotTop}
              y2={size.height - BOTTOM_AXIS_H}
              stroke="#10B981"
              strokeWidth={1.8}
              strokeDasharray="4 2"
            />
          </g>
        )}

        {/* Saved Drawings */}
        {!hideDrawings && drawings.map((d) => renderDrawing(d))}

        {/* In-progress Drawing Preview */}
        {draftPoint &&
          hoverIdx !== null &&
          hoverPrice !== null &&
          (activeTool === 'trendline' || activeTool === 'channel' || activeTool === 'fib' || activeTool === 'measure') &&
          renderDrawing(
            {
              id: 'preview',
              type: activeTool,
              p1: draftPoint,
              p2: { index: hoverIdx, price: hoverPrice },
            },
            true,
          )}

        {/* Crosshair Lines & Both Axis Pills */}
        {hoverIdx !== null && hoverIdx >= startIdx && hoverIdx < endIdx && (
          <g pointerEvents="none">
            <line
              x1={xForIndex(hoverIdx)}
              x2={xForIndex(hoverIdx)}
              y1={pricePlotTop}
              y2={size.height - BOTTOM_AXIS_H}
              stroke="rgba(161,161,170,0.42)"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            {hoverPrice !== null && (
              <>
                <line
                  x1={0}
                  x2={plotW}
                  y1={yForPrice(hoverPrice)}
                  y2={yForPrice(hoverPrice)}
                  stroke="rgba(161,161,170,0.42)"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                <rect
                  x={plotW + 1}
                  y={yForPrice(hoverPrice) - 9}
                  width={RIGHT_AXIS_W - 4}
                  height={18}
                  rx={3}
                  fill="#18181C"
                  stroke="rgba(255,255,255,0.22)"
                />
                <text
                  x={plotW + RIGHT_AXIS_W / 2 - 1}
                  y={yForPrice(hoverPrice) + 3.5}
                  textAnchor="middle"
                  fontSize={10}
                  fontFamily="JetBrains Mono, monospace"
                  fill="#F5F5F7"
                >
                  {hoverPrice.toFixed(hoverPrice >= 1000 ? 1 : 2)}
                </text>
              </>
            )}
            {/* X-axis timestamp pill */}
            {effectiveCandles[hoverIdx] && (
              <>
                <rect
                  x={Math.max(2, Math.min(plotW - 66, xForIndex(hoverIdx) - 32))}
                  y={size.height - BOTTOM_AXIS_H + 2}
                  width={64}
                  height={19}
                  rx={3}
                  fill="#18181C"
                  stroke="rgba(255,255,255,0.22)"
                />
                <text
                  x={Math.max(34, Math.min(plotW - 34, xForIndex(hoverIdx)))}
                  y={size.height - BOTTOM_AXIS_H + 15}
                  textAnchor="middle"
                  fontSize={9.5}
                  fontFamily="JetBrains Mono, monospace"
                  fill="#F5F5F7"
                >
                  {effectiveCandles[hoverIdx].label}
                </text>
              </>
            )}
          </g>
        )}

        {/* Resizable Lower Oscillator Sub-Panes */}
        {activeSubPanes.map((pane, paneIdx) => {
          const top = mainH + paneIdx * subPaneH + 2;
          const bot = mainH + (paneIdx + 1) * subPaneH - 4;
          const h = Math.max(34, bot - top - 12);
          const innerTop = top + 12;

          if (pane === 'rsi14') {
            const yR = (v: number) => innerTop + ((100 - v) / 100) * h;
            let p = '';
            for (let i = startIdx; i < endIdx; i += 1) {
              const v = rsi14[i];
              if (v == null || !Number.isFinite(v)) continue;
              p += `${p ? 'L' : 'M'} ${xForIndex(i).toFixed(1)} ${yR(v).toFixed(1)} `;
            }
            const cur = rsi14[activeIdx];
            return (
              <g key="rsi14">
                <line x1={0} x2={plotW} y1={mainH + paneIdx * subPaneH} y2={mainH + paneIdx * subPaneH} stroke="var(--border-subtle)" />
                <line x1={0} x2={plotW} y1={yR(70)} y2={yR(70)} stroke="rgba(242,54,69,0.35)" strokeDasharray="3 3" />
                <line x1={0} x2={plotW} y1={yR(30)} y2={yR(30)} stroke="rgba(8,153,129,0.35)" strokeDasharray="3 3" />
                <text x={8} y={top + 9} fontSize={9.5} fontFamily="JetBrains Mono, monospace" fill="#a78bfa">
                  RSI (14): {cur != null ? cur.toFixed(1) : '—'}
                </text>
                <text x={plotW + 8} y={yR(70) + 3} fontSize={9} fontFamily="JetBrains Mono, monospace" fill="var(--text-muted)">70</text>
                <text x={plotW + 8} y={yR(30) + 3} fontSize={9} fontFamily="JetBrains Mono, monospace" fill="var(--text-muted)">30</text>
                <path d={p} fill="none" stroke="#a78bfa" strokeWidth={1.35} />
              </g>
            );
          }

          if (pane === 'macd' && macdData) {
            let absMax = 0.01;
            for (let i = startIdx; i < endIdx; i += 1) {
              absMax = Math.max(absMax, Math.abs(macdData.macd[i] ?? 0), Math.abs(macdData.signal[i] ?? 0), Math.abs(macdData.histogram[i] ?? 0));
            }
            const midY = innerTop + h / 2;
            const yM = (v: number) => midY - (v / absMax) * (h * 0.45);
            let pm = '';
            let ps = '';
            for (let i = startIdx; i < endIdx; i += 1) {
              const mv = macdData.macd[i];
              const sv = macdData.signal[i];
              if (mv != null && Number.isFinite(mv)) pm += `${pm ? 'L' : 'M'} ${xForIndex(i).toFixed(1)} ${yM(mv).toFixed(1)} `;
              if (sv != null && Number.isFinite(sv)) ps += `${ps ? 'L' : 'M'} ${xForIndex(i).toFixed(1)} ${yM(sv).toFixed(1)} `;
            }
            const cm = macdData.macd[activeIdx];
            const cs = macdData.signal[activeIdx];
            return (
              <g key="macd">
                <line x1={0} x2={plotW} y1={mainH + paneIdx * subPaneH} y2={mainH + paneIdx * subPaneH} stroke="var(--border-subtle)" />
                <line x1={0} x2={plotW} y1={midY} y2={midY} stroke="rgba(161,161,170,0.22)" />
                <text x={8} y={top + 9} fontSize={9.5} fontFamily="JetBrains Mono, monospace" fill="#38bdf8">
                  MACD (12,26,9): {cm != null ? cm.toFixed(2) : '—'} / {cs != null ? cs.toFixed(2) : '—'}
                </text>
                {visibleCandles.map((c, i) => {
                  const hv = macdData.histogram[c.index];
                  if (hv == null || !Number.isFinite(hv)) return null;
                  const x = (i + 0.5) * stepX;
                  const yv = yM(hv);
                  return (
                    <rect
                      key={`mh-${c.index}`}
                      x={x - candleW * 0.4}
                      y={Math.min(midY, yv)}
                      width={Math.max(1.5, candleW * 0.8)}
                      height={Math.max(1, Math.abs(midY - yv))}
                      fill={hv >= 0 ? 'rgba(8,153,129,0.55)' : 'rgba(242,54,69,0.55)'}
                    />
                  );
                })}
                <path d={pm} fill="none" stroke="#38bdf8" strokeWidth={1.25} />
                <path d={ps} fill="none" stroke="#fb923c" strokeWidth={1.15} />
              </g>
            );
          }

          if (pane === 'stoch' && stochData) {
            const yS = (v: number) => innerTop + ((100 - v) / 100) * h;
            let pk = '';
            let pd = '';
            for (let i = startIdx; i < endIdx; i += 1) {
              const kv = stochData.k[i];
              const dv = stochData.d[i];
              if (kv != null) pk += `${pk ? 'L' : 'M'} ${xForIndex(i).toFixed(1)} ${yS(kv).toFixed(1)} `;
              if (dv != null) pd += `${pd ? 'L' : 'M'} ${xForIndex(i).toFixed(1)} ${yS(dv).toFixed(1)} `;
            }
            return (
              <g key="stoch">
                <line x1={0} x2={plotW} y1={mainH + paneIdx * subPaneH} y2={mainH + paneIdx * subPaneH} stroke="var(--border-subtle)" />
                <line x1={0} x2={plotW} y1={yS(80)} y2={yS(80)} stroke="rgba(242,54,69,0.3)" strokeDasharray="3 3" />
                <line x1={0} x2={plotW} y1={yS(20)} y2={yS(20)} stroke="rgba(8,153,129,0.3)" strokeDasharray="3 3" />
                <text x={8} y={top + 9} fontSize={9.5} fontFamily="JetBrains Mono, monospace" fill="#fb923c">
                  Stoch (14,3): {stochData.k[activeIdx]?.toFixed(1) ?? '—'} / {stochData.d[activeIdx]?.toFixed(1) ?? '—'}
                </text>
                <path d={pk} fill="none" stroke="#fb923c" strokeWidth={1.25} />
                <path d={pd} fill="none" stroke="#38bdf8" strokeWidth={1.1} />
              </g>
            );
          }

          // ATR 14
          let maxAtr = 0.01;
          for (let i = startIdx; i < endIdx; i += 1) {
            if (atr14[i] != null && atr14[i]! > maxAtr) maxAtr = atr14[i]!;
          }
          let pa = '';
          for (let i = startIdx; i < endIdx; i += 1) {
            const v = atr14[i];
            if (v == null) continue;
            const yv = innerTop + (1 - v / maxAtr) * h;
            pa += `${pa ? 'L' : 'M'} ${xForIndex(i).toFixed(1)} ${yv.toFixed(1)} `;
          }
          return (
            <g key="atr14">
              <line x1={0} x2={plotW} y1={mainH + paneIdx * subPaneH} y2={mainH + paneIdx * subPaneH} stroke="var(--border-subtle)" />
              <text x={8} y={top + 9} fontSize={9.5} fontFamily="JetBrains Mono, monospace" fill="#eab308">
                ATR (14): {atr14[activeIdx]?.toFixed(2) ?? '—'}
              </text>
              <path d={pa} fill="none" stroke="#eab308" strokeWidth={1.3} />
            </g>
          );
        })}
      </svg>

      {/* Corporate Event Markers (E & D) along X-axis with Obsidian Popover */}
      {!compact && events.length > 0 && (
        <div
          className="pointer-events-none absolute left-0 right-[74px]"
          style={{ bottom: `${BOTTOM_AXIS_H + 2}px`, height: '22px' }}
        >
          {events
            .filter((ev) => ev.candleIndex >= startIdx && ev.candleIndex < endIdx)
            .map((ev) => {
              const leftPx = xForIndex(ev.candleIndex);
              const isE = ev.kind === 'E';
              const bg = isE ? (ev.beat ? '#089981' : '#F23645') : '#38bdf8';
              const isOpen = hoveredEventId === ev.id;
              return (
                <div
                  key={ev.id}
                  className="pointer-events-auto absolute bottom-0 -translate-x-1/2"
                  style={{ left: `${leftPx}px` }}
                  onMouseEnter={() => setHoveredEventId(ev.id)}
                  onMouseLeave={() => setHoveredEventId((cur) => (cur === ev.id ? null : cur))}
                >
                  <button
                    type="button"
                    aria-label={`${ev.title} (${ev.dateLabel})`}
                    className="w-[18px] h-[18px] rounded-full text-[9.5px] font-mono font-bold text-[#050506] border border-[#050506] flex items-center justify-center cursor-pointer shadow-md btn-tactile"
                    style={{ background: bg }}
                    onClick={() => setHoveredEventId(isOpen ? null : ev.id)}
                  >
                    {ev.kind}
                  </button>
                  {isOpen && (
                    <div
                      className="obsidian-card absolute bottom-6 left-1/2 -translate-x-1/2 z-40 w-60 rounded-lg p-2.5 shadow-2xl text-left"
                      style={{
                        left: leftPx < 130 ? '110px' : leftPx > plotW - 130 ? '-110px' : '50%',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#F5F5F7]">{ev.title}</span>
                        <span className="font-mono text-[9.5px] text-[#71717A]">{ev.dateLabel}</span>
                      </div>
                      <p className="font-mono tabular-nums text-[10.5px] text-[#A1A1AA] mt-1 leading-snug">
                        {ev.summary}
                      </p>
                      {onAskEventGemini && (
                        <button
                          type="button"
                          onClick={() => {
                            setHoveredEventId(null);
                            onAskEventGemini(ev.geminiPrompt);
                          }}
                          className="mt-2 w-full py-1 rounded bg-[#10B981]/15 border border-[#10B981]/35 text-[10px] font-semibold text-[#10B981] hover:bg-[#10B981]/25 cursor-pointer btn-tactile"
                        >
                          Ask Gemini about this quarter →
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
}
