import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CandlestickChart,
  Flame,
  LineChart,
  Moon,
  Pause,
  Play,
  Search,
  Send,
  Sparkles,
  Star,
  Sun,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  FLAGSHIP_INDEX_CARD_IDS,
  FLAGSHIP_INSTRUMENTS,
  FLAGSHIP_SECTORS,
  UPCOMING_MACRO_EVENTS,
  type FlagshipInstrumentMeta,
  type MarketRegion,
} from '../data/flagshipMarkets.ts';
import type { AppMode } from '../navigation.ts';
import type { ChatMessage } from './CopilotPanel.tsx';
import { buildSparklinePath } from '../utils/chartTerminalMath.ts';
import { buildOverviewSeries, type LiveQuote, type QuoteMap } from '../utils/marketEngine.ts';
import { safeReadJson, safeWriteJson } from '../lib/safeStorage.ts';

type MarketTab = 'overview' | 'india' | 'us' | 'indices' | 'watchlist';
type MoversTab = 'trending' | 'gainers' | 'losers' | 'breakout' | 'oversold' | 'watchlist';
type SearchScope = 'All' | 'India' | 'US' | 'Indices';
type OverviewTf = '1D' | '1W' | '1M' | '6M' | '1Y' | 'ALL';

const RECENT_SEARCH_KEY = 'finlytics_mode2_recent_searches_v1';
const MARQUEE_IDS = [
  'flagship-nifty50',
  'flagship-sensex',
  'flagship-banknifty',
  'flagship-sp500',
  'flagship-nasdaq100',
  'flagship-reliance',
  'flagship-tcs',
  'flagship-nvda',
  'flagship-aapl',
  'flagship-tsla',
];
const TRENDING_CHIP_IDS = [
  'flagship-reliance',
  'flagship-nvda',
  'flagship-nifty50',
  'flagship-tcs',
  'flagship-hdfcbank',
  'flagship-zomato',
];

export interface MarketsHomeProps {
  quotes: QuoteMap;
  flashIds: Record<string, 'up' | 'down' | null>;
  clock: string;
  marketStatus: {
    nseLabel: 'NSE LIVE' | 'NSE CLOSED';
    nseLive: boolean;
    usLabel: 'US LIVE' | 'US PRE-MKT' | 'US CLOSED';
    usLive: boolean;
    primaryBadge: string;
    primaryTone: 'emerald' | 'amber';
  };
  paused: boolean;
  onTogglePaused: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  watchlistIds: string[];
  onToggleWatchlist: (id: string) => void;
  onOpenSuperchart: (id: string) => void;
  onChangeMode: (nextMode: AppMode) => void;
  chatMessages: ChatMessage[];
  chatBusy: boolean;
  onAskGemini: (prompt: string) => void;
  onExitToLanding: () => void;
}

function fmtPrice(value: number, currency: 'INR' | 'USD', isIndex?: boolean): string {
  const opts: Intl.NumberFormatOptions = {
    minimumFractionDigits: value >= 1000 ? 1 : 2,
    maximumFractionDigits: value >= 1000 ? 1 : 2,
  };
  const num = value.toLocaleString(currency === 'INR' ? 'en-IN' : 'en-US', opts);
  if (isIndex) return num;
  return currency === 'INR' ? `₹${num}` : `$${num}`;
}

function getTechRating(rsi: number, chgPct: number): {
  label: 'Strong Buy' | 'Buy' | 'Neutral' | 'Sell';
  tone: string;
} {
  const score = rsi + chgPct * 4;
  if (score >= 66) return { label: 'Strong Buy', tone: 'text-[#089981] bg-[#089981]/12 border-[#089981]/30' };
  if (score >= 54) return { label: 'Buy', tone: 'text-[#34d399] bg-[#10B981]/10 border-[#10B981]/25' };
  if (score <= 38) return { label: 'Sell', tone: 'text-[#F23645] bg-[#F23645]/12 border-[#F23645]/30' };
  return { label: 'Neutral', tone: 'text-[#A1A1AA] bg-white/[0.04] border-white/10' };
}

function sectorHeatStyle(chgPct: number): React.CSSProperties {
  if (chgPct >= 1.5) return { background: 'rgba(8, 153, 129, 0.28)', borderColor: 'rgba(8, 153, 129, 0.45)' };
  if (chgPct >= 0.6) return { background: 'rgba(8, 153, 129, 0.16)', borderColor: 'rgba(8, 153, 129, 0.30)' };
  if (chgPct >= 0) return { background: 'rgba(8, 153, 129, 0.08)', borderColor: 'rgba(8, 153, 129, 0.20)' };
  if (chgPct <= -1.5) return { background: 'rgba(242, 54, 69, 0.28)', borderColor: 'rgba(242, 54, 69, 0.45)' };
  return { background: 'rgba(242, 54, 69, 0.14)', borderColor: 'rgba(242, 54, 69, 0.30)' };
}

