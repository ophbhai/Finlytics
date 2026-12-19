import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  Bell,
  Camera,
  ChevronDown,
  ChevronUp,
  Columns2,
  Crosshair,
  Database,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileSpreadsheet,
  GitCompareArrows,
  Layers,
  List,
  Lock,
  Magnet,
  Minus,
  Pause,
  Play,
  Plus,
  Rewind,
  Ruler,
  Search,
  Send,
  Sparkles,
  Square,
  StepForward,
  Trash2,
  TrendingUp,
  Type,
  Unlock,
  X,
} from 'lucide-react';
import {
  computeDcf,
  computeMarketMultiples,
  formatMultiple,
  formatNumber,
  formatPercent,
  getCurrencySymbol,
  getShortUnitLabel,
  getValue,
} from '../finance/engine.ts';
import { HISTORICAL_YEARS, type Assumptions, type CompanyProfile } from '../finance/types.ts';
import { safeReadJson, safeWriteJson } from '../lib/safeStorage.ts';
import type { AppMode, NavKey } from '../navigation.ts';
import { companyToYearlyFinancials, computeForensicReport } from '../utils/forensicEngine.ts';
import {
  CHART_SERIES_OPTIONS,
  INTRADAY_TIMEFRAMES,
  SIMULATED_INDICES,
  SWING_TIMEFRAMES,
  TIMEFRAMES,
  buildGeminiChartContextPrompt,
  buildSparklinePath,
  computeTechnicalGauge,
  exportCandlesCsv,
  formatCompactVolume,
  generateCorporateEvents,
  generateSimulatedOhlcv,
  type ChartDrawing,
  type ChartSeriesType,
  type ChartTimeframe,
  type DrawingTool,
  type IndexBenchmark,
} from '../utils/chartTerminalMath.ts';
import type { QuoteMap } from '../utils/marketEngine.ts';
import { CopilotPanel, type ChatMessage } from './CopilotPanel.tsx';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { GeminiInvestmentBriefCard } from './GeminiInvestmentBriefCard.tsx';
import type { InvestmentBrief } from './investmentBriefHelpers.ts';
import {
  INITIAL_PAPER_STATE,
  PaperTradingPanel,
  type OrderSide,
  type OrderType,
  type PaperAccountState,
} from './PaperTradingPanel.tsx';
import { ScreenerHeatmapPanel } from './ScreenerHeatmapPanel.tsx';
import { TechnicalsSpeedometerGauge } from './TechnicalsSpeedometerGauge.tsx';
import { ThemeSliderToggle } from './ThemeSliderToggle.tsx';
import {
  TradingViewChartCanvas,
  type HoverDataSnapshot,
  type IndicatorToggles,
} from './TradingViewChartCanvas.tsx';
import { TradingViewIndicatorsModal } from './TradingViewIndicatorsModal.tsx';
import { TradingViewSymbolSearchModal } from './TradingViewSymbolSearchModal.tsx';

interface PriceAlertItem {
  id: string;
  ticker: string;
  condition: 'above' | 'below';
  targetPrice: number;
  active: boolean;
  createdAt: string;
}

type BottomTab =
  | 'fundamentals'
  | 'dcf'
  | 'technicals'
  | 'screener'
  | 'paper'
  | 'alerts'
  | 'outlook';
type RightPanelMode = 'watchlist' | 'gemini' | 'alerts' | 'data' | 'objects';
type WatchSortKey = 'ticker' | 'price' | 'chgPct';

const LS_DRAWINGS_KEY = 'finlytics_tv_drawings_v2';
const LS_ALERTS_KEY = 'finlytics_tv_alerts_v1';
const LS_PAPER_KEY = 'finlytics_tv_paper_v1';

const DEFAULT_INDICATORS: IndicatorToggles = {
  sma20: false,
  ema20: true,
  ema50: false,
  vwap: false,
  bb: false,
  rsi14: false,
  macd: false,
  stoch: false,
  atr14: false,
  volume: true,
};

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="font-mono text-[9.5px] leading-none px-1 py-0.5 rounded border border-white/10 bg-white/5 text-[#A1A1AA]">
      {children}
    </kbd>
  );
}

interface TvTooltipProps {
  label: string;
  shortcut?: string;
  side?: 'bottom' | 'right' | 'left';
  children: ReactNode;
}

function TvTooltip({ label, shortcut, side = 'bottom', children }: TvTooltipProps) {
  const posClass =
    side === 'right'
      ? 'left-full top-1/2 -translate-y-1/2 ml-2'
      : side === 'left'
        ? 'right-full top-1/2 -translate-y-1/2 mr-2'
        : 'top-full left-1/2 -translate-x-1/2 mt-1.5';
  return (
    <span className="relative inline-flex group">
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none absolute ${posClass} z-[80] whitespace-nowrap rounded px-2 py-1 text-[10.5px] font-medium bg-[#18181C] text-[#F5F5F7] border border-white/15 shadow-xl opacity-0 scale-95 group-hover:opacity-100 group-hover:scale-100 transition-all duration-100 inline-flex items-center gap-1.5`}
      >
        <span>{label}</span>
        {shortcut && <Kbd>{shortcut}</Kbd>}
      </span>
    </span>
  );
}

interface TradingViewTerminalProps {
  company: CompanyProfile;
  companies: CompanyProfile[];
  watchlistIds: string[];
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onChangeMode: (nextMode: AppMode) => void;
  onSelectCompany: (id: string) => void;
  onToggleWatchlist: (id: string) => void;
  onUpdateAssumptions: (patch: Partial<Assumptions>) => void;
  onNavigateView: (view: NavKey) => void;
  onOpenResearchMemo: () => void;
  onExitToLanding: () => void;
  searchModalOpen: boolean;
  onSetSearchModalOpen: (open: boolean) => void;
  copilotOpen: boolean;
  onToggleCopilot: (next?: boolean) => void;
  copilotWidth: number;
  onStartResizeCopilot: () => void;
  onResetCopilotWidth: () => void;
  chatMessages: ChatMessage[];
  chatBusy: boolean;
  onAskCopilot: (q: string) => void;
  copilotInputRef: RefObject<HTMLTextAreaElement | null>;
  geminiPulse: boolean;
  scrollTargetMessageId: string | null;
  investmentBrief: InvestmentBrief | null;
  briefLoading: boolean;
  briefError: string | null;
  briefDismissed: boolean;
  onRefreshBrief: () => void;
  onDismissBrief: () => void;
  onShowBrief: () => void;
  onContinueAnalysis: (brief: InvestmentBrief) => void;
  onBackToMarkets?: () => void;
  liveQuotes?: QuoteMap;
  liveFlashIds?: Record<string, 'up' | 'down' | null>;
}

const DRAWING_TOOLS: Array<{ id: DrawingTool; label: string; icon: typeof Crosshair }> = [
  { id: 'crosshair', label: 'Crosshair / Pan', icon: Crosshair },
  { id: 'trendline', label: 'Trend Line', icon: TrendingUp },
  { id: 'hray', label: 'Horizontal Ray', icon: Minus },
  { id: 'channel', label: 'Parallel Channel', icon: Columns2 },
  { id: 'fib', label: 'Fib Retracement', icon: Layers },
  { id: 'longpos', label: 'Long Position (R:R)', icon: ArrowUpRight },
  { id: 'shortpos', label: 'Short Position (R:R)', icon: ArrowDownRight },
  { id: 'measure', label: 'Price Range Ruler', icon: Ruler },
  { id: 'text', label: 'Text Callout', icon: Type },
  { id: 'erase', label: 'Erase Drawing', icon: Eraser },
];

export function TradingViewTerminal({
  company,
  companies,
  watchlistIds,
  theme,
  onToggleTheme,
  onChangeMode,
  onSelectCompany,
  onToggleWatchlist,
  onUpdateAssumptions,
  onNavigateView,
  onExitToLanding,
  searchModalOpen,
  onSetSearchModalOpen,
  chatMessages,
  chatBusy,
  onAskCopilot,
  copilotInputRef,
  geminiPulse,
  scrollTargetMessageId,
  investmentBrief,
  briefLoading,
  briefError,
  onRefreshBrief,
  onDismissBrief,
  onContinueAnalysis,
  onBackToMarkets,
  liveQuotes,
  liveFlashIds,
}: TradingViewTerminalProps) {
  const [timeframe, setTimeframe] = useState<ChartTimeframe>('1D');
  const [secondaryTimeframe, setSecondaryTimeframe] = useState<ChartTimeframe>('1H');
  const [seriesType, setSeriesType] = useState<ChartSeriesType>('candles');
  const [styleMenuOpen, setStyleMenuOpen] = useState(false);
  const [indicatorsModalOpen, setIndicatorsModalOpen] = useState(false);
  const [indicators, setIndicators] = useState<IndicatorToggles>(DEFAULT_INDICATORS);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareCompanyId, setCompareCompanyId] = useState<string | null>(null);
  const [splitLayout, setSplitLayout] = useState<1 | 2>(1);
  const [focusedPane, setFocusedPane] = useState<1 | 2>(1);
  const [splitSecondaryId, setSplitSecondaryId] = useState<string>(() => {
    const alt = companies.find((c) => c.id !== company.id);
    return alt?.id ?? company.id;
  });
  const [syncedHoverIdx, setSyncedHoverIdx] = useState<number | null>(null);
  const [snapshotOpen, setSnapshotOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<IndexBenchmark | null>(null);

  // Bar Replay State
  const [replayPicking, setReplayPicking] = useState(false);
  const [replayCutIdx, setReplayCutIdx] = useState<number | null>(null);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState<0.5 | 1 | 2 | 5>(1);

  // Paper Trading State (localStorage persisted)
  const [showQuickTrade, setShowQuickTrade] = useState(false);
  const [paperAccount, setPaperAccount] = useState<PaperAccountState>(() =>
    safeReadJson<PaperAccountState>(
      LS_PAPER_KEY,
      INITIAL_PAPER_STATE,
      (v): v is PaperAccountState => Boolean(v && typeof v === 'object' && Array.isArray((v as PaperAccountState).positions)),
    ),
  );

  // Subtle live simulated tick deltas + flash map
  const [tickAdjustMap, setTickAdjustMap] = useState<Record<string, number>>({});
  const [flashMap, setFlashMap] = useState<Record<string, 'up' | 'down'>>({});

  // Left Drawing Tools
  const [activeTool, setActiveTool] = useState<DrawingTool>('crosshair');
  const [magnetMode, setMagnetMode] = useState(false);
  const [lockDrawings, setLockDrawings] = useState(false);
  const [hideDrawings, setHideDrawings] = useState(false);

  // Right-Side 2-Layer Pro Dock — OPEN BY DEFAULT (Watchlist)
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [rightPanel, setRightPanel] = useState<RightPanelMode>('watchlist');
  const [rightWidth, setRightWidth] = useState(328);
  const [resizingRight, setResizingRight] = useState(false);
  const [detailsHeightPct, setDetailsHeightPct] = useState(46);
  const [resizingDetails, setResizingDetails] = useState(false);
  const [verdictCollapsed, setVerdictCollapsed] = useState(false);
  const [watchSort, setWatchSort] = useState<{ key: WatchSortKey; dir: 'asc' | 'desc' }>({
    key: 'ticker',
    dir: 'asc',
  });
  const [hoverData, setHoverData] = useState<HoverDataSnapshot | null>(null);

  // Bottom Collapsible & Resizable Dock
  const [bottomOpen, setBottomOpen] = useState(false);
  const [bottomHeight, setBottomHeight] = useState(252);
  const [resizingBottom, setResizingBottom] = useState(false);
  const [bottomTab, setBottomTab] = useState<BottomTab>('fundamentals');

  const [drawingsByTicker, setDrawingsByTicker] = useState<Record<string, ChartDrawing[]>>(() =>
    safeReadJson<Record<string, ChartDrawing[]>>(
      LS_DRAWINGS_KEY,
      {},
      (v): v is Record<string, ChartDrawing[]> => Boolean(v && typeof v === 'object'),
    ),
  );
  const [alerts, setAlerts] = useState<PriceAlertItem[]>(() =>
    safeReadJson<PriceAlertItem[]>(LS_ALERTS_KEY, [], (v): v is PriceAlertItem[] => Array.isArray(v)),
  );
  const [alertCond, setAlertCond] = useState<'above' | 'below'>('above');
  const [alertTarget, setAlertTarget] = useState<string>(() =>
    String(Math.round((company.assumptions.px || 100) * 1.05)),
  );

  const styleMenuRef = useRef<HTMLDivElement | null>(null);
  const cmpMenuRef = useRef<HTMLDivElement | null>(null);
  const snapMenuRef = useRef<HTMLDivElement | null>(null);
  const primarySvgRef = useRef<SVGSVGElement | null>(null);
  const rightPanelRef = useRef<HTMLDivElement | null>(null);

  const activeTicker = activeIndex ? activeIndex.ticker : company.ticker;
  const activeName = activeIndex ? activeIndex.name : company.name;
  const activeExchange = activeIndex
    ? activeIndex.exchange
    : (company.exchange ?? (company.currency.toUpperCase() === 'USD' ? 'NASDAQ' : 'NSE'));
  const activeSector = activeIndex ? activeIndex.sector : (company.sector || 'Equity');
  const activeCurrency: 'INR' | 'USD' = activeIndex
    ? activeIndex.currency
    : (company.currency.toUpperCase() === 'USD' ? 'USD' : 'INR');
  const activeLiveQuote = !activeIndex && liveQuotes ? liveQuotes[company.id] : undefined;
  const activeSpot = activeIndex
    ? activeIndex.spot
    : (activeLiveQuote?.price ?? company.assumptions.px);
  const sym = getCurrencySymbol(activeCurrency);
  const unitShort = getShortUnitLabel(company.unitLabel);

  useEffect(() => {
    setAlertTarget(String(Number(((activeSpot || 100) * 1.05).toFixed(2))));
    if (compareCompanyId === company.id) setCompareCompanyId(null);
    setReplayCutIdx(null);
    setReplayPlaying(false);
    setReplayPicking(false);
  }, [activeSpot, company.id, compareCompanyId]);

  useEffect(() => { safeWriteJson(LS_DRAWINGS_KEY, drawingsByTicker); }, [drawingsByTicker]);
  useEffect(() => { safeWriteJson(LS_ALERTS_KEY, alerts); }, [alerts]);
  useEffect(() => { safeWriteJson(LS_PAPER_KEY, paperAccount); }, [paperAccount]);

  // Subtle live simulated tick flash every 4.2s on 1-2 watchlist tickers
  useEffect(() => {
    if (companies.length === 0) return;
    const interval = window.setInterval(() => {
      const target = companies[Math.floor(Math.random() * companies.length)];
      if (!target) return;
      const stepPct = (Math.random() - 0.49) * 0.0036;
      setTickAdjustMap((prev) => ({
        ...prev,
        [target.ticker]: (prev[target.ticker] ?? 0) + stepPct,
      }));
      setFlashMap((prev) => ({
        ...prev,
        [target.ticker]: stepPct >= 0 ? 'up' : 'down',
      }));
      window.setTimeout(() => {
        setFlashMap((prev) => {
          const next = { ...prev };
          delete next[target.ticker];
          return next;
        });
      }, 680);
    }, 4200);
    return () => window.clearInterval(interval);
  }, [companies]);

  // Close menus on outside click
  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (styleMenuRef.current && !styleMenuRef.current.contains(e.target as Node)) setStyleMenuOpen(false);
      if (cmpMenuRef.current && !cmpMenuRef.current.contains(e.target as Node)) setCompareOpen(false);
      if (snapMenuRef.current && !snapMenuRef.current.contains(e.target as Node)) setSnapshotOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, []);

  // Global keyboard shortcuts: / (Search), W (Watchlist), G (Gemini), M (Mode Switch), Esc
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (e.key === 'Escape') {
        setActiveTool('crosshair');
        setReplayPicking(false);
        setStyleMenuOpen(false);
        setCompareOpen(false);
        setSnapshotOpen(false);
        return;
      }
      if (inField || e.metaKey || e.ctrlKey || e.altKey || searchModalOpen || indicatorsModalOpen) return;
      if (e.key === '/') {
        e.preventDefault();
        onSetSearchModalOpen(true);
      } else if (e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        setRightPanel('watchlist');
        setRightPanelOpen((open) => (rightPanel === 'watchlist' ? !open : true));
      } else if (e.key === 'g' || e.key === 'G') {
        e.preventDefault();
        setRightPanel('gemini');
        setRightPanelOpen((open) => (rightPanel === 'gemini' ? !open : true));
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        onChangeMode('company');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [searchModalOpen, indicatorsModalOpen, onSetSearchModalOpen, rightPanel, onChangeMode]);

  // Resize handlers
  useEffect(() => {
    if (!resizingRight) return;
    const onMove = (e: MouseEvent) => setRightWidth(Math.max(270, Math.min(540, window.innerWidth - 42 - e.clientX)));
    const onUp = () => setResizingRight(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [resizingRight]);

  useEffect(() => {
    if (!resizingDetails) return;
    const onMove = (e: MouseEvent) => {
      const rect = rightPanelRef.current?.getBoundingClientRect();
      if (!rect || rect.height <= 0) return;
      setDetailsHeightPct(Math.max(28, Math.min(68, ((rect.bottom - e.clientY) / rect.height) * 100)));
    };
    const onUp = () => setResizingDetails(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [resizingDetails]);

  useEffect(() => {
    if (!resizingBottom) return;
    const onMove = (e: MouseEvent) => {
      setBottomHeight(Math.max(170, Math.min(460, window.innerHeight - e.clientY)));
      if (!bottomOpen) setBottomOpen(true);
    };
    const onUp = () => setResizingBottom(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [resizingBottom, bottomOpen]);

  const histYears = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const n = Math.max(0, histYears.length - 1);

  const fullCandles = useMemo(
    () => generateSimulatedOhlcv(activeTicker, activeSpot, timeframe, 120),
    [activeTicker, activeSpot, timeframe],
  );
  const dailyCandles = useMemo(
    () => generateSimulatedOhlcv(activeTicker, activeSpot, '1D', 260),
    [activeTicker, activeSpot],
  );

  // Bar Replay Timer
  useEffect(() => {
    if (!replayPlaying || replayCutIdx === null) return;
    const ms = Math.max(120, Math.round(700 / replaySpeed));
    const t = window.setInterval(() => {
      setReplayCutIdx((prev) => {
        if (prev === null || prev >= fullCandles.length - 1) {
          setReplayPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, ms);
    return () => window.clearInterval(t);
  }, [replayPlaying, replayCutIdx, replaySpeed, fullCandles.length]);

  const candles = useMemo(
    () => (replayCutIdx !== null ? fullCandles.slice(0, Math.max(15, replayCutIdx + 1)) : fullCandles),
    [fullCandles, replayCutIdx],
  );

  const lastCandle = candles[candles.length - 1];
  const prevCandle = candles[candles.length - 2] ?? lastCandle;
  const liveSpotPrice = (lastCandle?.close ?? activeSpot) * (1 + (replayCutIdx === null ? (tickAdjustMap[activeTicker] ?? 0) : 0));
  const spotDelta = lastCandle && prevCandle ? liveSpotPrice - prevCandle.close : 0;
  const spotChangePct = prevCandle && prevCandle.close > 0 ? (spotDelta / prevCandle.close) * 100 : 0;
  const isUp = spotDelta >= 0;

  // Gauge + Corporate Event Markers
  const gaugeReport = useMemo(() => computeTechnicalGauge(candles), [candles]);
  const eventMarkers = useMemo(
    () => generateCorporateEvents(activeTicker, fullCandles, sym).filter((ev) => ev.candleIndex < candles.length),
    [activeTicker, fullCandles, sym, candles.length],
  );

  // Day / 52W Range
  const dayLow = lastCandle ? lastCandle.low : activeSpot * 0.99;
  const dayHigh = lastCandle ? lastCandle.high : activeSpot * 1.01;
  const w52Low = useMemo(() => dailyCandles.reduce((m, c) => Math.min(m, c.low), Infinity), [dailyCandles]);
  const w52High = useMemo(() => dailyCandles.reduce((m, c) => Math.max(m, c.high), -Infinity), [dailyCandles]);

  const compareCompany = compareCompanyId ? companies.find((c) => c.id === compareCompanyId) ?? null : null;
  const compareSeries = useMemo(
    () =>
      compareCompany
        ? {
            ticker: compareCompany.ticker,
            candles: generateSimulatedOhlcv(compareCompany.ticker, compareCompany.assumptions.px, timeframe, candles.length),
          }
        : null,
    [compareCompany, timeframe, candles.length],
  );

  const secondaryCompany = companies.find((c) => c.id === splitSecondaryId) ?? companies[1] ?? company;
  const secondaryCandles = useMemo(
    () => generateSimulatedOhlcv(secondaryCompany.ticker, secondaryCompany.assumptions.px, secondaryTimeframe, 120),
    [secondaryCompany.ticker, secondaryCompany.assumptions.px, secondaryTimeframe],
  );

  const activeDrawings = drawingsByTicker[activeTicker] ?? [];
  const updateDrawings = (next: ChartDrawing[]) => setDrawingsByTicker((prev) => ({ ...prev, [activeTicker]: next }));
  const toggleIndicator = (key: keyof IndicatorToggles) => setIndicators((prev) => ({ ...prev, [key]: !prev[key] }));

  const multiples = useMemo(() => computeMarketMultiples(company.inputs, company.assumptions, n), [company.inputs, company.assumptions, n]);
  const dPerp = useMemo(() => computeDcf(company.inputs, company.assumptions, { lastIndex: n, historicalYears: histYears }), [company.inputs, company.assumptions, n, histYears]);
  const dExit = useMemo(() => computeDcf(company.inputs, company.assumptions, { exitMultiple: company.assumptions.xm, lastIndex: n, historicalYears: histYears }), [company.inputs, company.assumptions, n, histYears]);
  const forensic = useMemo(() => {
    const curr = companyToYearlyFinancials(company, n, true);
    const prev = n >= 1 ? companyToYearlyFinancials(company, n - 1, true) : undefined;
    return computeForensicReport(curr, prev, true);
  }, [company, n]);
  const upsidePct = company.assumptions.px > 0 ? (dPerp.px / company.assumptions.px - 1) * 100 : 0;

  // Watchlist grouped rows with inline mini-sparklines + centralized live quotes
  const groupedWatchlist = useMemo(() => {
    const toRow = (c: CompanyProfile) => {
      const lq = liveQuotes?.[c.id];
      const s = generateSimulatedOhlcv(c.ticker, c.assumptions.px, '1D', 20);
      const adj = 1 + (tickAdjustMap[c.ticker] ?? 0);
      const l = s[s.length - 1];
      const p = s[s.length - 2] ?? l;
      const lastPrice = lq ? lq.price : (l?.close ?? c.assumptions.px) * adj;
      const chg = lq ? lq.change : p ? lastPrice - p.close : 0;
      const chgPct = lq ? lq.changePct : p && p.close > 0 ? (chg / p.close) * 100 : 0;
      const sparkPoints = lq ? lq.sparkline : s.slice(-16).map((x) => x.close * adj);
      const sparkPath = buildSparklinePath(sparkPoints, 48, 18);
      return {
        id: c.id,
        ticker: c.ticker,
        name: c.name,
        currency: c.currency,
        price: lastPrice,
        chg,
        chgPct,
        sparkPath,
        isIndex: c.exchange === 'INDEX',
        market: c.market ?? (c.currency.toUpperCase() === 'USD' ? 'US' : 'IN'),
        pinned: watchlistIds.includes(c.id),
      };
    };

    const sortRows = <T extends { ticker: string; price: number; chgPct: number }>(rows: T[]) =>
      [...rows].sort((a, b) => {
        const mult = watchSort.dir === 'asc' ? 1 : -1;
        if (watchSort.key === 'ticker') return a.ticker.localeCompare(b.ticker) * mult;
        if (watchSort.key === 'price') return (a.price - b.price) * mult;
        return (a.chgPct - b.chgPct) * mult;
      });

    const mapped = companies.map(toRow);
    const equityRows = mapped.filter((r) => !r.isIndex);
    const indexCompanies = mapped.filter((r) => r.isIndex);

    const indexRows: Array<{
      idx: IndexBenchmark;
      ticker: string;
      price: number;
      chg: number;
      chgPct: number;
      sparkPath: string;
    }> =
      indexCompanies.length > 0
        ? indexCompanies.map((r) => ({
            idx: {
              id: r.id,
              ticker: r.ticker,
              name: r.name,
              exchange: 'INDEX',
              market: r.currency.toUpperCase() === 'USD' ? 'US' : 'IN',
              sector: 'Benchmark Index',
              currency: r.currency.toUpperCase() === 'USD' ? 'USD' : 'INR',
              spot: r.price,
            },
            ticker: r.ticker,
            price: r.price,
            chg: r.chg,
            chgPct: r.chgPct,
            sparkPath: r.sparkPath,
          }))
        : SIMULATED_INDICES.map((idx) => {
            const s = generateSimulatedOhlcv(idx.ticker, idx.spot, '1D', 20);
            const l = s[s.length - 1];
            const p = s[s.length - 2] ?? l;
            const chg = l && p ? l.close - p.close : 0;
            const chgPct = l && p && p.close > 0 ? (chg / p.close) * 100 : 0;
            const sparkPath = buildSparklinePath(s.slice(-16).map((x) => x.close), 48, 18);
            return { idx, ticker: idx.ticker, price: l?.close ?? idx.spot, chg, chgPct, sparkPath };
          });

    return {
      india: sortRows(equityRows.filter((r) => r.market === 'IN')),
      us: sortRows(equityRows.filter((r) => r.market === 'US')),
      indices: sortRows(indexRows),
    };
  }, [companies, watchlistIds, watchSort, tickAdjustMap, liveQuotes]);

  const toggleSort = (key: WatchSortKey) =>
    setWatchSort((prev) => (prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }));

  const sortChevron = (key: WatchSortKey) =>
    watchSort.key === key ? (watchSort.dir === 'asc' ? '▲' : '▼') : '';

  // Paper Trading Handlers
  const handlePlaceOrder = (order: {
    side: OrderSide;
    type: OrderType;
    qty: number;
    limitPrice?: number;
    stopLoss?: number;
    takeProfit?: number;
  }) => {
    const px = order.type === 'limit' ? (order.limitPrice ?? liveSpotPrice) : liveSpotPrice;
    const cost = px * order.qty;
    if (order.type === 'limit') {
      setPaperAccount((prev) => ({
        ...prev,
        pendingOrders: [
          {
            id: `ord-${Date.now()}`,
            ticker: activeTicker,
            side: order.side,
            qty: order.qty,
            limitPrice: px,
            stopLoss: order.stopLoss,
            takeProfit: order.takeProfit,
            currency: activeCurrency,
            createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
          ...prev.pendingOrders,
        ],
      }));
      return;
    }

    setPaperAccount((prev) => ({
      ...prev,
      cashInr: activeCurrency === 'INR' ? prev.cashInr - (order.side === 'buy' ? cost * 0.2 : 0) : prev.cashInr,
      cashUsd: activeCurrency === 'USD' ? prev.cashUsd - (order.side === 'buy' ? cost * 0.2 : 0) : prev.cashUsd,
      positions: [
        {
          id: `pos-${Date.now()}`,
          ticker: activeTicker,
          side: order.side,
          qty: order.qty,
          entryPrice: Number(px.toFixed(2)),
          stopLoss: order.stopLoss,
          takeProfit: order.takeProfit,
          currency: activeCurrency,
          openedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
        ...prev.positions,
      ],
    }));
  };

  const handleClosePosition = (id: string, exitPrice: number) => {
    setPaperAccount((prev) => {
      const pos = prev.positions.find((p) => p.id === id);
      if (!pos) return prev;
      const diff = pos.side === 'buy' ? exitPrice - pos.entryPrice : pos.entryPrice - exitPrice;
      const pnl = diff * pos.qty;
      const pnlPct = pos.entryPrice > 0 ? (diff / pos.entryPrice) * 100 : 0;
      const marginBack = pos.side === 'buy' ? pos.entryPrice * pos.qty * 0.2 : 0;
      return {
        ...prev,
        cashInr: pos.currency === 'INR' ? prev.cashInr + marginBack + pnl : prev.cashInr,
        cashUsd: pos.currency === 'USD' ? prev.cashUsd + marginBack + pnl : prev.cashUsd,
        positions: prev.positions.filter((p) => p.id !== id),
        history: [
          {
            id: `tr-${Date.now()}`,
            ticker: pos.ticker,
            side: pos.side,
            qty: pos.qty,
            entryPrice: pos.entryPrice,
            exitPrice: Number(exitPrice.toFixed(2)),
            pnl,
            pnlPct,
            currency: pos.currency,
            closedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
          ...prev.history,
        ],
      };
    });
  };

  // Send Chart Setup Context Handoff to Gemini
  const sendChartSetupToGemini = (customPrompt?: string) => {
    setRightPanel('gemini');
    setRightPanelOpen(true);
    if (customPrompt) {
      onAskCopilot(customPrompt);
      return;
    }
    const indParts: string[] = [];
    if (indicators.sma20 && hoverData?.sma20 != null) indParts.push(`SMA20=${hoverData.sma20.toFixed(2)}`);
    if (indicators.ema20 && hoverData?.ema20 != null) indParts.push(`EMA20=${hoverData.ema20.toFixed(2)}`);
    if (indicators.ema50 && hoverData?.ema50 != null) indParts.push(`EMA50=${hoverData.ema50.toFixed(2)}`);
    if (indicators.vwap && hoverData?.vwap != null) indParts.push(`VWAP=${hoverData.vwap.toFixed(2)}`);
    if (indicators.rsi14 && hoverData?.rsi14 != null) indParts.push(`RSI14=${hoverData.rsi14.toFixed(1)}`);
    if (indicators.macd && hoverData?.macd != null) indParts.push(`MACD=${hoverData.macd.toFixed(2)}`);
    const openPos = paperAccount.positions.find((p) => p.ticker === activeTicker);
    const posText = openPos
      ? `${openPos.side.toUpperCase()} ${openPos.qty} @ ${sym}${openPos.entryPrice.toFixed(2)}${openPos.stopLoss ? ` SL ${sym}${openPos.stopLoss}` : ''}${openPos.takeProfit ? ` TP ${sym}${openPos.takeProfit}` : ''}`
      : undefined;
    if (lastCandle) {
      onAskCopilot(
        buildGeminiChartContextPrompt({
          ticker: activeTicker,
          timeframe,
          currencySymbol: sym,
          candle: lastCandle,
          indicatorsSummary: indParts,
          gaugeLabel: `${gaugeReport.label} (Buy ${gaugeReport.buyCount} / Neutral ${gaugeReport.neutralCount} / Sell ${gaugeReport.sellCount})`,
          openPositionText: posText,
        }),
      );
    }
  };

  const activeAlertsCount = alerts.filter((a) => a.ticker === activeTicker && a.active).length;

  const addAlert = () => {
    const num = parseFloat(alertTarget);
    if (!Number.isFinite(num) || num <= 0) return;
    setAlerts((prev) => [
      {
        id: `al-${Date.now()}`,
        ticker: activeTicker,
        condition: alertCond,
        targetPrice: num,
        active: true,
        createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
      ...prev,
    ].slice(0, 40));
  };

  const downloadCsv = () => {
    const csv = exportCandlesCsv(activeTicker, timeframe, candles);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeTicker}_${timeframe}_ohlcv.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setSnapshotOpen(false);
  };

  const downloadPng = () => {
    const svg = primarySvgRef.current;
    if (!svg) return;
    const xml = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = svg.clientWidth * 2 || 1600;
      canvas.height = svg.clientHeight * 2 || 900;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = theme === 'dark' ? '#050506' : '#f7f8fa';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = `${activeTicker}_${timeframe}_chart.png`;
        a.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
    setSnapshotOpen(false);
  };

  const openRightTab = (tab: RightPanelMode) => {
    if (rightPanelOpen && rightPanel === tab) setRightPanelOpen(false);
    else {
      setRightPanel(tab);
      setRightPanelOpen(true);
    }
  };

  const rangePct = (val: number, lo: number, hi: number) =>
    !Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo ? 50 : Math.max(2, Math.min(98, ((val - lo) / (hi - lo)) * 100));

  const activeIndicatorCount = Object.values(indicators).filter(Boolean).length;
  const currentStyleLabel = CHART_SERIES_OPTIONS.find((s) => s.id === seriesType)?.label ?? 'Candles';
  const divYieldPct = (Math.abs(company.ticker.charCodeAt(0) * 7) % 24) / 10;

  return (
    <div
      data-mode="analysis"
      data-theme={theme}
      className="tv-shell flex flex-col h-screen w-screen overflow-hidden bg-[#050506] text-[var(--text-primary)]"
    >
      {/* ══════════════════ ZONE A: TOP HEADER BAR (44px) ══════════════════ */}
      <header className="tv-topbar h-[44px] shrink-0 border-b border-white/[0.08] bg-[#0B0B0D] px-2 flex items-center justify-between gap-1.5 z-40">
        <div className="flex items-center gap-1 min-w-0">
          {onBackToMarkets && (
            <TvTooltip label="Back to Markets Home" side="bottom">
              <button
                type="button"
                onClick={onBackToMarkets}
                aria-label="Back to Markets"
                className="inline-flex items-center gap-1 rounded-[5px] border border-white/10 bg-[#111114] hover:bg-[#18181C] px-2 h-[26px] text-[11px] font-medium text-[#F5F5F7] cursor-pointer shrink-0 btn-tactile"
              >
                <ArrowLeft className="w-3 h-3 text-[#10B981]" />
                <span>Markets</span>
              </button>
            </TvTooltip>
          )}
          <TvTooltip label="Return to Landing" side="bottom">
            <button
              type="button"
              onClick={onExitToLanding}
              aria-label="Return to Landing"
              className="inline-flex items-center justify-center w-7 h-7 rounded bg-transparent border-0 hover:bg-[#18181C] cursor-pointer shrink-0 btn-tactile"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="2" y="2" width="20" height="20" rx="5" fill="rgba(16,185,129,0.14)" stroke="rgba(16,185,129,0.45)" strokeWidth="1.25" />
                <path d="M7 15.5L10.5 11.5L13.5 13.5L17 8.5" stroke="#10B981" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </TvTooltip>

          <TvTooltip label="Switch to Mode 1 — Company Studio" shortcut="M" side="bottom">
            <button
              type="button"
              onClick={() => onChangeMode('company')}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-[5px] border border-white/10 bg-[#111114] px-2 h-[26px] text-[10.5px] font-medium cursor-pointer shrink-0 hover:bg-[#18181C] btn-tactile"
            >
              <span className="text-[var(--text-muted)]">Company</span>
              <span className="text-white/20">|</span>
              <span className="inline-flex items-center gap-1 text-[#10B981] font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                Analyst
              </span>
              <Kbd>M</Kbd>
            </button>
          </TvTooltip>

          <TvTooltip label="Symbol Search" shortcut="⌘K" side="bottom">
            <button
              type="button"
              onClick={() => onSetSearchModalOpen(true)}
              aria-label="Open Symbol Search"
              className="inline-flex items-center gap-1.5 rounded-[5px] border border-white/10 bg-[#111114] hover:bg-[#18181C] px-2 h-[28px] text-[11.5px] cursor-pointer shrink-0 btn-tactile"
            >
              <Search className="w-3.5 h-3.5 text-[#A1A1AA]" />
              <span className="font-mono font-bold text-[var(--text-primary)]">{activeTicker}</span>
              <span className="hidden lg:inline font-mono text-[9.5px] text-[#71717A]">· {activeExchange}</span>
              <span className="hidden xl:inline"><Kbd>⌘K</Kbd></span>
              <ChevronDown className="w-3 h-3 text-[#71717A]" />
            </button>
          </TvTooltip>

          {/* Compare (+) */}
          <div ref={cmpMenuRef} className="relative shrink-0">
            <TvTooltip label="Compare symbol (% scale)" side="bottom">
              <button
                type="button"
                onClick={() => setCompareOpen((v) => !v)}
                aria-label="Compare symbol"
                className={`inline-flex items-center gap-1 px-1.5 h-[26px] rounded-[4px] border cursor-pointer text-[10.5px] font-medium btn-tactile ${
                  compareCompany
                    ? 'border-[#fb923c]/45 bg-[#fb923c]/10 text-[#fb923c]'
                    : 'border-transparent bg-transparent text-[#A1A1AA] hover:text-[var(--text-primary)] hover:bg-[#18181C]'
                }`}
              >
                {compareCompany ? <GitCompareArrows className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              </button>
            </TvTooltip>
            {compareOpen && (
              <div className="obsidian-card absolute left-0 top-full mt-1.5 z-50 w-56 rounded-lg shadow-2xl p-1.5 space-y-0.5 max-h-64 overflow-y-auto">
                <button
                  type="button"
                  onClick={() => { setCompareCompanyId(null); setCompareOpen(false); }}
                  className="w-full text-left px-2 py-1.5 rounded text-[11px] bg-transparent border-0 hover:bg-[#18181C] text-[#A1A1AA] cursor-pointer"
                >
                  Clear Compare Overlay
                </button>
                {companies.filter((c) => c.id !== company.id).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => { setCompareCompanyId(c.id); setCompareOpen(false); }}
                    className={`w-full text-left px-2 py-1.5 rounded text-[11px] bg-transparent border-0 hover:bg-[#18181C] flex items-center justify-between cursor-pointer ${
                      compareCompanyId === c.id ? 'text-[#fb923c] font-semibold' : 'text-[#F5F5F7]'
                    }`}
                  >
                    <span className="font-mono">{c.ticker}</span>
                    <span className="text-[10px] text-[#71717A] truncate ml-2">{c.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Bar Replay Button */}
          <TvTooltip label="Historical Bar Replay Mode" side="bottom">
            <button
              type="button"
              onClick={() => {
                if (replayCutIdx !== null || replayPicking) {
                  setReplayPicking(false);
                  setReplayCutIdx(null);
                  setReplayPlaying(false);
                } else {
                  setReplayPicking(true);
                }
              }}
              className={`hidden sm:inline-flex items-center gap-1 px-2 h-[26px] rounded-[4px] border-0 text-[10.5px] font-medium cursor-pointer btn-tactile ${
                replayPicking || replayCutIdx !== null
                  ? 'bg-[#10B981]/18 text-[#10B981]'
                  : 'bg-transparent text-[#A1A1AA] hover:text-[var(--text-primary)] hover:bg-[#18181C]'
              }`}
            >
              <Rewind className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Replay</span>
            </button>
          </TvTooltip>

          <span className="hidden md:block h-5 w-px bg-white/10 mx-0.5 shrink-0" />

          {/* Intraday | Divider | Swing Timeframes */}
          <div className="hidden md:flex items-center gap-0.5 shrink-0" role="group" aria-label="Intraday timeframes">
            {INTRADAY_TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                className={`px-1.5 h-[25px] rounded-[4px] text-[10.5px] font-mono tabular-nums border-0 cursor-pointer btn-tactile ${
                  timeframe === tf ? 'bg-[#18181C] text-[#10B981] font-semibold' : 'bg-transparent text-[#A1A1AA] hover:text-[var(--text-primary)] hover:bg-[#18181C]/60'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
          <span className="hidden md:block h-4 w-px bg-white/15 mx-0.5 shrink-0" />
          <div className="hidden md:flex items-center gap-0.5 shrink-0" role="group" aria-label="Swing timeframes">
            {SWING_TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                className={`px-1.5 h-[25px] rounded-[4px] text-[10.5px] font-mono tabular-nums border-0 cursor-pointer btn-tactile ${
                  timeframe === tf ? 'bg-[#18181C] text-[#10B981] font-semibold' : 'bg-transparent text-[#A1A1AA] hover:text-[var(--text-primary)] hover:bg-[#18181C]/60'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          <span className="hidden lg:block h-5 w-px bg-white/10 mx-0.5 shrink-0" />

          {/* Chart Style Dropdown */}
          <div ref={styleMenuRef} className="relative hidden lg:block shrink-0">
            <button
              type="button"
              onClick={() => setStyleMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1 px-1.5 h-[25px] rounded-[4px] border-0 bg-transparent hover:bg-[#18181C] text-[10.5px] text-[#A1A1AA] hover:text-[var(--text-primary)] cursor-pointer btn-tactile"
              aria-label="Chart style"
            >
              <span>{currentStyleLabel}</span>
              <ChevronDown className="w-3 h-3" />
            </button>
            {styleMenuOpen && (
              <div className="obsidian-card absolute left-0 top-full mt-1.5 z-50 w-44 rounded-lg shadow-2xl p-1">
                {CHART_SERIES_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => { setSeriesType(opt.id); setStyleMenuOpen(false); }}
                    className={`w-full text-left px-2.5 py-1.5 rounded text-[11px] bg-transparent border-0 cursor-pointer ${
                      seriesType === opt.id ? 'bg-[#18181C] text-[#10B981] font-semibold' : 'text-[#F5F5F7] hover:bg-[#18181C]/70'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* fx Indicators */}
          <button
            type="button"
            onClick={() => setIndicatorsModalOpen(true)}
            className="hidden xl:inline-flex items-center gap-1 px-1.5 h-[25px] rounded-[4px] border-0 bg-transparent hover:bg-[#18181C] text-[10.5px] font-medium text-[#A1A1AA] hover:text-[var(--text-primary)] cursor-pointer shrink-0 btn-tactile"
          >
            <span className="font-serif italic font-semibold text-[#10B981]">fx</span>
            <span>Indicators</span>
            <span className="font-mono text-[9.5px] text-[#71717A]">({activeIndicatorCount})</span>
          </button>

          {/* 1-Chart | 2-Chart Split */}
          <div className="hidden xl:flex items-center gap-0.5 rounded-[4px] border border-white/10 p-0.5 shrink-0">
            <TvTooltip label="Single Chart" side="bottom">
              <button
                type="button"
                onClick={() => setSplitLayout(1)}
                aria-label="Single chart layout"
                className={`w-5 h-5 rounded-[3px] flex items-center justify-center border-0 cursor-pointer ${splitLayout === 1 ? 'bg-[#18181C] text-[#10B981]' : 'bg-transparent text-[#71717A]'}`}
              >
                <Square className="w-3 h-3" />
              </button>
            </TvTooltip>
            <TvTooltip label="2-Chart Split (Synced Crosshair)" side="bottom">
              <button
                type="button"
                onClick={() => setSplitLayout(2)}
                aria-label="Split chart layout"
                className={`w-5 h-5 rounded-[3px] flex items-center justify-center border-0 cursor-pointer ${splitLayout === 2 ? 'bg-[#18181C] text-[#10B981]' : 'bg-transparent text-[#71717A]'}`}
              >
                <Columns2 className="w-3 h-3" />
              </button>
            </TvTooltip>
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1 shrink-0">
          <TvTooltip label="Toggle quick Buy/Sell buttons on chart" side="bottom">
            <button
              type="button"
              onClick={() => setShowQuickTrade((v) => !v)}
              className={`hidden xl:inline-flex items-center px-1.5 h-[25px] rounded-[4px] border text-[10px] font-semibold cursor-pointer btn-tactile ${
                showQuickTrade
                  ? 'border-[#10B981]/45 bg-[#10B981]/15 text-[#10B981]'
                  : 'border-white/10 bg-transparent text-[#A1A1AA] hover:text-[#F5F5F7]'
              }`}
            >
              Trade
            </button>
          </TvTooltip>

          <TvTooltip label="Send Chart Setup to Gemini" side="bottom">
            <button
              type="button"
              onClick={() => sendChartSetupToGemini()}
              aria-label="Send Chart Setup to Gemini"
              className="hidden lg:inline-flex items-center gap-1 px-1.5 h-[25px] rounded-[4px] border border-white/10 bg-transparent hover:bg-[#18181C] text-[10.5px] text-[#A1A1AA] hover:text-[#10B981] cursor-pointer btn-tactile"
            >
              <Send className="w-3 h-3" />
            </button>
          </TvTooltip>

          <TvTooltip label="Price Alerts" side="bottom">
            <button
              type="button"
              onClick={() => { setRightPanel('alerts'); setRightPanelOpen(true); }}
              aria-label="Open price alerts"
              className="inline-flex items-center gap-0.5 px-1.5 h-[25px] rounded-[4px] border-0 bg-transparent hover:bg-[#18181C] text-[10.5px] text-[#A1A1AA] hover:text-[var(--text-primary)] cursor-pointer btn-tactile"
            >
              <Bell className="w-3.5 h-3.5" />
              {activeAlertsCount > 0 && <span className="font-mono text-[9.5px] text-[#10B981]">{activeAlertsCount}</span>}
            </button>
          </TvTooltip>

          <div ref={snapMenuRef} className="relative">
            <TvTooltip label="Snapshot / Export" side="bottom">
              <button
                type="button"
                onClick={() => setSnapshotOpen((v) => !v)}
                aria-label="Snapshot export"
                className="w-6 h-[25px] rounded-[4px] flex items-center justify-center border-0 bg-transparent hover:bg-[#18181C] text-[#A1A1AA] hover:text-[var(--text-primary)] cursor-pointer btn-tactile"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
            </TvTooltip>
            {snapshotOpen && (
              <div className="obsidian-card absolute right-0 top-full mt-1.5 z-50 w-44 rounded-lg shadow-2xl p-1 space-y-0.5">
                <button type="button" onClick={downloadPng} className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-[11px] bg-transparent border-0 text-[#F5F5F7] hover:bg-[#18181C] cursor-pointer">
                  <Download className="w-3.5 h-3.5 text-[#10B981]" /> Save Chart PNG
                </button>
                <button type="button" onClick={downloadCsv} className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-[11px] bg-transparent border-0 text-[#F5F5F7] hover:bg-[#18181C] cursor-pointer">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#38bdf8]" /> Export OHLCV CSV
                </button>
              </div>
            )}
          </div>

          <ThemeSliderToggle theme={theme} onToggle={onToggleTheme} />

          <button
            type="button"
            onClick={() => openRightTab('watchlist')}
            className={`hidden sm:inline-flex items-center gap-1 px-2 h-[25px] rounded-[4px] border text-[10.5px] font-medium cursor-pointer btn-tactile ${
              rightPanelOpen && rightPanel === 'watchlist'
                ? 'border-[#10B981]/45 bg-[#10B981]/12 text-[#10B981]'
                : 'border-white/10 bg-transparent text-[#A1A1AA] hover:bg-[#18181C] hover:text-[#F5F5F7]'
            }`}
          >
            <List className="w-3 h-3" />
            <span>Watch</span>
            <Kbd>W</Kbd>
          </button>

          <button
            type="button"
            onClick={() => openRightTab('gemini')}
            className={`inline-flex items-center gap-1 px-2 h-[25px] rounded-[4px] border text-[10.5px] font-medium cursor-pointer btn-tactile ${
              rightPanelOpen && rightPanel === 'gemini'
                ? 'border-[#10B981]/50 bg-[#10B981]/15 text-[#10B981]'
                : 'border-white/10 bg-transparent text-[#A1A1AA] hover:bg-[#18181C] hover:text-[#F5F5F7]'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] animate-pulse" />
            <Sparkles className="w-3 h-3" />
            <span className="hidden sm:inline">Gemini</span>
            <Kbd>G</Kbd>
          </button>
        </div>
      </header>

      {/* ══════════════════ MAIN WORKSPACE ══════════════════ */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* ZONE B: Left Drawing Tools Rail (46px) */}
        <aside aria-label="Chart drawing tools" className="tv-panel w-[46px] shrink-0 border-r border-white/[0.08] bg-[#0B0B0D] flex flex-col items-center py-2 gap-0.5 z-30">
          {DRAWING_TOOLS.map(({ id, label, icon: Icon }) => {
            const active = activeTool === id;
            return (
              <TvTooltip key={id} label={label} side="right">
                <button
                  type="button"
                  aria-label={label}
                  aria-pressed={active}
                  onClick={() => setActiveTool(id)}
                  className={`w-8 h-8 rounded-[5px] flex items-center justify-center border-0 cursor-pointer btn-tactile ${
                    active ? 'bg-[#18181C] text-[#10B981]' : 'bg-transparent text-[#A1A1AA] hover:text-[#F5F5F7] hover:bg-[#18181C]/70'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </button>
              </TvTooltip>
            );
          })}
          <span className="w-5 h-px bg-white/10 my-1.5" />
          <TvTooltip label={magnetMode ? 'Magnet Mode: ON' : 'Magnet Mode (Snap OHLC)'} side="right">
            <button type="button" aria-label="Toggle magnet mode" aria-pressed={magnetMode} onClick={() => setMagnetMode((v) => !v)} className={`w-8 h-8 rounded-[5px] flex items-center justify-center border-0 cursor-pointer btn-tactile ${magnetMode ? 'bg-[#18181C] text-[#10B981]' : 'bg-transparent text-[#A1A1AA] hover:bg-[#18181C]/70'}`}>
              <Magnet className="w-3.5 h-3.5" />
            </button>
          </TvTooltip>
          <TvTooltip label={lockDrawings ? 'Unlock Drawings' : 'Lock All Drawings'} side="right">
            <button type="button" aria-label="Toggle lock drawings" aria-pressed={lockDrawings} onClick={() => setLockDrawings((v) => !v)} className={`w-8 h-8 rounded-[5px] flex items-center justify-center border-0 cursor-pointer btn-tactile ${lockDrawings ? 'bg-[#18181C] text-[#f59e0b]' : 'bg-transparent text-[#A1A1AA] hover:bg-[#18181C]/70'}`}>
              {lockDrawings ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            </button>
          </TvTooltip>
          <TvTooltip label={hideDrawings ? 'Show All Drawings' : 'Hide All Drawings'} side="right">
            <button type="button" aria-label="Toggle hide drawings" aria-pressed={hideDrawings} onClick={() => setHideDrawings((v) => !v)} className={`w-8 h-8 rounded-[5px] flex items-center justify-center border-0 cursor-pointer btn-tactile ${hideDrawings ? 'bg-[#18181C] text-[#fb923c]' : 'bg-transparent text-[#A1A1AA] hover:bg-[#18181C]/70'}`}>
              {hideDrawings ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </TvTooltip>
          <TvTooltip label={`Clear All Drawings (${activeDrawings.length})`} side="right">
            <button type="button" aria-label="Clear all drawings" disabled={activeDrawings.length === 0} onClick={() => updateDrawings([])} className="w-8 h-8 rounded-[5px] flex items-center justify-center border-0 bg-transparent text-[#A1A1AA] hover:text-[#F23645] hover:bg-[#18181C]/70 cursor-pointer disabled:opacity-25 btn-tactile">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </TvTooltip>
        </aside>

        {/* ZONE C: Center Chart Workspace */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden bg-[#050506]">
          <div className={`flex-1 min-h-0 flex ${splitLayout === 2 ? 'divide-x divide-white/[0.08]' : ''}`}>
            <div className="relative flex-1 min-w-0 min-h-0 overflow-hidden" onMouseDown={() => setFocusedPane(1)}>
              <ErrorBoundary moduleName="Chart Canvas" resetKey={`${activeTicker}-${timeframe}`}>
                <TradingViewChartCanvas
                  ticker={activeTicker}
                  exchange={activeExchange}
                  currencySymbol={sym}
                  timeframe={timeframe}
                  candles={candles}
                  seriesType={seriesType}
                  indicators={indicators}
                  onToggleIndicator={toggleIndicator}
                  activeTool={activeTool}
                  drawings={activeDrawings}
                  onChangeDrawings={updateDrawings}
                  magnetMode={magnetMode}
                  lockDrawings={lockDrawings}
                  hideDrawings={hideDrawings}
                  compareSeries={compareSeries}
                  externalHoverIdx={splitLayout === 2 ? syncedHoverIdx : null}
                  onHoverIdxChange={setSyncedHoverIdx}
                  onHoverData={setHoverData}
                  onSvgReady={(el) => { primarySvgRef.current = el; }}
                  replayPicking={replayPicking}
                  onPickReplayIndex={(idx) => {
                    setReplayPicking(false);
                    setReplayCutIdx(Math.max(15, idx));
                    setReplayPlaying(false);
                  }}
                  showQuickTrade={showQuickTrade}
                  onQuickOrder={(side) => handlePlaceOrder({ side, type: 'market', qty: 10 })}
                  openPositions={paperAccount.positions}
                  events={eventMarkers}
                  onAskEventGemini={(prompt) => sendChartSetupToGemini(prompt)}
                  isFocused={splitLayout === 2 && focusedPane === 1}
                />
              </ErrorBoundary>

              {/* Compact Bottom-Center Bar Replay Playback Bar */}
              {replayCutIdx !== null && (
                <div className="obsidian-card absolute bottom-8 left-1/2 -translate-x-1/2 z-30 rounded-full px-3 py-1.5 flex items-center gap-2 shadow-2xl">
                  <span className="font-mono text-[10px] text-[#10B981] font-semibold">REPLAY</span>
                  <button
                    type="button"
                    onClick={() => setReplayPlaying((p) => !p)}
                    className="w-6 h-6 rounded-full bg-[#10B981]/20 text-[#10B981] border-0 flex items-center justify-center cursor-pointer btn-tactile"
                    aria-label={replayPlaying ? 'Pause replay' : 'Play replay'}
                  >
                    {replayPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReplayCutIdx((p) => (p !== null && p < fullCandles.length - 1 ? p + 1 : p))}
                    className="w-6 h-6 rounded-full bg-[#18181C] text-[#F5F5F7] border-0 flex items-center justify-center cursor-pointer btn-tactile"
                    aria-label="Step forward 1 bar"
                  >
                    <StepForward className="w-3 h-3" />
                  </button>
                  <div className="flex items-center gap-0.5 font-mono text-[10px]">
                    {([0.5, 1, 2, 5] as const).map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => setReplaySpeed(sp)}
                        className={`px-1.5 py-0.5 rounded border-0 cursor-pointer ${
                          replaySpeed === sp ? 'bg-[#10B981] text-[#050506] font-bold' : 'bg-transparent text-[#A1A1AA]'
                        }`}
                      >
                        {sp}x
                      </button>
                    ))}
                  </div>
                  <span className="font-mono text-[10px] text-[#71717A] tabular-nums">
                    {replayCutIdx + 1}/{fullCandles.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => { setReplayCutIdx(null); setReplayPlaying(false); }}
                    className="px-2 py-0.5 rounded-full bg-[#F23645]/15 text-[#F23645] text-[10px] font-semibold border-0 cursor-pointer btn-tactile"
                  >
                    Exit
                  </button>
                </div>
              )}

              <div className="pointer-events-none absolute bottom-1 left-3 z-10 inline-flex items-center gap-1.5 text-[9.5px] text-[#71717A]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#089981]" />
                <span>Delayed / Simulated Feed</span>
              </div>
            </div>

            {splitLayout === 2 && (
              <div className="relative flex-1 min-w-0 min-h-0 overflow-hidden" onMouseDown={() => setFocusedPane(2)}>
                <div className="absolute top-2 right-[80px] z-20 flex items-center gap-1">
                  <select
                    value={secondaryCompany.id}
                    onChange={(e) => setSplitSecondaryId(e.target.value)}
                    aria-label="Secondary split chart symbol"
                    className="bg-[#111114] border border-white/15 rounded px-1.5 py-0.5 text-[10px] font-mono text-[#F5F5F7] outline-none cursor-pointer"
                  >
                    {companies.map((c) => <option key={c.id} value={c.id}>{c.ticker}</option>)}
                  </select>
                  <select
                    value={secondaryTimeframe}
                    onChange={(e) => setSecondaryTimeframe(e.target.value as ChartTimeframe)}
                    aria-label="Secondary split chart timeframe"
                    className="bg-[#111114] border border-white/15 rounded px-1 py-0.5 text-[10px] font-mono text-[#10B981] outline-none cursor-pointer"
                  >
                    {TIMEFRAMES.map((tf) => <option key={tf} value={tf}>{tf}</option>)}
                  </select>
                </div>
                <TradingViewChartCanvas
                  ticker={secondaryCompany.ticker}
                  exchange={secondaryCompany.exchange ?? 'EQ'}
                  currencySymbol={getCurrencySymbol(secondaryCompany.currency)}
                  timeframe={secondaryTimeframe}
                  candles={secondaryCandles}
                  seriesType={seriesType}
                  indicators={indicators}
                  activeTool="crosshair"
                  drawings={[]}
                  onChangeDrawings={() => undefined}
                  externalHoverIdx={syncedHoverIdx}
                  onHoverIdxChange={setSyncedHoverIdx}
                  isFocused={focusedPane === 2}
                  compact
                />
              </div>
            )}
          </div>

          {/* Collapsible & Resizable Bottom Dock */}
          <section
            aria-label="Bottom research dock"
            className="tv-panel border-t border-white/[0.08] bg-[#0B0B0D] shrink-0 flex flex-col transition-[height] duration-150"
            style={{ height: bottomOpen ? `${bottomHeight}px` : '34px' }}
          >
            <div className="relative h-[34px] shrink-0 px-3 flex items-center justify-between gap-2 border-b border-white/[0.06]">
              <div
                role="separator"
                aria-orientation="horizontal"
                aria-label="Drag to resize bottom dock"
                onMouseDown={(e) => { e.preventDefault(); setResizingBottom(true); }}
                className="hidden md:flex absolute left-1/2 -translate-x-1/2 top-0 h-2.5 w-20 items-center justify-center cursor-row-resize group"
              >
                <span className="w-10 h-0.5 rounded-full bg-white/20 group-hover:bg-[#10B981] transition-colors" />
              </div>

              <div className="flex items-center gap-1 overflow-x-auto" role="tablist" aria-label="Bottom dock tabs">
                {(
                  [
                    ['fundamentals', 'Fundamentals'],
                    ['dcf', 'DCF Model'],
                    ['technicals', 'Technicals'],
                    ['screener', 'Screener'],
                    ['paper', `Paper Trading${paperAccount.positions.length ? ` (${paperAccount.positions.length})` : ''}`],
                    ['alerts', `Alerts Log${activeAlertsCount ? ` (${activeAlertsCount})` : ''}`],
                    ['outlook', 'AI Outlook'],
                  ] as const
                ).map(([id, lbl]) => {
                  const active = bottomOpen && bottomTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        if (bottomOpen && bottomTab === id) setBottomOpen(false);
                        else { setBottomTab(id); setBottomOpen(true); }
                      }}
                      className={`px-2.5 h-[26px] rounded-[4px] text-[10.5px] font-medium whitespace-nowrap border-0 cursor-pointer btn-tactile ${
                        active ? 'bg-[#18181C] text-[#10B981]' : 'bg-transparent text-[#A1A1AA] hover:text-[#F5F5F7] hover:bg-[#18181C]/60'
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button type="button" onClick={() => onNavigateView('st')} className="hidden xl:inline bg-transparent border-0 text-[10.5px] text-[#71717A] hover:text-[#F5F5F7] cursor-pointer">Statements</button>
                <button type="button" onClick={() => onNavigateView('ratios')} className="hidden xl:inline bg-transparent border-0 text-[10.5px] text-[#71717A] hover:text-[#F5F5F7] cursor-pointer">Forensics</button>
                <button
                  type="button"
                  onClick={() => setBottomOpen((v) => !v)}
                  className="w-6 h-6 rounded flex items-center justify-center bg-transparent border-0 text-[#A1A1AA] hover:text-[#F5F5F7] hover:bg-[#18181C] cursor-pointer btn-tactile"
                  aria-label={bottomOpen ? 'Collapse bottom dock' : 'Expand bottom dock'}
                >
                  {bottomOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {bottomOpen && (
              <div className="flex-1 min-h-0 overflow-auto px-4 py-2.5 text-xs">
                {bottomTab === 'fundamentals' && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 font-mono tabular-nums text-[11.5px]">
                      <div><span className="text-[#71717A] mr-1.5 font-sans">Mkt Cap</span><span className="font-semibold">{getCurrencySymbol(company.currency)}{formatNumber(multiples.marketCap, company.currency)} {unitShort}</span></div>
                      <div><span className="text-[#71717A] mr-1.5 font-sans">P/E</span><span className="font-semibold">{formatMultiple(multiples.peRatio)}</span></div>
                      <div><span className="text-[#71717A] mr-1.5 font-sans">EV/EBITDA</span><span className="font-semibold">{formatMultiple(multiples.evToEbitda)}</span></div>
                      <div><span className="text-[#71717A] mr-1.5 font-sans">P/B</span><span className="font-semibold">{formatMultiple(multiples.pbRatio)}</span></div>
                      <div><span className="text-[#71717A] mr-1.5 font-sans">ROE</span><span className="font-semibold">{formatPercent(getValue(company.inputs, 'roe', n) * 100)}</span></div>
                      <div><span className="text-[#71717A] mr-1.5 font-sans">F-Score</span><span className="font-semibold text-[#10B981]">{forensic.piotroskiFScore}/9</span></div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="fs-table num text-[11px] font-mono tabular-nums">
                        <thead>
                          <tr>
                            <th className="font-sans">Metric ({getCurrencySymbol(company.currency)} {unitShort})</th>
                            {histYears.map((y) => <th key={y}>{y}</th>)}
                          </tr>
                        </thead>
                        <tbody>
                          {([['Revenue', 'rev', false], ['EBITDA', 'ebitda', false], ['EBITDA Margin', 'ebitdam', true], ['Net Profit (PAT)', 'pat', false], ['Free Cash Flow', 'fcf', false]] as const).map(([lbl, id, isPct]) => (
                            <tr key={id}>
                              <td className="font-sans">{lbl}</td>
                              {histYears.map((_, i) => <td key={i}>{isPct ? formatPercent(getValue(company.inputs, id, i) * 100) : formatNumber(getValue(company.inputs, id, i), company.currency)}</td>)}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {bottomTab === 'dcf' && (
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                    <div className="md:col-span-5 space-y-2">
                      <label className="flex items-center justify-between gap-3"><span className="text-[#A1A1AA] w-28">WACC %</span><input type="range" min={5} max={20} step={0.5} value={company.assumptions.w} onChange={(e) => onUpdateAssumptions({ w: Number(e.target.value) })} className="flex-1 accent-[#10B981]" /><span className="font-mono tabular-nums w-12 text-right font-semibold">{company.assumptions.w.toFixed(1)}%</span></label>
                      <label className="flex items-center justify-between gap-3"><span className="text-[#A1A1AA] w-28">Term. Growth %</span><input type="range" min={0} max={8} step={0.25} value={company.assumptions.tg} onChange={(e) => onUpdateAssumptions({ tg: Number(e.target.value) })} className="flex-1 accent-[#10B981]" /><span className="font-mono tabular-nums w-12 text-right font-semibold">{company.assumptions.tg.toFixed(2)}%</span></label>
                      <label className="flex items-center justify-between gap-3"><span className="text-[#A1A1AA] w-28">Exit EV/EBITDA</span><input type="range" min={5} max={30} step={0.5} value={company.assumptions.xm} onChange={(e) => onUpdateAssumptions({ xm: Number(e.target.value) })} className="flex-1 accent-[#10B981]" /><span className="font-mono tabular-nums w-12 text-right font-semibold">{company.assumptions.xm.toFixed(1)}x</span></label>
                    </div>
                    <div className="md:col-span-7 grid grid-cols-3 gap-3 font-mono tabular-nums">
                      <div className="obsidian-card rounded-md p-3"><div className="text-[10px] uppercase text-[#71717A] font-sans">Perpetuity Fair Value</div><div className="text-[16px] font-semibold mt-0.5">{getCurrencySymbol(company.currency)}{formatNumber(dPerp.px, company.currency)}</div><div className={`text-[11px] font-medium ${upsidePct >= 0 ? 'text-[#089981]' : 'text-[#F23645]'}`}>{upsidePct >= 0 ? '+' : ''}{upsidePct.toFixed(1)}% vs CMP</div></div>
                      <div className="obsidian-card rounded-md p-3"><div className="text-[10px] uppercase text-[#71717A] font-sans">Exit Multiple Value</div><div className="text-[16px] font-semibold mt-0.5">{getCurrencySymbol(company.currency)}{formatNumber(dExit.px, company.currency)}</div><div className="text-[11px] text-[#71717A]">EV {getCurrencySymbol(company.currency)}{formatNumber(dExit.ev, company.currency)}</div></div>
                      <div className="obsidian-card rounded-md p-3"><div className="text-[10px] uppercase text-[#71717A] font-sans">Enterprise Value</div><div className="text-[16px] font-semibold mt-0.5">{getCurrencySymbol(company.currency)}{formatNumber(dPerp.ev, company.currency)}</div><div className="text-[11px] text-[#71717A]">Net Debt {getCurrencySymbol(company.currency)}{formatNumber(dPerp.nd, company.currency)}</div></div>
                    </div>
                  </div>
                )}

                {bottomTab === 'technicals' && (
                  <div className="max-w-3xl">
                    <TechnicalsSpeedometerGauge report={gaugeReport} defaultExpanded />
                  </div>
                )}

                {bottomTab === 'screener' && (
                  <ScreenerHeatmapPanel
                    companies={companies}
                    activeCompanyId={company.id}
                    onSelectCompany={(id) => {
                      setActiveIndex(null);
                      onSelectCompany(id);
                    }}
                  />
                )}

                {bottomTab === 'paper' && (
                  <PaperTradingPanel
                    ticker={activeTicker}
                    currency={activeCurrency}
                    currencySymbol={sym}
                    spotPrice={liveSpotPrice}
                    account={paperAccount}
                    onPlaceOrder={handlePlaceOrder}
                    onClosePosition={handleClosePosition}
                    onCancelOrder={(id) => setPaperAccount((p) => ({ ...p, pendingOrders: p.pendingOrders.filter((o) => o.id !== id) }))}
                    onResetAccount={() => setPaperAccount(INITIAL_PAPER_STATE)}
                  />
                )}

                {bottomTab === 'alerts' && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Bell className="w-3.5 h-3.5 text-[#10B981]" />
                      <span className="font-semibold">{activeTicker} Price Alert</span>
                      <select value={alertCond} onChange={(e) => setAlertCond(e.target.value as 'above' | 'below')} className="fs-input text-[11px] py-0.5 px-2">
                        <option value="above">Crosses Above</option>
                        <option value="below">Crosses Below</option>
                      </select>
                      <input type="number" step="any" value={alertTarget} onChange={(e) => setAlertTarget(e.target.value)} className="fs-input font-mono text-[11px] py-0.5 px-2 w-28" />
                      <button type="button" onClick={addAlert} className="btn pri text-[11px] py-0.5 px-2.5 inline-flex items-center gap-1 btn-tactile"><Plus className="w-3 h-3" /> Add</button>
                    </div>
                    {alerts.length === 0 ? (
                      <div className="py-6 flex flex-col items-center justify-center text-[#71717A] gap-1">
                        <Bell className="w-4 h-4 opacity-50" />
                        <span className="text-[11px]">No price alerts configured yet for {activeTicker}.</span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                        {alerts.map((al) => (
                          <div key={al.id} className="obsidian-card flex items-center justify-between gap-2 rounded px-2.5 py-1.5 font-mono tabular-nums text-[11px]">
                            <span><strong className="text-[#F5F5F7]">{al.ticker}</strong> <span className="text-[#71717A]">{al.condition}</span> {al.targetPrice}</span>
                            <button type="button" onClick={() => setAlerts((p) => p.filter((x) => x.id !== al.id))} className="bg-transparent border-0 text-[#71717A] hover:text-[#F23645] cursor-pointer"><X className="w-3 h-3" /></button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {bottomTab === 'outlook' &&
                  (briefLoading ? (
                    <div className="space-y-2 max-w-xl">
                      <div className="skeleton-obsidian h-5 w-48 rounded" />
                      <div className="skeleton-obsidian h-16 w-full rounded" />
                    </div>
                  ) : (
                    <GeminiInvestmentBriefCard
                      companyName={company.name}
                      ticker={company.ticker}
                      brief={investmentBrief}
                      loading={briefLoading}
                      error={briefError}
                      onRefresh={onRefreshBrief}
                      onDismiss={onDismissBrief}
                      onContinueAnalysis={(b) => { onContinueAnalysis(b); setRightPanel('gemini'); setRightPanelOpen(true); }}
                    />
                  ))}
              </div>
            )}
          </section>
        </div>

        {/* ZONE D1: Expandable Right Pro Dock (Default Open = Watchlist) */}
        {rightPanelOpen && (
          <div className="flex shrink-0 min-h-0 h-full">
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize right dock"
              onMouseDown={(e) => { e.preventDefault(); setResizingRight(true); }}
              onDoubleClick={() => setRightWidth(328)}
              className="hidden lg:block w-1 shrink-0 cursor-col-resize hover:bg-[#10B981]/45 transition-colors bg-transparent"
            />
            <aside ref={rightPanelRef} className="tv-dock border-l border-white/[0.08] bg-[#0B0B0D] flex flex-col min-h-0 h-full shrink-0" style={{ width: `${rightWidth}px` }}>
              <div className="h-[34px] shrink-0 border-b border-white/[0.08] px-2 flex items-center justify-between">
                {rightPanel === 'watchlist' || rightPanel === 'gemini' ? (
                  <div className="flex items-center gap-1" role="tablist" aria-label="Right dock tabs">
                    <button type="button" role="tab" aria-selected={rightPanel === 'watchlist'} onClick={() => setRightPanel('watchlist')} className={`px-2.5 h-[24px] rounded-[4px] text-[11px] font-medium border-0 cursor-pointer inline-flex items-center gap-1 btn-tactile ${rightPanel === 'watchlist' ? 'bg-[#18181C] text-[#10B981]' : 'bg-transparent text-[#A1A1AA] hover:text-[#F5F5F7]'}`}>
                      <List className="w-3 h-3" /> Watchlist
                    </button>
                    <button type="button" role="tab" aria-selected={rightPanel === 'gemini'} onClick={() => setRightPanel('gemini')} className={`px-2.5 h-[24px] rounded-[4px] text-[11px] font-medium border-0 cursor-pointer inline-flex items-center gap-1 btn-tactile ${rightPanel === 'gemini' ? 'bg-[#18181C] text-[#10B981]' : 'bg-transparent text-[#A1A1AA] hover:text-[#F5F5F7]'}`}>
                      <Sparkles className="w-3 h-3" /> Gemini
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA] px-1">
                    {rightPanel === 'alerts' ? 'Price Alerts' : rightPanel === 'data' ? 'Data Window' : 'Object Tree'}
                  </span>
                )}
                <div className="flex items-center gap-1">
                  {rightPanel === 'watchlist' && (
                    <TvTooltip label="Add symbol" side="left">
                      <button type="button" onClick={() => onSetSearchModalOpen(true)} aria-label="Add symbol to watchlist" className="w-6 h-6 rounded flex items-center justify-center bg-transparent border-0 text-[#A1A1AA] hover:text-[#10B981] hover:bg-[#18181C] cursor-pointer btn-tactile">
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </TvTooltip>
                  )}
                  <button type="button" onClick={() => setRightPanelOpen(false)} aria-label="Collapse right dock" className="w-6 h-6 rounded flex items-center justify-center bg-transparent border-0 text-[#71717A] hover:text-[#F5F5F7] hover:bg-[#18181C] cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* WATCHLIST + INLINE MINI-SPARKLINES + SYMBOL DETAILS CARD */}
              {rightPanel === 'watchlist' && (
                <div className="flex-1 min-h-0 flex flex-col">
                  <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                    <div className="px-2 py-1.5 border-b border-white/[0.06] grid grid-cols-[1.15fr_50px_0.8fr_0.7fr] items-center text-[9.5px] uppercase tracking-wider text-[#71717A]">
                      <button type="button" onClick={() => toggleSort('ticker')} className="text-left bg-transparent border-0 p-0 text-inherit cursor-pointer">Symbol {sortChevron('ticker')}</button>
                      <span className="text-center">7D</span>
                      <button type="button" onClick={() => toggleSort('price')} className="text-right bg-transparent border-0 p-0 text-inherit cursor-pointer">Last {sortChevron('price')}</button>
                      <button type="button" onClick={() => toggleSort('chgPct')} className="text-right bg-transparent border-0 p-0 text-inherit cursor-pointer">Chg% {sortChevron('chgPct')}</button>
                    </div>

                    <div className="flex-1 overflow-y-auto text-[10.5px] font-mono tabular-nums">
                      {(['india', 'us'] as const).map((groupKey) => {
                        const rows = groupedWatchlist[groupKey];
                        if (rows.length === 0) return null;
                        return (
                          <div key={groupKey}>
                            <div className="px-2.5 py-1 text-[9px] font-sans font-semibold tracking-wider text-[#71717A] bg-[#050506]/60 border-b border-white/[0.05]">
                              {groupKey === 'india' ? 'INDIA · NSE' : 'US · NASDAQ/NYSE'}
                            </div>
                            {rows.map((r) => {
                              const active = !activeIndex && r.id === company.id;
                              const up = r.chg >= 0;
                              const flash = liveFlashIds?.[r.id] ?? flashMap[r.ticker];
                              return (
                                <div
                                  key={r.id}
                                  onClick={() => { setActiveIndex(null); onSelectCompany(r.id); }}
                                  className={`group px-2 py-1.5 grid grid-cols-[1.15fr_50px_0.8fr_0.7fr] items-center cursor-pointer border-b border-white/[0.04] transition-colors ${
                                    active ? 'bg-[#18181C]' : 'hover:bg-white/[0.03]'
                                  } ${flash === 'up' ? 'flash-up' : flash === 'down' ? 'flash-down' : ''}`}
                                >
                                  <div className="flex items-center gap-1 min-w-0">
                                    <span className={`font-semibold truncate ${active ? 'text-[#10B981]' : 'text-[#F5F5F7]'}`}>{r.ticker}</span>
                                    {r.pinned && (
                                      <button
                                        type="button"
                                        onClick={(e) => { e.stopPropagation(); onToggleWatchlist(r.id); }}
                                        aria-label={`Remove ${r.ticker}`}
                                        className="opacity-0 group-hover:opacity-100 bg-transparent border-0 p-0 text-[#71717A] hover:text-[#F23645] cursor-pointer"
                                      >
                                        <X className="w-2.5 h-2.5" />
                                      </button>
                                    )}
                                  </div>
                                  <svg width="48" height="18" viewBox="0 0 48 18" className="mx-auto overflow-visible">
                                    <path d={r.sparkPath} fill="none" stroke={up ? '#089981' : '#F23645'} strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
                                  </svg>
                                  <span className="text-right text-[#F5F5F7]">{formatNumber(r.price, r.currency)}</span>
                                  <span className={`text-right font-semibold ${up ? 'text-[#089981]' : 'text-[#F23645]'}`}>
                                    {up ? '+' : ''}{r.chgPct.toFixed(2)}%
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })}

                      <div className="px-2.5 py-1 text-[9px] font-sans font-semibold tracking-wider text-[#71717A] bg-[#050506]/60 border-b border-white/[0.05]">
                        INDICES
                      </div>
                      {groupedWatchlist.indices.map((r) => {
                        const active = activeIndex?.id === r.idx.id;
                        const up = r.chg >= 0;
                        return (
                          <div
                            key={r.idx.id}
                            onClick={() => setActiveIndex(r.idx)}
                            className={`px-2 py-1.5 grid grid-cols-[1.15fr_50px_0.8fr_0.7fr] items-center cursor-pointer border-b border-white/[0.04] transition-colors ${
                              active ? 'bg-[#18181C]' : 'hover:bg-white/[0.03]'
                            }`}
                          >
                            <span className={`font-semibold truncate ${active ? 'text-[#10B981]' : 'text-[#F5F5F7]'}`}>{r.ticker}</span>
                            <svg width="48" height="18" viewBox="0 0 48 18" className="mx-auto overflow-visible">
                              <path d={r.sparkPath} fill="none" stroke={up ? '#089981' : '#F23645'} strokeWidth="1.35" />
                            </svg>
                            <span className="text-right text-[#F5F5F7]">{r.price.toLocaleString('en-US', { maximumFractionDigits: 1 })}</span>
                            <span className={`text-right font-semibold ${up ? 'text-[#089981]' : 'text-[#F23645]'}`}>{up ? '+' : ''}{r.chgPct.toFixed(2)}%</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Resize Divider */}
                  <div
                    role="separator"
                    aria-orientation="horizontal"
                    aria-label="Resize symbol details"
                    onMouseDown={(e) => { e.preventDefault(); setResizingDetails(true); }}
                    className="h-1.5 shrink-0 border-y border-white/[0.08] bg-[#050506] cursor-row-resize flex items-center justify-center hover:bg-[#10B981]/30"
                  >
                    <span className="w-8 h-0.5 rounded-full bg-white/20" />
                  </div>

                  {/* Symbol Details Card + Technicals Speedometer Gauge + Open in Gemini */}
                  <div className="overflow-y-auto px-3 py-2.5 space-y-2.5 shrink-0" style={{ height: `${detailsHeightPct}%` }}>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[13px] font-bold text-[#F5F5F7]">{activeTicker}</span>
                        <span className="text-[9.5px] font-mono px-1.5 py-0.2 rounded bg-[#111114] border border-white/10 text-[#A1A1AA]">{activeExchange}</span>
                        <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-[#111114] border border-white/10 text-[#71717A] truncate">{activeSector}</span>
                      </div>
                      <div className="text-[11px] text-[#A1A1AA] truncate mt-0.5">{activeName}</div>
                    </div>

                    <div className={`font-mono tabular-nums rounded px-1 -mx-1 ${flashMap[activeTicker] === 'up' ? 'flash-up' : flashMap[activeTicker] === 'down' ? 'flash-down' : ''}`}>
                      <div className="text-[21px] font-bold leading-none text-[#F5F5F7]">
                        {sym}{formatNumber(liveSpotPrice, activeCurrency)}
                      </div>
                      <div className={`text-[11px] font-medium mt-1 ${isUp ? 'text-[#089981]' : 'text-[#F23645]'}`}>
                        {isUp ? '+' : ''}{spotDelta.toFixed(2)} ({isUp ? '+' : ''}{spotChangePct.toFixed(2)}%)
                        <span className="text-[#71717A] font-sans text-[10px] ml-1.5">Simulated</span>
                      </div>
                    </div>

                    {/* Day's & 52W Range Bars with Glowing Pointer Dot */}
                    <div className="space-y-1.5 text-[9.5px] font-mono tabular-nums">
                      <div>
                        <div className="flex justify-between text-[#71717A] mb-0.5">
                          <span>{sym}{dayLow.toFixed(1)}</span>
                          <span className="font-sans uppercase tracking-wider text-[8.5px]">Day&apos;s Range</span>
                          <span>{sym}{dayHigh.toFixed(1)}</span>
                        </div>
                        <div className="relative h-1.5 rounded-full bg-[#18181C]">
                          <div className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-[#F5F5F7] border-2 border-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.7)]" style={{ left: `calc(${rangePct(liveSpotPrice, dayLow, dayHigh)}% - 5px)` }} />
                        </div>
                      </div>
                      <div>
                        <div className="flex justify-between text-[#71717A] mb-0.5">
                          <span>{sym}{w52Low.toFixed(1)}</span>
                          <span className="font-sans uppercase tracking-wider text-[8.5px]">52W Range</span>
                          <span>{sym}{w52High.toFixed(1)}</span>
                        </div>
                        <div className="relative h-1.5 rounded-full bg-[#18181C]">
                          <div className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-[#F5F5F7] border-2 border-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.8)]" style={{ left: `calc(${rangePct(liveSpotPrice, w52Low, w52High)}% - 5px)` }} />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-x-3 gap-y-1 pt-1.5 border-t border-white/[0.06] text-[10px]">
                      <div className="flex justify-between"><span className="text-[#71717A]">Mkt Cap</span><span className="font-mono tabular-nums font-medium">{activeIndex ? 'Index' : `${sym}${formatNumber(multiples.marketCap, company.currency)}`}</span></div>
                      <div className="flex justify-between"><span className="text-[#71717A]">P/E</span><span className="font-mono tabular-nums font-medium">{activeIndex ? '—' : formatMultiple(multiples.peRatio)}</span></div>
                      <div className="flex justify-between"><span className="text-[#71717A]">EV/EBITDA</span><span className="font-mono tabular-nums font-medium">{activeIndex ? '—' : formatMultiple(multiples.evToEbitda)}</span></div>
                      <div className="flex justify-between"><span className="text-[#71717A]">Volume</span><span className="font-mono tabular-nums font-medium">{formatCompactVolume(lastCandle?.volume ?? 0)}</span></div>
                      <div className="flex justify-between"><span className="text-[#71717A]">Beta</span><span className="font-mono tabular-nums font-medium">{activeIndex ? '1.00' : (company.marketMetrics?.beta ?? 1.05).toFixed(2)}</span></div>
                      <div className="flex justify-between"><span className="text-[#71717A]">Div Yield</span><span className="font-mono tabular-nums font-medium">{activeIndex ? '—' : `${divYieldPct.toFixed(1)}%`}</span></div>
                    </div>

                    <div className="pt-2 border-t border-white/[0.06]">
                      <TechnicalsSpeedometerGauge report={gaugeReport} compact />
                    </div>

                    <button
                      type="button"
                      onClick={() => sendChartSetupToGemini()}
                      className="w-full py-1.5 rounded-md bg-[#10B981]/15 border border-[#10B981]/40 text-[11px] font-semibold text-[#10B981] hover:bg-[#10B981]/25 cursor-pointer btn-tactile flex items-center justify-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Open in Gemini →
                    </button>
                  </div>
                </div>
              )}

              {/* GEMINI ANALYST VIEW */}
              {rightPanel === 'gemini' && (
                <div className="flex-1 min-h-0 flex flex-col">
                  <div className="shrink-0 border-b border-white/[0.08] p-2 max-h-[40%] overflow-y-auto bg-[#050506]/60">
                    <div className="flex items-center justify-between mb-1 px-1">
                      <span className="text-[10px] uppercase tracking-wider font-semibold text-[#10B981]">Gemini Investment Verdict</span>
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={() => sendChartSetupToGemini()} className="text-[10px] text-[#38bdf8] hover:underline bg-transparent border-0 cursor-pointer">
                          Send Chart Setup
                        </button>
                        <button type="button" onClick={() => setVerdictCollapsed((v) => !v)} className="text-[10px] text-[#A1A1AA] hover:text-[#F5F5F7] bg-transparent border-0 cursor-pointer">
                          {verdictCollapsed ? 'Expand' : 'Collapse'}
                        </button>
                      </div>
                    </div>
                    {!verdictCollapsed &&
                      (briefLoading ? (
                        <div className="space-y-1.5 p-1">
                          <div className="skeleton-obsidian h-4 w-2/3 rounded" />
                          <div className="skeleton-obsidian h-12 w-full rounded" />
                        </div>
                      ) : (
                        <GeminiInvestmentBriefCard
                          companyName={company.name}
                          ticker={company.ticker}
                          brief={investmentBrief}
                          loading={briefLoading}
                          error={briefError}
                          onRefresh={onRefreshBrief}
                          onDismiss={() => setVerdictCollapsed(true)}
                          onContinueAnalysis={onContinueAnalysis}
                        />
                      ))}
                  </div>
                  <div className="shrink-0 px-2 py-1.5 border-b border-white/[0.06] flex flex-wrap gap-1 bg-[#0B0B0D]">
                    {['Analyze current trend', 'Key support & resistance', 'Valuation & DCF check'].map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        disabled={chatBusy}
                        onClick={() => onAskCopilot(`${prompt} for ${activeTicker} (${timeframe} chart)`)}
                        className="px-2 py-0.5 rounded-full text-[10px] font-medium border border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981] hover:bg-[#10B981]/20 cursor-pointer disabled:opacity-50 btn-tactile"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                  <div className="flex-1 min-h-0">
                    <ErrorBoundary moduleName="Gemini Analyst" resetKey="analysis" compact>
                      <CopilotPanel
                        mode="analysis"
                        messages={chatMessages}
                        onAsk={onAskCopilot}
                        busy={chatBusy}
                        yearCount={company.years.length}
                        hasActiveCompany
                        activeCompanyLabel={activeTicker}
                        inputRef={copilotInputRef}
                        highlightPulse={geminiPulse}
                        scrollTargetMessageId={scrollTargetMessageId}
                        onClose={() => setRightPanelOpen(false)}
                      />
                    </ErrorBoundary>
                  </div>
                </div>
              )}

              {rightPanel === 'alerts' && (
                <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 text-xs">
                  <div className="obsidian-card space-y-2 rounded-lg p-2.5">
                    <div className="font-semibold text-[#F5F5F7]">New Alert · {activeTicker}</div>
                    <select value={alertCond} onChange={(e) => setAlertCond(e.target.value as 'above' | 'below')} className="fs-input w-full text-[11px] py-1"><option value="above">Crosses Above</option><option value="below">Crosses Below</option></select>
                    <input type="number" step="any" value={alertTarget} onChange={(e) => setAlertTarget(e.target.value)} className="fs-input font-mono w-full text-[11px] py-1" />
                    <button type="button" onClick={addAlert} className="btn pri w-full justify-center text-[11px] py-1 btn-tactile"><Plus className="w-3.5 h-3.5" /> Create Alert</button>
                  </div>
                  {alerts.length === 0 ? (
                    <div className="py-8 flex flex-col items-center text-center gap-1 text-[#71717A]">
                      <Bell className="w-5 h-5 opacity-40" />
                      <span className="text-[11px]">No alerts active. Create a price threshold above.</span>
                    </div>
                  ) : (
                    alerts.map((al) => (
                      <div key={al.id} className="obsidian-card flex items-center justify-between rounded px-2.5 py-2 font-mono tabular-nums text-[11px]">
                        <div><div className="font-semibold text-[#F5F5F7]">{al.ticker} {al.condition === 'above' ? '>' : '<'} {al.targetPrice}</div><div className="text-[9.5px] text-[#71717A] font-sans">Set at {al.createdAt}</div></div>
                        <button type="button" onClick={() => setAlerts((p) => p.filter((x) => x.id !== al.id))} className="bg-transparent border-0 text-[#71717A] hover:text-[#F23645] cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {rightPanel === 'data' && (
                <div className="flex-1 min-h-0 overflow-y-auto p-3 text-[11.5px] font-mono tabular-nums space-y-2">
                  <div className="text-[10px] uppercase tracking-wider text-[#71717A] font-sans font-semibold">{activeTicker} · {hoverData?.candle.label ?? 'Latest'}</div>
                  <div className="obsidian-card divide-y divide-white/[0.06] rounded-lg">
                    {([
                      ['Open', hoverData ? `${sym}${hoverData.candle.open.toFixed(2)}` : '—'],
                      ['High', hoverData ? `${sym}${hoverData.candle.high.toFixed(2)}` : '—'],
                      ['Low', hoverData ? `${sym}${hoverData.candle.low.toFixed(2)}` : '—'],
                      ['Close', hoverData ? `${sym}${hoverData.candle.close.toFixed(2)}` : '—'],
                      ['Volume', hoverData ? formatCompactVolume(hoverData.candle.volume) : '—'],
                      ['SMA (20)', hoverData?.sma20 != null ? hoverData.sma20.toFixed(2) : '—'],
                      ['EMA (20)', hoverData?.ema20 != null ? hoverData.ema20.toFixed(2) : '—'],
                      ['EMA (50)', hoverData?.ema50 != null ? hoverData.ema50.toFixed(2) : '—'],
                      ['VWAP', hoverData?.vwap != null ? hoverData.vwap.toFixed(2) : '—'],
                      ['RSI (14)', hoverData?.rsi14 != null ? hoverData.rsi14.toFixed(1) : '—'],
                      ['MACD', hoverData?.macd != null ? hoverData.macd.toFixed(2) : '—'],
                      ['Signal', hoverData?.macdSignal != null ? hoverData.macdSignal.toFixed(2) : '—'],
                      ['Stoch %K', hoverData?.stochK != null ? hoverData.stochK.toFixed(1) : '—'],
                      ['ATR (14)', hoverData?.atr14 != null ? hoverData.atr14.toFixed(2) : '—'],
                    ] as const).map(([k, v]) => (
                      <div key={k} className="px-2.5 py-1.5 flex justify-between hover:bg-white/[0.03]"><span className="text-[#71717A] font-sans">{k}</span><span className="text-[#F5F5F7]">{v}</span></div>
                    ))}
                  </div>
                </div>
              )}

              {rightPanel === 'objects' && (
                <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-1.5 text-xs">
                  {activeDrawings.length === 0 ? (
                    <div className="py-8 flex flex-col items-center text-center gap-1.5 text-[#71717A]">
                      <Layers className="w-5 h-5 opacity-40" />
                      <span className="text-[11px]">No drawings on {activeTicker}.</span>
                      <button type="button" onClick={() => setActiveTool('trendline')} className="text-[10.5px] text-[#10B981] bg-transparent border-0 cursor-pointer underline">Start Trend Line →</button>
                    </div>
                  ) : (
                    activeDrawings.map((d) => (
                      <div key={d.id} className="obsidian-card flex items-center justify-between gap-2 rounded px-2.5 py-1.5">
                        <div className="min-w-0"><div className="font-medium capitalize text-[#F5F5F7]">{d.type}</div><div className="text-[10px] font-mono text-[#71717A] truncate">{d.text ?? `@ ${sym}${d.p1.price.toFixed(2)}`}</div></div>
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => updateDrawings(activeDrawings.map((x) => (x.id === d.id ? { ...x, hidden: !x.hidden } : x)))} className="bg-transparent border-0 text-[#A1A1AA] hover:text-[#F5F5F7] cursor-pointer p-0.5">{d.hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}</button>
                          <button type="button" onClick={() => updateDrawings(activeDrawings.filter((x) => x.id !== d.id))} className="bg-transparent border-0 text-[#A1A1AA] hover:text-[#F23645] cursor-pointer p-0.5"><Trash2 className="w-3.5 h-3.5" /></button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </aside>
          </div>
        )}

        {/* ZONE D2: Far-Right Slim Icon Rail (42px) */}
        <nav aria-label="Right tool rail" className="tv-panel w-[42px] shrink-0 border-l border-white/[0.08] bg-[#0B0B0D] flex flex-col items-center py-2 gap-1.5 z-30">
          {([['watchlist', 'Watchlist & Details', List, 'W'], ['alerts', 'Price Alerts', Bell, ''], ['data', 'Data Window', Database, ''], ['objects', 'Object Tree', Layers, ''], ['gemini', 'Gemini AI Analyst', Sparkles, 'G']] as const).map(([id, label, Icon, sc]) => {
            const active = rightPanelOpen && rightPanel === id;
            return (
              <TvTooltip key={id} label={label} shortcut={sc || undefined} side="left">
                <button
                  type="button"
                  aria-label={label}
                  aria-pressed={active}
                  onClick={() => openRightTab(id)}
                  className={`relative w-8 h-8 rounded-[5px] flex items-center justify-center border-0 cursor-pointer btn-tactile ${active ? 'bg-[#18181C] text-[#10B981]' : 'bg-transparent text-[#A1A1AA] hover:text-[#F5F5F7] hover:bg-[#18181C]/70'}`}
                >
                  <Icon className="w-4 h-4" />
                  {id === 'gemini' && <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[#10B981] animate-pulse" />}
                </button>
              </TvTooltip>
            );
          })}
        </nav>
      </div>

      <TradingViewSymbolSearchModal
        open={searchModalOpen}
        onClose={() => onSetSearchModalOpen(false)}
        companies={companies}
        watchlistIds={watchlistIds}
        activeTicker={activeTicker}
        onSelectCompany={(id) => { setActiveIndex(null); onSelectCompany(id); }}
        onSelectIndex={(idx) => setActiveIndex(idx)}
        onToggleWatchlist={onToggleWatchlist}
      />

      <TradingViewIndicatorsModal
        open={indicatorsModalOpen}
        onClose={() => setIndicatorsModalOpen(false)}
        indicators={indicators}
        onToggleIndicator={toggleIndicator}
      />
    </div>
  );
}