export function MarketsHome({
  quotes,
  flashIds,
  clock,
  marketStatus,
  paused,
  onTogglePaused,
  theme,
  onToggleTheme,
  watchlistIds,
  onToggleWatchlist,
  onOpenSuperchart,
  onChangeMode,
  chatMessages,
  chatBusy,
  onAskGemini,
  onExitToLanding,
}: MarketsHomeProps) {
  const [marketTab, setMarketTab] = useState<MarketTab>('overview');
  const [moversTab, setMoversTab] = useState<MoversTab>('trending');
  const [activeSector, setActiveSector] = useState<string | null>(null);
  const [selectedIndexId, setSelectedIndexId] = useState<string>('flagship-nifty50');
  const [overviewTf, setOverviewTf] = useState<OverviewTf>('1D');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  // Hero Command Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<SearchScope>('All');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchActiveIdx, setSearchActiveIdx] = useState(0);
  const [recentIds, setRecentIds] = useState<string[]>(() =>
    safeReadJson<string[]>(RECENT_SEARCH_KEY, ['flagship-reliance', 'flagship-nvda', 'flagship-nifty50']),
  );
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);

  // Stage 1 Gemini Drawer
  const [geminiOpen, setGeminiOpen] = useState(false);
  const [geminiDraft, setGeminiDraft] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Keyboard shortcuts: Cmd/Ctrl+K focus hero search, G toggle Gemini, M switch Mode 1, Esc close overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
        return;
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setGeminiOpen(false);
        searchInputRef.current?.blur();
        return;
      }
      const target = e.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (inField || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setGeminiOpen((v) => !v);
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        onChangeMode('company');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onChangeMode]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    if (geminiOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [geminiOpen, chatMessages.length]);

  const recordRecent = (id: string) => {
    setRecentIds((prev) => {
      const next = [id, ...prev.filter((x) => x !== id)].slice(0, 5);
      safeWriteJson(RECENT_SEARCH_KEY, next);
      return next;
    });
  };

  const launchSymbol = (id: string) => {
    recordRecent(id);
    setSearchOpen(false);
    setSearchQuery('');
    onOpenSuperchart(id);
  };

  const openGeminiWithPrompt = (prompt: string) => {
    setGeminiOpen(true);
    setSearchOpen(false);
    onAskGemini(prompt);
  };

  // Search results filtered by scope & query
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return FLAGSHIP_INSTRUMENTS.filter((item) => {
      if (searchScope !== 'All' && item.region !== searchScope) return false;
      if (!q) return true;
      return (
        item.ticker.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.sector.toLowerCase().includes(q) ||
        item.exchange.toLowerCase().includes(q)
      );
    }).slice(0, 10);
  }, [searchQuery, searchScope]);

  // Compute live market breadth from flagship universe
  const breadth = useMemo(() => {
    let adv = 0;
    let dec = 0;
    for (const item of FLAGSHIP_INSTRUMENTS) {
      if (item.ticker === 'INDIA VIX') continue;
      const q = quotes[item.id];
      if ((q?.changePct ?? item.baseChangePct) >= 0) adv++;
      else dec++;
    }
    const scaledAdv = Math.round(1240 + adv * 14);
    const scaledDec = Math.round(520 + dec * 14);
    const total = scaledAdv + scaledDec;
    return {
      adv: scaledAdv,
      dec: scaledDec,
      advPct: (scaledAdv / Math.max(1, total)) * 100,
      ratio: (scaledAdv / Math.max(1, scaledDec)).toFixed(2),
    };
  }, [quotes]);

  const vixQuote = quotes['flagship-indiavix'];
  const selectedIndexMeta =
    FLAGSHIP_INSTRUMENTS.find((x) => x.id === selectedIndexId) ?? FLAGSHIP_INSTRUMENTS[20];
  const selectedIndexQuote: LiveQuote | undefined = quotes[selectedIndexMeta.id];

  const overviewSeries = useMemo(() => {
    if (!selectedIndexQuote) return [];
    return buildOverviewSeries(selectedIndexQuote, overviewTf);
  }, [selectedIndexQuote, overviewTf]);

  const overviewChartData = useMemo(() => {
    if (overviewSeries.length < 2) return null;
    const W = 900;
    const H = 220;
    const padX = 12;
    const padY = 18;
    const min = Math.min(...overviewSeries.map((p) => p.price));
    const max = Math.max(...overviewSeries.map((p) => p.price));
    const span = Math.max(0.01, max - min);
    const coords = overviewSeries.map((p, i) => ({
      x: padX + (i / (overviewSeries.length - 1)) * (W - padX * 2),
      y: padY + (1 - (p.price - min) / span) * (H - padY * 2),
      ...p,
    }));
    const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${H} L${coords[0].x.toFixed(1)},${H} Z`;
    const isPositive = coords[coords.length - 1].price >= coords[0].price;
    return { W, H, coords, linePath, areaPath, min, max, isPositive };
  }, [overviewSeries]);

  // Dynamic sector performance averaged from member instruments
  const liveSectors = useMemo(() => {
    return FLAGSHIP_SECTORS.map((sec) => {
      const members = FLAGSHIP_INSTRUMENTS.filter((i) => i.sector === sec.id);
      if (members.length === 0) {
        return { ...sec, changePct: sec.defaultChangePct };
      }
      const avg =
        members.reduce((acc, m) => acc + (quotes[m.id]?.changePct ?? m.baseChangePct), 0) / members.length;
      const top = [...members].sort(
        (a, b) => Math.abs(quotes[b.id]?.changePct ?? b.baseChangePct) - Math.abs(quotes[a.id]?.changePct ?? a.baseChangePct),
      )[0];
      const topChg = quotes[top.id]?.changePct ?? top.baseChangePct;
      return {
        ...sec,
        changePct: Number(avg.toFixed(2)),
        topMover: top.ticker,
        topMoverChg: `${topChg >= 0 ? '+' : ''}${topChg.toFixed(2)}%`,
      };
    });
  }, [quotes]);

  // Filtered Market Movers rows
  const tableRows = useMemo(() => {
    let list: FlagshipInstrumentMeta[] = [...FLAGSHIP_INSTRUMENTS];

    if (marketTab === 'india') list = list.filter((i) => i.region === 'India');
    else if (marketTab === 'us') list = list.filter((i) => i.region === 'US');
    else if (marketTab === 'indices') list = list.filter((i) => i.region === 'Indices');
    else if (marketTab === 'watchlist') list = list.filter((i) => watchlistIds.includes(i.id));

    if (activeSector) {
      list = list.filter((i) => i.sector === activeSector);
    }

    if (moversTab === 'gainers') {
      list = [...list].sort(
        (a, b) => (quotes[b.id]?.changePct ?? b.baseChangePct) - (quotes[a.id]?.changePct ?? a.baseChangePct),
      );
    } else if (moversTab === 'losers') {
      list = [...list].sort(
        (a, b) => (quotes[a.id]?.changePct ?? a.baseChangePct) - (quotes[b.id]?.changePct ?? b.baseChangePct),
      );
    } else if (moversTab === 'breakout') {
      list = list
        .filter((i) => {
          const p = quotes[i.id]?.price ?? i.basePrice;
          return p / i.w52High >= 0.9;
        })
        .sort((a, b) => (quotes[b.id]?.price ?? b.basePrice) / b.w52High - (quotes[a.id]?.price ?? a.basePrice) / a.w52High);
    } else if (moversTab === 'oversold') {
      list = list.filter((i) => i.baseRsi < 35);
    } else if (moversTab === 'watchlist') {
      list = list.filter((i) => watchlistIds.includes(i.id));
    }

    return list;
  }, [marketTab, activeSector, moversTab, quotes, watchlistIds]);

  const marqueeItems = useMemo(() => {
    const items = MARQUEE_IDS.map((id) => FLAGSHIP_INSTRUMENTS.find((x) => x.id === id)).filter(
      (x): x is FlagshipInstrumentMeta => Boolean(x),
    );
    return [...items, ...items];
  }, []);

  const handleGeminiSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = geminiDraft.trim();
    if (!trimmed) return;
    setGeminiDraft('');
    onAskGemini(trimmed);
  };

  return (
    <div
      className="markets-shell stage-enter min-h-screen w-full bg-[#050506] text-[#F5F5F7] flex flex-col"
      data-mode="analysis"
      data-stage="markets"
    >
      {/* ── A. TOP LIVE TICKER TAPE & MARKET STATUS BAR (36px) ── */}
      <div className="h-[36px] shrink-0 bg-[#0B0B0D] border-b border-white/[0.08] flex items-center px-3 gap-3 sticky top-0 z-40">
        <div className="flex items-center gap-2 shrink-0 pr-3 border-r border-white/[0.08]">
          <span
            className={`inline-flex items-center gap-1.5 text-[10px] font-mono font-semibold tracking-wide px-2 py-0.5 rounded-full border ${
              marketStatus.primaryTone === 'emerald'
                ? 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/25'
                : 'text-[#F59E0B] bg-[#F59E0B]/10 border-[#F59E0B]/25'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                paused
                  ? 'bg-[#71717A]'
                  : marketStatus.primaryTone === 'emerald'
                    ? 'bg-[#10B981] animate-pulse'
                    : 'bg-[#F59E0B] animate-pulse'
              }`}
            />
            {paused ? 'FEED PAUSED' : marketStatus.primaryBadge}
          </span>
          <span className="hidden sm:inline font-mono tabular-nums text-[10.5px] text-[#A1A1AA]">
            {clock} IST
          </span>
        </div>

        <div className="markets-marquee-wrap flex-1 min-w-0 overflow-hidden">
          <div className="markets-marquee-track items-center gap-6">
            {marqueeItems.map((item, idx) => {
              const q = quotes[item.id];
              const price = q?.price ?? item.basePrice;
              const pct = q?.changePct ?? item.baseChangePct;
              const up = pct >= 0;
              return (
                <button
                  key={`${item.id}-${idx}`}
                  type="button"
                  onClick={() => launchSymbol(item.id)}
                  className="inline-flex items-center gap-2 text-[11px] font-mono tabular-nums whitespace-nowrap hover:text-white transition-colors cursor-pointer shrink-0"
                >
                  <span className="font-semibold text-[#F5F5F7]">{item.ticker}</span>
                  <span className="text-[#A1A1AA]">{fmtPrice(price, item.currency, item.isIndex)}</span>
                  <span className={up ? 'text-[#089981]' : 'text-[#F23645]'}>
                    {up ? '+' : ''}
                    {pct.toFixed(2)}%
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={onTogglePaused}
          title={paused ? 'Resume live simulated feed' : 'Pause live simulated feed'}
          className="btn-tactile shrink-0 hidden md:inline-flex items-center gap-1.5 text-[10px] font-mono px-2 py-1 rounded border border-white/[0.08] bg-[#111114] hover:bg-[#18181C] text-[#A1A1AA] hover:text-[#F5F5F7] cursor-pointer"
        >
          {paused ? <Play className="w-2.5 h-2.5 text-[#10B981]" /> : <Pause className="w-2.5 h-2.5" />}
          <span>{paused ? 'Resume' : 'Live Sim'}</span>
        </button>
      </div>

      {/* ── B. SLIM NAVIGATION ROW (52px) ── */}
      <header className="h-[52px] shrink-0 bg-[#050506]/95 backdrop-blur border-b border-white/[0.08] sticky top-[36px] z-30">
        <div className="max-w-[1440px] h-full mx-auto px-4 lg:px-6 flex items-center justify-between gap-3">
          {/* Left: Finlytics Mark + Compact Mode Switcher */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onExitToLanding}
              className="btn-tactile inline-flex items-center gap-2 cursor-pointer"
              title="Back to Finlytics Home"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="2" y="2" width="20" height="20" rx="5" fill="#0B0B0D" stroke="rgba(255,255,255,0.16)" />
                <path d="M7 15.5L10.5 11.5L13.5 13.5L17 8.5" stroke="#10B981" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="17" cy="8.5" r="1.4" fill="#10B981" />
              </svg>
              <span className="brand-serif text-[17px] font-semibold tracking-tight text-[#F5F5F7]">
                Finlytics
              </span>
            </button>

            <div className="hidden sm:inline-flex items-center rounded-md border border-white/[0.08] bg-[#0B0B0D] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => onChangeMode('company')}
                className="btn-tactile px-2 py-0.5 rounded text-[#A1A1AA] hover:text-[#F5F5F7] cursor-pointer"
                title="Switch to Company Studio (M)"
              >
                Company
              </button>
              <button
                type="button"
                className="px-2 py-0.5 rounded bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30 font-medium cursor-default"
              >
                Analyst
              </button>
            </div>
          </div>

          {/* Center: Market Filter Tabs with Emerald Underline */}
          <nav aria-label="Market filter tabs" className="hidden lg:flex items-center h-full gap-1">
            {(
              [
                ['overview', 'Overview'],
                ['india', 'India · NSE/BSE'],
                ['us', 'US · NASDAQ/NYSE'],
                ['indices', 'Indices'],
                ['watchlist', 'Watchlist'],
              ] as Array<[MarketTab, string]>
            ).map(([key, label]) => {
              const active = marketTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setMarketTab(key);
                    setActiveSector(null);
                    if (key === 'watchlist') setMoversTab('watchlist');
                    else if (moversTab === 'watchlist') setMoversTab('trending');
                  }}
                  className={`relative h-full px-3 text-[12px] font-medium transition-colors cursor-pointer ${
                    active ? 'text-[#F5F5F7]' : 'text-[#A1A1AA] hover:text-[#F5F5F7]'
                  }`}
                >
                  {label}
                  {active && (
                    <span className="absolute bottom-0 left-2 right-2 h-[2px] rounded-full bg-[#10B981]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Launch Superchart, Theme, Gemini */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => launchSymbol(selectedIndexMeta.isIndex ? 'flagship-reliance' : selectedIndexMeta.id)}
              className="btn-tactile btn-emerald-cta inline-flex items-center gap-1.5 h-[32px] px-3 rounded-md bg-[#10B981] hover:bg-[#0ea572] text-[#050506] text-[12px] font-semibold cursor-pointer"
            >
              <CandlestickChart className="w-3.5 h-3.5" />
              <span>Launch Superchart</span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="btn-tactile h-[32px] w-[32px] inline-flex items-center justify-center rounded-md border border-white/[0.08] bg-[#0B0B0D] hover:bg-[#18181C] text-[#A1A1AA] hover:text-[#F5F5F7] cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => setGeminiOpen((v) => !v)}
              className={`btn-tactile inline-flex items-center gap-1.5 h-[32px] px-2.5 rounded-md border text-[12px] font-medium cursor-pointer ${
                geminiOpen
                  ? 'border-[#10B981]/50 bg-[#10B981]/15 text-[#10B981]'
                  : 'border-white/[0.08] bg-[#0B0B0D] hover:bg-[#18181C] text-[#F5F5F7]'
              }`}
              title="Toggle Gemini Analyst Drawer (G)"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] animate-pulse" />
              <span className="hidden sm:inline">Gemini</span>
              <kbd className="hidden xl:inline-flex items-center rounded border border-white/15 px-1 text-[9.5px] font-mono text-[#A1A1AA]">
                G
              </kbd>
            </button>
          </div>
        </div>
      </header>

      {/* ── MAIN SCROLLABLE HUB ── */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 lg:px-6 pb-14">
        {/* HERO SEARCH & TRENDING CHIPS */}
        <section className="max-w-2xl mx-auto my-6 text-center">
          <h1 className="text-[22px] sm:text-[26px] font-semibold tracking-[-0.025em] text-[#F5F5F7] mb-1">
            Global Markets Command
          </h1>
          <p className="text-[12.5px] text-[#A1A1AA] mb-4">
            Track live simulated equities, indices, sector heatmaps &amp; launch institutional Supercharts.
          </p>

          <div ref={searchWrapRef} className="relative text-left">
            <div
              className={`h-[48px] px-4 rounded-full bg-[#0B0B0D] border transition-all flex items-center gap-3 ${
                searchOpen
                  ? 'border-[#10B981]/60 ring-2 ring-[#10B981]/15'
                  : 'border-white/[0.12] hover:border-white/[0.20]'
              }`}
            >
              <Search className="w-4 h-4 text-[#71717A] shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchActiveIdx(0);
                  setSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setSearchActiveIdx((i) => Math.min(searchResults.length - 1, i + 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setSearchActiveIdx((i) => Math.max(0, i - 1));
                  } else if (e.key === 'Enter' && searchResults[searchActiveIdx]) {
                    e.preventDefault();
                    launchSymbol(searchResults[searchActiveIdx].id);
                  }
                }}
                placeholder="Search stocks, indices, sectors, or press ⌘K (e.g. RELIANCE, NVDA, NIFTY 50)..."
                aria-label="Search markets"
                className="flex-1 bg-transparent text-[13px] text-[#F5F5F7] placeholder:text-[#71717A] focus:outline-none min-w-0"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="text-[#71717A] hover:text-[#F5F5F7] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <kbd className="hidden sm:inline-flex items-center rounded border border-white/15 bg-[#111114] px-1.5 py-0.5 text-[10px] font-mono text-[#A1A1AA] shrink-0">
                ⌘K
              </kbd>
            </div>

            {/* Instant Rich Dropdown */}
            {searchOpen && (
              <div className="obsidian-card absolute left-0 right-0 mt-2 rounded-xl bg-[#111114] border border-white/[0.14] shadow-2xl overflow-hidden z-50">
                <div className="px-3 py-2 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    {(['All', 'India', 'US', 'Indices'] as SearchScope[]).map((scope) => (
                      <button
                        key={scope}
                        type="button"
                        onClick={() => {
                          setSearchScope(scope);
                          setSearchActiveIdx(0);
                        }}
                        className={`btn-tactile px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                          searchScope === scope
                            ? 'bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30'
                            : 'text-[#A1A1AA] hover:text-[#F5F5F7] hover:bg-white/[0.04]'
                        }`}
                      >
                        {scope}
                      </button>
                    ))}
                  </div>
                  <span className="text-[10px] font-mono text-[#71717A]">↑↓ Navigate · Enter Open</span>
                </div>

                {!searchQuery && recentIds.length > 0 && (
                  <div className="px-3 py-2 border-b border-white/[0.06] flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] uppercase tracking-wider text-[#71717A] mr-1">Recent</span>
                    {recentIds.map((rid) => {
                      const rm = FLAGSHIP_INSTRUMENTS.find((x) => x.id === rid);
                      if (!rm) return null;
                      return (
                        <button
                          key={rid}
                          type="button"
                          onClick={() => launchSymbol(rid)}
                          className="btn-tactile px-2 py-0.5 rounded border border-white/[0.08] bg-[#0B0B0D] hover:bg-[#18181C] text-[10.5px] font-mono text-[#F5F5F7] cursor-pointer"
                        >
                          {rm.ticker}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="max-h-[340px] overflow-y-auto divide-y divide-white/[0.04]">
                  {searchResults.length === 0 ? (
                    <div className="px-4 py-8 text-center text-[12px] text-[#71717A]">
                      No instruments matched &ldquo;{searchQuery}&rdquo;. Try RELIANCE, NVDA, or NIFTY 50.
                    </div>
                  ) : (
                    searchResults.map((item, idx) => {
                      const q = quotes[item.id];
                      const price = q?.price ?? item.basePrice;
                      const pct = q?.changePct ?? item.baseChangePct;
                      const up = pct >= 0;
                      const starred = watchlistIds.includes(item.id);
                      const sparkPath = buildSparklinePath(q?.sparkline ?? [price, price], 48, 18);
                      return (
                        <div
                          key={item.id}
                          onMouseEnter={() => setSearchActiveIdx(idx)}
                          onClick={() => launchSymbol(item.id)}
                          className={`group px-3 py-2.5 flex items-center gap-3 cursor-pointer transition-colors ${
                            idx === searchActiveIdx ? 'bg-[#18181C]' : 'hover:bg-white/[0.03]'
                          }`}
                        >
                          <div className="w-8 h-8 rounded-md bg-[#0B0B0D] border border-white/[0.08] flex items-center justify-center font-mono text-[10px] font-semibold text-[#10B981] shrink-0">
                            {item.ticker.slice(0, 2)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-semibold text-[12.5px] text-[#F5F5F7]">
                                {item.ticker}
                              </span>
                              <span className="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-white/[0.05] text-[#A1A1AA]">
                                {item.exchange}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#71717A] truncate">{item.name}</div>
                          </div>

                          <svg width="48" height="18" className="hidden sm:block shrink-0" aria-hidden="true">
                            <path
                              d={sparkPath}
                              fill="none"
                              stroke={up ? '#089981' : '#F23645'}
                              strokeWidth="1.5"
                              strokeLinecap="round"
                            />
                          </svg>

                          <div className="text-right font-mono tabular-nums shrink-0 w-[86px]">
                            <div className="text-[12px] text-[#F5F5F7]">
                              {fmtPrice(price, item.currency, item.isIndex)}
                            </div>
                            <div className={`text-[10.5px] ${up ? 'text-[#089981]' : 'text-[#F23645]'}`}>
                              {up ? '+' : ''}
                              {pct.toFixed(2)}%
                            </div>
                          </div>

                          <div
                            className="flex items-center gap-1 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => onToggleWatchlist(item.id)}
                              aria-label={starred ? `Remove ${item.ticker} from watchlist` : `Pin ${item.ticker}`}
                              className={`p-1 rounded hover:bg-white/[0.08] cursor-pointer ${
                                starred ? 'text-[#F59E0B]' : 'text-[#71717A]'
                              }`}
                            >
                              <Star className={`w-3.5 h-3.5 ${starred ? 'fill-current' : ''}`} />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openGeminiWithPrompt(
                                  `Give a concise institutional snapshot and key catalysts for ${item.ticker} (${item.name}).`,
                                )
                              }
                              className="hidden sm:inline-flex opacity-0 group-hover:opacity-100 transition-opacity px-2 py-0.5 rounded text-[10px] font-medium border border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981] cursor-pointer"
                            >
                              Ask Gemini
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Trending Quick-Chips */}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
            {TRENDING_CHIP_IDS.map((cid, i) => {
              const item = FLAGSHIP_INSTRUMENTS.find((x) => x.id === cid);
              if (!item) return null;
              const q = quotes[cid];
              const pct = q?.changePct ?? item.baseChangePct;
              const up = pct >= 0;
              return (
                <button
                  key={cid}
                  type="button"
                  onClick={() => launchSymbol(cid)}
                  className="btn-tactile inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-white/[0.08] bg-[#0B0B0D] hover:bg-[#18181C] text-[11px] font-mono tabular-nums cursor-pointer"
                >
                  {i === 0 && <Flame className="w-3 h-3 text-[#F59E0B]" />}
                  <span className="text-[#F5F5F7] font-medium">{item.ticker}</span>
                  <span className={up ? 'text-[#089981]' : 'text-[#F23645]'}>
                    {up ? '+' : ''}
                    {pct.toFixed(1)}%
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* ── C. MARKET PULSE & BREADTH STRIP ── */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-5">
          {/* Breadth Card */}
          <div className="obsidian-card rounded-xl p-3.5 bg-[#0B0B0D] border border-white/[0.08]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] uppercase tracking-wider text-[#71717A] font-medium flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-[#10B981]" />
                Market Breadth
              </span>
              <span className="font-mono tabular-nums text-[11px] text-[#A1A1AA]">
                A/D {breadth.ratio}x
              </span>
            </div>
            <div className="h-2 w-full rounded-full overflow-hidden flex bg-[#18181C] mb-2">
              <div
                className="h-full bg-[#089981] transition-all duration-500"
                style={{ width: `${breadth.advPct}%` }}
              />
              <div
                className="h-full bg-[#F23645] transition-all duration-500"
                style={{ width: `${100 - breadth.advPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between font-mono tabular-nums text-[11.5px]">
              <span className="text-[#089981]">{breadth.adv.toLocaleString('en-IN')} Advancing</span>
              <span className="text-[#F23645]">{breadth.dec.toLocaleString('en-IN')} Declining</span>
            </div>
          </div>

          {/* Volatility & Sentiment Card */}
          <div className="obsidian-card rounded-xl p-3.5 bg-[#0B0B0D] border border-white/[0.08]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] uppercase tracking-wider text-[#71717A] font-medium">
                Volatility &amp; Sentiment
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-[#089981]/12 text-[#089981] border border-[#089981]/25">
                Greed · 68/100
              </span>
            </div>
            <div className="flex items-baseline gap-2.5 font-mono tabular-nums">
              <button
                type="button"
                onClick={() => launchSymbol('flagship-indiavix')}
                className="text-[13px] font-semibold text-[#F5F5F7] hover:text-[#10B981] cursor-pointer"
              >
                INDIA VIX
              </button>
              <span
                className={`text-[18px] font-semibold rounded px-1 ${
                  flashIds['flagship-indiavix'] === 'up'
                    ? 'flash-up'
                    : flashIds['flagship-indiavix'] === 'down'
                      ? 'flash-down'
                      : ''
                }`}
              >
                {(vixQuote?.price ?? 13.42).toFixed(2)}
              </span>
              <span
                className={`text-[11.5px] ${
                  (vixQuote?.changePct ?? -2.14) <= 0 ? 'text-[#089981]' : 'text-[#F23645]'
                }`}
              >
                {(vixQuote?.changePct ?? -2.14) >= 0 ? '+' : ''}
                {(vixQuote?.changePct ?? -2.14).toFixed(2)}%
              </span>
            </div>
            <div className="text-[10.5px] text-[#71717A] mt-1">
              Sub-15 VIX signals constructive institutional risk appetite.
            </div>
          </div>

          {/* Gemini Market Brief Card */}
          <div className="obsidian-card rounded-xl p-3.5 bg-[#0B0B0D] border border-white/[0.08] flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] uppercase tracking-wider text-[#71717A] font-medium flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#10B981]" />
                Gemini Market Brief
              </span>
              <span className="text-[9.5px] font-mono text-[#10B981]">LIVE PULSE</span>
            </div>
            <p className="text-[12px] text-[#F5F5F7] leading-snug line-clamp-2 mb-2">
              Large-cap banks and US AI semis lead risk-on rotation as moderating volatility keeps NIFTY 50 &amp; NASDAQ 100 near breakout highs.
            </p>
            <button
              type="button"
              onClick={() =>
                openGeminiWithPrompt(
                  'Give me an institutional daily market briefing across NIFTY 50, BANKNIFTY, S&P 500, NASDAQ 100, and top sector themes today.',
                )
              }
              className="btn-tactile self-start inline-flex items-center gap-1 text-[11.5px] font-medium text-[#10B981] hover:underline cursor-pointer"
            >
              Deep Dive in Gemini <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </section>

        {/* ── D. INTERACTIVE MARKET SUMMARY (5 INDEX CARDS + AREA CHART) ── */}
        <section className="mb-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 mb-3">
            {FLAGSHIP_INDEX_CARD_IDS.map((idxId) => {
              const meta = FLAGSHIP_INSTRUMENTS.find((x) => x.id === idxId);
              if (!meta) return null;
              const q = quotes[idxId];
              const price = q?.price ?? meta.basePrice;
              const chg = q?.change ?? 0;
              const pct = q?.changePct ?? meta.baseChangePct;
              const up = pct >= 0;
              const active = selectedIndexId === idxId;
              const flash = flashIds[idxId];
              const sparkPath = buildSparklinePath(q?.sparkline ?? [price, price], 68, 24);
              return (
                <button
                  key={idxId}
                  type="button"
                  onClick={() => setSelectedIndexId(idxId)}
                  className={`obsidian-card btn-tactile text-left rounded-xl p-3 border transition-all cursor-pointer ${
                    active
                      ? 'bg-[#111114] border-white/[0.16] border-t-2 border-t-[#10B981]'
                      : 'bg-[#0B0B0D] border-white/[0.08] hover:bg-[#111114]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[11px] font-semibold text-[#F5F5F7] truncate">{meta.ticker}</span>
                    <span
                      className={`font-mono tabular-nums text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                        up ? 'text-[#089981] bg-[#089981]/12' : 'text-[#F23645] bg-[#F23645]/12'
                      }`}
                    >
                      {up ? '+' : ''}
                      {pct.toFixed(2)}%
                    </span>
                  </div>
                  <div className="flex items-end justify-between gap-2">
                    <div className="font-mono tabular-nums">
                      <div
                        className={`text-[15px] font-semibold text-[#F5F5F7] rounded px-0.5 -mx-0.5 ${
                          flash === 'up' ? 'flash-up' : flash === 'down' ? 'flash-down' : ''
                        }`}
                      >
                        {fmtPrice(price, meta.currency, true)}
                      </div>
                      <div className={`text-[10.5px] ${up ? 'text-[#089981]' : 'text-[#F23645]'}`}>
                        {chg >= 0 ? '+' : ''}
                        {chg.toFixed(1)}
                      </div>
                    </div>
                    <svg width="68" height="24" className="shrink-0" aria-hidden="true">
                      <path
                        d={sparkPath}
                        fill="none"
                        stroke={up ? '#089981' : '#F23645'}
                        strokeWidth="1.6"
                        strokeLinecap="round"
                      />
                    </svg>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Overview Area Chart Card (250px) */}
          <div className="obsidian-card rounded-xl bg-[#0B0B0D] border border-white/[0.08] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
              <div className="flex items-baseline gap-3">
                <span className="text-[14px] font-semibold text-[#F5F5F7] flex items-center gap-1.5">
                  <LineChart className="w-4 h-4 text-[#10B981]" />
                  {selectedIndexMeta.ticker}
                </span>
                <span className="font-mono tabular-nums text-[16px] font-semibold text-[#F5F5F7]">
                  {fmtPrice(selectedIndexQuote?.price ?? selectedIndexMeta.basePrice, selectedIndexMeta.currency, true)}
                </span>
                <span
                  className={`font-mono tabular-nums text-[12px] ${
                    (selectedIndexQuote?.changePct ?? selectedIndexMeta.baseChangePct) >= 0
                      ? 'text-[#089981]'
                      : 'text-[#F23645]'
                  }`}
                >
                  {(selectedIndexQuote?.changePct ?? selectedIndexMeta.baseChangePct) >= 0 ? '+' : ''}
                  {(selectedIndexQuote?.changePct ?? selectedIndexMeta.baseChangePct).toFixed(2)}%
                </span>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <div className="inline-flex items-center rounded-md border border-white/[0.08] bg-[#050506] p-0.5">
                  {(['1D', '1W', '1M', '6M', '1Y', 'ALL'] as OverviewTf[]).map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setOverviewTf(tf)}
                      className={`btn-tactile px-2 py-0.5 rounded text-[10.5px] font-mono cursor-pointer ${
                        overviewTf === tf
                          ? 'bg-[#18181C] text-[#F5F5F7] font-semibold'
                          : 'text-[#71717A] hover:text-[#F5F5F7]'
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => launchSymbol(selectedIndexMeta.id)}
                  className="btn-tactile inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981] text-[11px] font-medium cursor-pointer"
                >
                  Open Full Superchart <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>

            {overviewChartData && (
              <div className="relative h-[220px] w-full">
                <svg
                  viewBox={`0 0 ${overviewChartData.W} ${overviewChartData.H}`}
                  preserveAspectRatio="none"
                  className="w-full h-full cursor-crosshair select-none"
                  onMouseMove={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    const idx = Math.round(ratio * (overviewChartData.coords.length - 1));
                    setHoverIdx(idx);
                  }}
                  onMouseLeave={() => setHoverIdx(null)}
                >
                  <defs>
                    <linearGradient id="overviewAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="0%"
                        stopColor={overviewChartData.isPositive ? '#089981' : '#F23645'}
                        stopOpacity="0.28"
                      />
                      <stop
                        offset="100%"
                        stopColor={overviewChartData.isPositive ? '#089981' : '#F23645'}
                        stopOpacity="0.01"
                      />
                    </linearGradient>
                  </defs>
                  {[0.25, 0.5, 0.75].map((pct) => (
                    <line
                      key={pct}
                      x1="0"
                      x2={overviewChartData.W}
                      y1={overviewChartData.H * pct}
                      y2={overviewChartData.H * pct}
                      stroke="rgba(255,255,255,0.05)"
                      strokeDasharray="3 4"
                    />
                  ))}
                  <path d={overviewChartData.areaPath} fill="url(#overviewAreaGrad)" />
                  <path
                    d={overviewChartData.linePath}
                    fill="none"
                    stroke={overviewChartData.isPositive ? '#089981' : '#F23645'}
                    strokeWidth="2"
                  />
                  {hoverIdx !== null && overviewChartData.coords[hoverIdx] && (
                    <g>
                      <line
                        x1={overviewChartData.coords[hoverIdx].x}
                        x2={overviewChartData.coords[hoverIdx].x}
                        y1={0}
                        y2={overviewChartData.H}
                        stroke="rgba(255,255,255,0.22)"
                        strokeDasharray="3 3"
                      />
                      <circle
                        cx={overviewChartData.coords[hoverIdx].x}
                        cy={overviewChartData.coords[hoverIdx].y}
                        r="4"
                        fill={overviewChartData.isPositive ? '#089981' : '#F23645'}
                        stroke="#050506"
                        strokeWidth="2"
                      />
                    </g>
                  )}
                </svg>

                {hoverIdx !== null && overviewChartData.coords[hoverIdx] && (
                  <div
                    className="pointer-events-none absolute top-2 rounded-md border border-white/[0.16] bg-[#111114]/95 px-2.5 py-1.5 font-mono tabular-nums text-[11px] shadow-xl"
                    style={{
                      left: `clamp(12px, ${(hoverIdx / (overviewChartData.coords.length - 1)) * 100}%, calc(100% - 140px))`,
                    }}
                  >
                    <div className="font-semibold text-[#F5F5F7]">
                      {fmtPrice(overviewChartData.coords[hoverIdx].price, selectedIndexMeta.currency, true)}
                    </div>
                    <div className="text-[10px] text-[#A1A1AA]">{overviewChartData.coords[hoverIdx].label}</div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* ── E. INTERACTIVE SECTOR HEATMAP STRIP ── */}
        <section className="mb-6">
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="text-[13px] font-semibold text-[#F5F5F7] flex items-center gap-2">
              <TrendingUp className="w-3.5 h-3.5 text-[#10B981]" />
              Sector Performance Heatmap
            </h2>
            {activeSector && (
              <button
                type="button"
                onClick={() => setActiveSector(null)}
                className="text-[11px] font-mono text-[#10B981] hover:underline cursor-pointer"
              >
                Clear sector filter ({activeSector}) ×
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {liveSectors.map((sec) => {
              const up = sec.changePct >= 0;
              const isSelected = activeSector === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveSector((prev) => (prev === sec.id ? null : sec.id))}
                  title={`Top mover: ${sec.topMover} (${sec.topMoverChg}) — click to filter`}
                  style={sectorHeatStyle(sec.changePct)}
                  className={`group btn-tactile rounded-lg border p-2.5 text-left transition-all cursor-pointer ${
                    isSelected ? 'ring-2 ring-[#10B981]' : ''
                  }`}
                >
                  <div className="text-[11px] font-semibold text-[#F5F5F7] truncate">{sec.label}</div>
                  <div
                    className={`font-mono tabular-nums text-[14px] font-semibold mt-0.5 ${
                      up ? 'text-[#089981]' : 'text-[#F23645]'
                    }`}
                  >
                    {up ? '+' : ''}
                    {sec.changePct.toFixed(2)}%
                  </div>
                  <div className="text-[9.5px] font-mono text-[#A1A1AA] truncate mt-0.5">
                    Top: {sec.topMover} {sec.topMoverChg}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* ── F. LIVE TICKING MARKET MOVERS & SCREENER TABLE ── */}
        <section className="obsidian-card rounded-xl bg-[#0B0B0D] border border-white/[0.08] overflow-hidden mb-6">
          <div className="px-4 py-3 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 overflow-x-auto">
              {(
                [
                  ['trending', 'Trending Now'],
                  ['gainers', 'Top Gainers'],
                  ['losers', 'Top Losers'],
                  ['breakout', '52W High Breakout'],
                  ['oversold', 'Oversold (RSI < 30)'],
                  ['watchlist', 'My Watchlist'],
                ] as Array<[MoversTab, string]>
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setMoversTab(k)}
                  className={`btn-tactile whitespace-nowrap px-2.5 py-1 rounded-md text-[11.5px] font-medium cursor-pointer ${
                    moversTab === k
                      ? 'bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30'
                      : 'text-[#A1A1AA] hover:text-[#F5F5F7] hover:bg-white/[0.04]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="text-[10.5px] font-mono tabular-nums text-[#71717A]">
              {tableRows.length} instruments
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="fs-table w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] text-[10.5px] font-mono uppercase tracking-wider text-[#71717A]">
                  <th className="py-2.5 pl-4 pr-3 font-medium">Asset</th>
                  <th className="py-2.5 px-3 font-medium">Trend (7D)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Last Price</th>
                  <th className="py-2.5 px-3 font-medium text-right">Chg %</th>
                  <th className="py-2.5 px-3 font-medium text-right">Volume</th>
                  <th className="py-2.5 px-3 font-medium text-right">RSI (14)</th>
                  <th className="py-2.5 px-3 font-medium">Tech Rating</th>
                  <th className="py-2.5 pl-3 pr-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04] text-[12px]">
                {tableRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-[#71717A]">
                      No instruments match this filter.{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSector(null);
                          setMarketTab('overview');
                          setMoversTab('trending');
                        }}
                        className="text-[#10B981] hover:underline cursor-pointer"
                      >
                        Reset filters
                      </button>
                    </td>
                  </tr>
                ) : (
                  tableRows.map((item) => {
                    const q = quotes[item.id];
                    const price = q?.price ?? item.basePrice;
                    const pct = q?.changePct ?? item.baseChangePct;
                    const up = pct >= 0;
                    const flash = flashIds[item.id];
                    const starred = watchlistIds.includes(item.id);
                    const rating = getTechRating(item.baseRsi, pct);
                    const sparkPath = buildSparklinePath(q?.sparkline ?? [price, price], 48, 18);

                    return (
                      <tr
                        key={item.id}
                        onClick={() => launchSymbol(item.id)}
                        className="hover:bg-white/[0.03] transition-colors cursor-pointer"
                      >
                        <td className="py-2.5 pl-4 pr-3">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded bg-[#111114] border border-white/[0.08] flex items-center justify-center font-mono text-[9.5px] font-semibold text-[#10B981] shrink-0">
                              {item.ticker.slice(0, 2)}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono font-semibold text-[#F5F5F7]">{item.ticker}</span>
                                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/[0.05] text-[#A1A1AA]">
                                  {item.exchange}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#71717A] truncate max-w-[200px]">{item.name}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <svg width="48" height="18" aria-hidden="true">
                            <path
                              d={sparkPath}
                              fill="none"
                              stroke={up ? '#089981' : '#F23645'}
                              strokeWidth="1.5"
                              strokeLinecap="round"
                            />
                          </svg>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          <span
                            className={`inline-flex items-center gap-1 rounded px-1 py-0.5 text-[#F5F5F7] font-medium ${
                              flash === 'up' ? 'flash-up' : flash === 'down' ? 'flash-down' : ''
                            }`}
                          >
                            {fmtPrice(price, item.currency, item.isIndex)}
                            {q?.direction === 'up' ? (
                              <ArrowUpRight className="w-3 h-3 text-[#089981]" />
                            ) : q?.direction === 'down' ? (
                              <ArrowDownRight className="w-3 h-3 text-[#F23645]" />
                            ) : null}
                          </span>
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${
                            up ? 'text-[#089981]' : 'text-[#F23645]'
                          }`}
                        >
                          {up ? '+' : ''}
                          {pct.toFixed(2)}%
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#A1A1AA]">
                          {item.volumeLabel}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                            item.baseRsi < 30
                              ? 'text-[#089981]'
                              : item.baseRsi > 70
                                ? 'text-[#F23645]'
                                : 'text-[#A1A1AA]'
                          }`}
                        >
                          {item.baseRsi.toFixed(1)}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-mono font-semibold whitespace-nowrap ${rating.tone}`}
                          >
                            {rating.label}
                          </span>
                        </td>
                        <td
                          className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onToggleWatchlist(item.id)}
                              aria-label={starred ? `Unpin ${item.ticker}` : `Pin ${item.ticker}`}
                              className={`p-1 rounded hover:bg-white/[0.08] cursor-pointer ${
                                starred ? 'text-[#F59E0B]' : 'text-[#71717A]'
                              }`}
                            >
                              <Star className={`w-3.5 h-3.5 ${starred ? 'fill-current' : ''}`} />
                            </button>
                            <button
                              type="button"
                              onClick={() => launchSymbol(item.id)}
                              className="btn-tactile px-2 py-0.5 rounded border border-white/[0.1] bg-[#111114] hover:bg-[#18181C] text-[10.5px] font-mono text-[#F5F5F7] cursor-pointer"
                            >
                              Chart
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openGeminiWithPrompt(
                                  `Analyze ${item.ticker} (${item.name}): current technical trend, key support/resistance, and valuation outlook.`,
                                )
                              }
                              className="btn-tactile px-2 py-0.5 rounded border border-[#10B981]/30 bg-[#10B981]/10 hover:bg-[#10B981]/20 text-[10.5px] font-mono text-[#10B981] cursor-pointer"
                            >
                              Gemini
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* ── G. UPCOMING EARNINGS & MACRO EVENTS STRIP ── */}
        <section>
          <div className="flex items-center gap-2 mb-2.5">
            <CalendarClock className="w-3.5 h-3.5 text-[#10B981]" />
            <h2 className="text-[13px] font-semibold text-[#F5F5F7]">
              Upcoming Earnings &amp; Macro Catalysts
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {UPCOMING_MACRO_EVENTS.map((ev) => (
              <div
                key={ev.id}
                className="obsidian-card rounded-xl bg-[#0B0B0D] border border-white/[0.08] p-3.5 flex flex-col justify-between gap-2.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-[9.5px] font-mono font-semibold px-1.5 py-0.5 rounded bg-white/[0.06] text-[#A1A1AA]">
                      {ev.tag}
                    </span>
                    <span className="text-[10px] font-mono text-[#F59E0B]">{ev.countdown}</span>
                  </div>
                  <div className="text-[13px] font-semibold text-[#F5F5F7]">{ev.title}</div>
                  <div className="text-[11px] font-mono text-[#71717A] mt-0.5">{ev.dateLabel}</div>
                </div>
                <button
                  type="button"
                  onClick={() => openGeminiWithPrompt(ev.geminiPrompt)}
                  className="btn-tactile self-start inline-flex items-center gap-1 text-[11px] font-medium text-[#10B981] hover:underline cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" /> Ask Gemini Impact
                </button>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* ── STAGE 1 SLIDE-OVER GEMINI ANALYST DRAWER ── */}
      {geminiOpen && (
        <aside
          aria-label="Gemini Analyst Drawer"
          className="fixed top-[88px] right-0 bottom-0 w-full sm:w-[380px] bg-[#0B0B0D] border-l border-white/[0.12] z-50 flex flex-col shadow-2xl stage-enter"
        >
          <div className="h-[44px] px-3.5 border-b border-white/[0.08] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#10B981]" />
              <span className="text-[13px] font-semibold text-[#F5F5F7]">Gemini Market Analyst</span>
            </div>
            <button
              type="button"
              onClick={() => setGeminiOpen(false)}
              aria-label="Close Gemini drawer"
              className="p-1 rounded hover:bg-[#18181C] text-[#A1A1AA] hover:text-[#F5F5F7] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {chatMessages.length === 0 ? (
              <div className="text-[12px] text-[#A1A1AA] space-y-3 py-6">
                <p>Ask Gemini about any index, sector rotation, earnings catalyst, or equity setup.</p>
                <div className="flex flex-col gap-1.5">
                  {[
                    'Summarize today’s NIFTY 50 vs NASDAQ 100 positioning',
                    'Compare RELIANCE, TCS, and HDFCBANK valuation setups',
                    'Which sectors show breakout momentum right now?',
                  ].map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onAskGemini(q)}
                      className="btn-tactile text-left px-3 py-2 rounded-lg border border-white/[0.08] bg-[#111114] hover:border-[#10B981]/40 text-[11.5px] text-[#F5F5F7] cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-lg px-3 py-2 text-[12px] leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'u'
                      ? 'bg-[#10B981]/12 border border-[#10B981]/25 text-[#F5F5F7] ml-6'
                      : 'bg-[#111114] border border-white/[0.08] text-[#E4E4E7] mr-3'
                  }`}
                >
                  {msg.text}
                </div>
              ))
            )}
            {chatBusy && (
              <div className="rounded-lg p-3 border border-white/[0.08] skeleton-obsidian h-12" />
            )}
            <div ref={chatEndRef} />
          </div>

          <form onSubmit={handleGeminiSubmit} className="p-3 border-t border-white/[0.08] flex gap-2 shrink-0">
            <input
              type="text"
              value={geminiDraft}
              onChange={(e) => setGeminiDraft(e.target.value)}
              placeholder="Ask Gemini about markets..."
              className="flex-1 h-[36px] px-3 rounded-lg bg-[#111114] border border-white/[0.12] text-[12px] text-[#F5F5F7] placeholder:text-[#71717A] focus:outline-none focus:border-[#10B981]"
            />
            <button
              type="submit"
              disabled={chatBusy || !geminiDraft.trim()}
              aria-label="Send prompt"
              className="btn-tactile h-[36px] w-[36px] inline-flex items-center justify-center rounded-lg bg-[#10B981] text-[#050506] disabled:opacity-40 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </aside>
      )}
    </div>
  );
}

// Keep unused type export clean if referenced by parent
export type { MarketRegion };
