import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  FileText,
  Globe2,
  Search,
  Sparkles,
  Star,
  TrendingUp,
  X,
} from 'lucide-react';
import type { CompanyProfile, WebSourceLink } from '../finance/types.ts';
import { optionalAuthHeaders } from '../lib/firebase.ts';
import { fetchWithResilience, formatApiErrorMessage } from '../lib/apiClient.ts';
import type {
  MarketScope,
  MarketSearchCandidate,
  TimelineFilter,
  TimelinePreset,
} from '../server/marketSearch.ts';
import {
  addRecentSearch,
  buildSparkline,
  estimateDeltaPctFromSeed,
  getLogoUrlForTicker,
  getTickerMonogram,
  loadDailyRadar,
  matchesEquityScope,
  QUICK_EQUITY_CATALOG,
  readRecentSearches,
  removeRecentSearchById,
  writeRecentSearches,
  type QuickCatalogEquity,
  type RecentSearchItem,
  type SearchScopeTab,
} from './commandSearchHelpers.ts';

interface MarketSearchBarProps {
  companies: CompanyProfile[];
  activeCompanyId: string;
  activeCompanyTicker?: string;
  watchlistIds?: string[];
  onToggleWatchlist?: (id: string) => void;
  onSelectWorkspaceCompany: (id: string) => void;
  onLoadedWebCompany: (company: CompanyProfile, notice: string) => void;
  onAskCopilot: (question: string, companyOverride?: CompanyProfile, targetTickerHint?: string) => void;
  onUploadReport?: () => void;
  theme?: 'dark' | 'light';
}

interface UnifiedRow {
  key: string;
  kind: 'workspace' | 'catalog' | 'web' | 'gemini';
  ticker?: string;
  name: string;
  exchange?: string;
  market?: 'IN' | 'US';
  sector?: string;
  currency?: string;
  priceText?: string;
  changePct?: number;
  subtitle?: string;
  domain?: string;
  watchlistId?: string;
  workspaceCompany?: CompanyProfile;
  catalogItem?: QuickCatalogEquity;
  webCandidate?: MarketSearchCandidate;
  geminiPrompt?: string;
  isPrivateReport?: boolean;
}

const SCOPE_TABS: Array<{ id: SearchScopeTab; label: string; shortLabel: string }> = [
  { id: 'all', label: 'All', shortLabel: 'All' },
  { id: 'IN', label: 'India (NSE/BSE)', shortLabel: 'India' },
  { id: 'US', label: 'US (NYSE/NASDAQ)', shortLabel: 'US' },
  { id: 'reports', label: 'My Reports', shortLabel: 'Reports' },
  { id: 'gemini', label: 'Ask Gemini', shortLabel: 'Gemini' },
];

const TIMELINE_OPTIONS: Array<{ value: TimelinePreset; label: string }> = [
  { value: '3Y', label: '3Y' },
  { value: '5Y', label: '5Y' },
  { value: '7Y', label: '7Y' },
  { value: '10Y', label: '10Y' },
  { value: 'custom', label: 'Custom' },
];

function isSafeExternalLink(url?: string): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function CompanyLogo({ ticker, domain }: { ticker: string; domain?: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const url = getLogoUrlForTicker(ticker, domain);

  if (!url || failedUrl === url) {
    return (
      <div
        className="w-8 h-8 rounded-md shrink-0 flex items-center justify-center text-[10px] font-bold tracking-tight border num"
        style={{
          background: 'var(--mode-accent-soft)',
          borderColor: 'var(--mode-accent-border)',
          color: 'var(--mode-accent-text)',
        }}
        aria-hidden="true"
      >
        {getTickerMonogram(ticker)}
      </div>
    );
  }

  return (
    <div className="w-8 h-8 rounded-md shrink-0 bg-white/95 p-1 flex items-center justify-center border border-black/10 shadow-xs overflow-hidden">
      <img
        src={url}
        alt={`${ticker} logo`}
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(url)}
        className="w-full h-full object-contain"
        loading="lazy"
      />
    </div>
  );
}

function MiniSparkline({ seed, changePct }: { seed: string; changePct: number }) {
  const geom = useMemo(() => buildSparkline(seed, changePct, 60, 22, 16), [seed, changePct]);
  const stroke = geom.isUp ? 'var(--sem-pos)' : 'var(--sem-neg)';
  const fill = geom.isUp ? 'rgba(16, 185, 129, 0.16)' : 'rgba(224, 108, 117, 0.16)';

  return (
    <svg
      width="60"
      height="22"
      viewBox="0 0 60 22"
      className="shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <path d={geom.areaPath} fill={fill} />
      <path
        d={geom.linePath}
        fill="none"
        stroke={stroke}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function MarketSearchBar({
  companies,
  activeCompanyId,
  activeCompanyTicker = 'SIL',
  watchlistIds = [],
  onToggleWatchlist,
  onSelectWorkspaceCompany,
  onLoadedWebCompany,
  onAskCopilot,
  onUploadReport,
  theme = 'dark',
}: MarketSearchBarProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const currentYear = new Date().getFullYear();

  const [query, setQuery] = useState('');
  const [scopeTab, setScopeTab] = useState<SearchScopeTab>('all');
  const [timelinePreset, setTimelinePreset] = useState<TimelinePreset>('5Y');
  const [customStartYear, setCustomStartYear] = useState<number>(currentYear - 9);
  const [customEndYear, setCustomEndYear] = useState<number>(currentYear);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const [recentSearches, setRecentSearches] = useState<RecentSearchItem[]>(() =>
    readRecentSearches(),
  );
  const [dailyRadar, setDailyRadar] = useState(() => loadDailyRadar(activeCompanyTicker));

  const [searching, setSearching] = useState(false);
  const [loadingTicker, setLoadingTicker] = useState<string | null>(null);
  const [webResults, setWebResults] = useState<MarketSearchCandidate[]>([]);
  const [webCitations, setWebCitations] = useState<WebSourceLink[]>([]);
  const [lastSearchedQuery, setLastSearchedQuery] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setDailyRadar(loadDailyRadar(activeCompanyTicker));
  }, [activeCompanyTicker]);

  // '/' shortcut focuses live ticker search bar (Ctrl+K / Cmd+K belongs to GlobalCommandPalette)
  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      e.preventDefault();
      setOpen(true);
      window.requestAnimationFrame(() => inputRef.current?.focus());
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, []);

  // Close on outside click
  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, []);

  // Cancel any in-flight search request & debounce timer on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      searchAbortRef.current?.abort();
    };
  }, []);

  const trimmed = query.trim();
  const qLower = trimmed.toLowerCase();

  const activeTimeline: TimelineFilter =
    timelinePreset === 'custom'
      ? {
          preset: 'custom',
          startYear: Math.min(customStartYear, customEndYear),
          endYear: Math.max(customStartYear, customEndYear),
        }
      : { preset: timelinePreset };

  const timelineLabel =
    timelinePreset === 'custom'
      ? `${Math.min(customStartYear, customEndYear)}–${Math.max(customStartYear, customEndYear)}`
      : timelinePreset;

  function saveRecent(item: Omit<RecentSearchItem, 'id' | 'timestamp'>) {
    setRecentSearches((prev) => {
      const next = addRecentSearch(prev, item);
      writeRecentSearches(next);
      return next;
    });
  }

  function handleRemoveRecent(id: string) {
    setRecentSearches((prev) => {
      const next = removeRecentSearchById(prev, id);
      writeRecentSearches(next);
      return next;
    });
  }

  function handleClearHistory() {
    setRecentSearches([]);
    writeRecentSearches([]);
  }

  const effectiveMarketScope: MarketScope =
    scopeTab === 'IN' ? 'IN' : scopeTab === 'US' ? 'US' : 'ALL';

  async function runWebSearch(overrideQuery?: string, overrideMarket?: MarketScope, isDebounced = false) {
    const targetQ = (overrideQuery ?? query).trim();
    const targetMkt = overrideMarket ?? effectiveMarketScope;
    if (!targetQ || loadingTicker) return;
    if (!isDebounced && searching) return;

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    if (!isDebounced) {
      saveRecent({
        query: targetQ,
        label: targetQ,
        tab: scopeTab,
      });
    }

    setOpen(true);
    setSearching(true);
    setErrorMsg(null);
    setLastSearchedQuery(targetQ);

    try {
      const authHeaders = await optionalAuthHeaders();
      const params = new URLSearchParams({ q: targetQ, market: targetMkt });
      const resp = await fetchWithResilience(
        `/api/market/search?${params.toString()}`,
        { headers: authHeaders },
        { timeoutMs: 15000, retries: 1, signal: controller.signal },
      );
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || `Market search failed (${resp.status})`);
      }
      setWebResults(Array.isArray(json.candidates) ? json.candidates : []);
      setWebCitations(
        Array.isArray(json.citations)
          ? json.citations.filter((c: WebSourceLink) => isSafeExternalLink(c?.url))
          : [],
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setWebResults([]);
      setErrorMsg(formatApiErrorMessage(err, 'Web search failed.'));
    } finally {
      if (searchAbortRef.current === controller) {
        setSearching(false);
      }
    }
  }

  // 200ms debounced search as user types in market tabs
  useEffect(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (!open || scopeTab === 'gemini' || scopeTab === 'reports' || trimmed.length < 2 || loadingTicker) {
      return;
    }
    if (trimmed === lastSearchedQuery) return;
    debounceTimerRef.current = window.setTimeout(() => {
      void runWebSearch(trimmed, effectiveMarketScope, true);
    }, 200);
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [trimmed, open, scopeTab, effectiveMarketScope, lastSearchedQuery, loadingTicker]);

  async function handleLoadCandidate(candidate: {
    ticker: string;
    symbol?: string;
    name?: string;
    sector?: string;
    exchange?: string;
    market: 'IN' | 'US';
    query?: string;
  }) {
    if (loadingTicker) return;
    setLoadingTicker(candidate.ticker);
    setErrorMsg(null);

    saveRecent({
      query: candidate.ticker,
      label: candidate.name || candidate.ticker,
      ticker: candidate.ticker,
      exchange: candidate.exchange,
      market: candidate.market,
      tab: candidate.market,
    });

    try {
      const authHeaders = await optionalAuthHeaders();
      const resp = await fetchWithResilience(
        '/api/market/load',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({
            ...candidate,
            timeline: activeTimeline,
          }),
        },
        { timeoutMs: 25000, retries: 1 },
      );
      const json = await resp.json();
      if (!resp.ok || !json.company) {
        throw new Error(json.error || `Could not load ${candidate.ticker}`);
      }
      onLoadedWebCompany(json.company as CompanyProfile, json.notice || `Loaded ${candidate.ticker}`);
      setQuery('');
      setOpen(false);
    } catch (err) {
      setErrorMsg(formatApiErrorMessage(err, 'Failed to load company financials.'));
    } finally {
      setLoadingTicker(null);
    }
  }

  function handleAskGemini(promptText: string, companyOverride?: CompanyProfile, targetTickerHint?: string) {
    const clean = promptText.trim();
    if (!clean) return;
    saveRecent({ query: clean, label: clean, tab: 'gemini', ticker: targetTickerHint ?? companyOverride?.ticker });
    onAskCopilot(clean, companyOverride, targetTickerHint);
    setQuery('');
    setOpen(false);
  }

  async function handleAskGeminiForCandidate(
    candidate: {
      ticker: string;
      symbol?: string;
      name?: string;
      sector?: string;
      exchange?: string;
      market: 'IN' | 'US';
      workspaceCompany?: CompanyProfile;
    },
    promptText: string,
  ) {
    const cleanTicker = candidate.ticker.toUpperCase().replace(/\.(NS|BO)$/i, '');
    // 1. Reuse existing workspace company if already present
    const existing =
      candidate.workspaceCompany ??
      companies.find(
        (c) =>
          c.ticker.toUpperCase().replace(/\.(NS|BO)$/i, '') === cleanTicker &&
          !c.isIllustrativeDemo,
      ) ??
      companies.find(
        (c) => c.ticker.toUpperCase().replace(/\.(NS|BO)$/i, '') === cleanTicker,
      );

    if (existing) {
      onSelectWorkspaceCompany(existing.id);
      handleAskGemini(promptText, existing, existing.ticker);
      return;
    }

    // 2. Otherwise fetch live/stored financials first so Gemini gets the right company payload
    setLoadingTicker(candidate.ticker);
    setErrorMsg(null);
    try {
      const authHeaders = await optionalAuthHeaders();
      const resp = await fetchWithResilience(
        '/api/market/load',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({
            ticker: candidate.ticker,
            symbol: candidate.symbol,
            name: candidate.name,
            sector: candidate.sector,
            exchange: candidate.exchange,
            market: candidate.market,
            query: candidate.name || candidate.ticker,
            timeline: activeTimeline,
          }),
        },
        { timeoutMs: 25000, retries: 1 },
      );
      const json = await resp.json();
      if (resp.ok && json.company) {
        const loaded = json.company as CompanyProfile;
        onLoadedWebCompany(loaded, json.notice || `Loaded ${candidate.ticker}`);
        handleAskGemini(promptText, loaded, loaded.ticker);
        return;
      }
    } catch {
      // Fall through to general market context query tagged with the requested ticker
    } finally {
      setLoadingTicker(null);
    }

    handleAskGemini(promptText, undefined, candidate.ticker);
  }

  // Build unified scoped result rows for keyboard navigation
  const unifiedRows = useMemo<UnifiedRow[]>(() => {
    const rows: UnifiedRow[] = [];

    if (scopeTab === 'gemini') {
      if (trimmed) {
        rows.push({
          key: `gemini-${trimmed}`,
          kind: 'gemini',
          name: `Ask Gemini: “${trimmed}”`,
          subtitle: 'Grounded analysis from active statements, ratios & DCF model',
          geminiPrompt: trimmed,
        });
      }
      for (const p of dailyRadar.prompts) {
        rows.push({
          key: `prompt-${p}`,
          kind: 'gemini',
          name: p,
          subtitle: 'Daily AI suggestion · Routes directly to Gemini Flash',
          geminiPrompt: p,
        });
      }
      return rows;
    }

    // 1. Workspace / My Reports matches (strictly scoped by exchange/currency/ticker/private status)
    if (scopeTab === 'all' || scopeTab === 'reports' || scopeTab === 'IN' || scopeTab === 'US') {
      const filteredWs = companies.filter((c) => {
        const hasWebSources = Array.isArray(c.sourceUrls) && c.sourceUrls.length > 0;
        if (
          !matchesEquityScope(
            {
              ticker: c.ticker,
              exchange: c.exchange,
              currency: c.currency,
              market: c.market,
              isIllustrativeDemo: c.isIllustrativeDemo,
              hasWebSources,
            },
            scopeTab,
          )
        ) {
          return false;
        }
        if (!qLower) return true;
        return (
          c.ticker.toLowerCase().includes(qLower) ||
          c.name.toLowerCase().includes(qLower) ||
          c.sector.toLowerCase().includes(qLower)
        );
      });

      const showWs = scopeTab === 'reports' ? filteredWs : filteredWs.slice(0, trimmed ? 4 : 3);
      for (const c of showWs) {
        const px = c.assumptions.px;
        const sym = c.currency === 'USD' ? '$' : '₹';
        rows.push({
          key: `ws-${c.id}`,
          kind: 'workspace',
          ticker: c.ticker,
          name: c.name,
          exchange: c.exchange || (c.market === 'US' ? 'NASDAQ' : 'NSE'),
          market: (c.market === 'US' ? 'US' : 'IN'),
          sector: c.sector,
          currency: c.currency,
          priceText: Number.isFinite(px) && px > 0 ? `${sym}${px.toLocaleString('en-US', { maximumFractionDigits: 2 })}` : undefined,
          changePct: estimateDeltaPctFromSeed(c.ticker),
          subtitle: `${c.years.length}Y · ${c.accountingStandard} · ${c.isIllustrativeDemo ? 'Demo Report' : 'Private Filing'}`,
          watchlistId: c.id,
          workspaceCompany: c,
          isPrivateReport: !c.isIllustrativeDemo,
        });
      }
    }

    if (scopeTab === 'reports') return rows;

    // 2. Live Web results (strictly filtered by active tab)
    const filteredWeb = webResults.filter((cand) =>
      matchesEquityScope(
        {
          ticker: cand.ticker,
          exchange: cand.exchange,
          currency: cand.currency,
          market: cand.market,
        },
        scopeTab,
      ),
    );
    for (const cand of filteredWeb) {
      const sym = cand.currency === 'USD' ? '$' : '₹';
      rows.push({
        key: `web-${cand.market}-${cand.exchange}-${cand.ticker}`,
        kind: 'web',
        ticker: cand.ticker,
        name: cand.name,
        exchange: cand.exchange,
        market: cand.market,
        sector: cand.sector,
        currency: cand.currency,
        priceText:
          cand.latestPrice !== undefined
            ? `${sym}${cand.latestPrice.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
            : undefined,
        changePct: estimateDeltaPctFromSeed(cand.ticker),
        subtitle: `${cand.accountingStandard} · ${cand.currency} ${cand.unitLabel}`,
        webCandidate: cand,
      });
    }

    // 3. Instant Quick Equity Catalog matches (also populates filtered suggestions when input is empty on IN/US tabs)
    const existingTickers = new Set(rows.map((r) => r.ticker?.toUpperCase()));
    const catalogMatches = QUICK_EQUITY_CATALOG.filter((eq) => {
      if (existingTickers.has(eq.ticker.toUpperCase())) return false;
      if (
        !matchesEquityScope(
          {
            ticker: eq.ticker,
            exchange: eq.exchange,
            currency: eq.currency,
            market: eq.market,
          },
          scopeTab,
        )
      ) {
        return false;
      }
      if (!qLower) return scopeTab === 'IN' || scopeTab === 'US';
      return (
        eq.ticker.toLowerCase().includes(qLower) ||
        eq.symbol.toLowerCase().includes(qLower) ||
        eq.name.toLowerCase().includes(qLower) ||
        eq.sector.toLowerCase().includes(qLower)
      );
    });
    for (const eq of catalogMatches.slice(0, trimmed ? 6 : 5)) {
      const sym = eq.currency === 'USD' ? '$' : '₹';
      rows.push({
        key: `cat-${eq.ticker}`,
        kind: 'catalog',
        ticker: eq.ticker,
        name: eq.name,
        exchange: eq.exchange,
        market: eq.market,
        sector: eq.sector,
        currency: eq.currency,
        priceText: `${sym}${eq.price.toLocaleString('en-US', { maximumFractionDigits: 2 })}`,
        changePct: eq.changePct,
        subtitle: eq.radarNote,
        domain: eq.domain,
        catalogItem: eq,
      });
    }

    return rows;
  }, [companies, webResults, scopeTab, trimmed, qLower, dailyRadar.prompts]);

  // Strictly filtered Daily AI Radar movers for active scope tab
  const scopedRadarMovers = useMemo(() => {
    if (scopeTab === 'all') return dailyRadar.movers;
    if (scopeTab === 'IN' || scopeTab === 'US') {
      const matchingCatalog = QUICK_EQUITY_CATALOG.filter((eq) =>
        matchesEquityScope(
          { ticker: eq.ticker, exchange: eq.exchange, currency: eq.currency, market: eq.market },
          scopeTab,
        ),
      );
      const fromDaily = dailyRadar.movers.filter((eq) =>
        matchesEquityScope(
          { ticker: eq.ticker, exchange: eq.exchange, currency: eq.currency, market: eq.market },
          scopeTab,
        ),
      );
      const seen = new Set(fromDaily.map((e) => e.ticker));
      return [...fromDaily, ...matchingCatalog.filter((e) => !seen.has(e.ticker))].slice(0, 4);
    }
    return [];
  }, [dailyRadar.movers, scopeTab]);

  const scopedRadarPrompts = useMemo(() => {
    if (scopeTab === 'IN') {
      return [
        'Compare TCS vs INFY EBIT margins',
        'Analyse RELIANCE.NS FCF & Jio ARPU levers',
        'Check HDFCBANK deposit growth & ROE trends',
      ];
    }
    if (scopeTab === 'US') {
      return [
        'Compare AAPL vs NVDA gross margins',
        'Analyse MSFT Azure capex vs FCF yield',
        'Compare GOOGL vs AMZN operating leverage',
      ];
    }
    return dailyRadar.prompts;
  }, [scopeTab, dailyRadar.prompts]);

  const scopedRecentSearches = useMemo(() => {
    if (scopeTab === 'all') return recentSearches;
    if (scopeTab === 'gemini') return recentSearches.filter((r) => r.tab === 'gemini');
    if (scopeTab === 'reports') return recentSearches.filter((r) => r.tab === 'reports');
    return recentSearches.filter((r) =>
      r.tab === 'gemini'
        ? false
        : matchesEquityScope(
            { ticker: r.ticker, exchange: r.exchange, market: r.market },
            scopeTab,
          ),
    );
  }, [recentSearches, scopeTab]);

  useEffect(() => {
    setActiveIndex(0);
  }, [trimmed, scopeTab, webResults.length]);

  function activateRow(row: UnifiedRow) {
    if (row.kind === 'workspace' && row.workspaceCompany) {
      saveRecent({
        query: row.workspaceCompany.ticker,
        label: row.workspaceCompany.name,
        ticker: row.workspaceCompany.ticker,
        exchange: row.exchange,
        market: row.market,
        tab: scopeTab,
      });
      onSelectWorkspaceCompany(row.workspaceCompany.id);
      setQuery('');
      setOpen(false);
    } else if (row.kind === 'catalog' && row.catalogItem) {
      handleLoadCandidate({
        ticker: row.catalogItem.ticker,
        symbol: row.catalogItem.symbol,
        name: row.catalogItem.name,
        sector: row.catalogItem.sector,
        exchange: row.catalogItem.exchange,
        market: row.catalogItem.market,
        query: row.catalogItem.name,
      });
    } else if (row.kind === 'web' && row.webCandidate) {
      handleLoadCandidate({
        ticker: row.webCandidate.ticker,
        symbol: row.webCandidate.symbol,
        name: row.webCandidate.name,
        sector: row.webCandidate.sector,
        exchange: row.webCandidate.exchange,
        market: row.webCandidate.market,
        query: trimmed || row.webCandidate.name,
      });
    } else if (row.kind === 'gemini' && row.geminiPrompt) {
      handleAskGemini(row.geminiPrompt);
    }
  }

  function handleInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      inputRef.current?.blur();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      if (unifiedRows.length > 0) {
        setActiveIndex((prev) => (prev + 1) % unifiedRows.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      if (unifiedRows.length > 0) {
        setActiveIndex((prev) => (prev - 1 + unifiedRows.length) % unifiedRows.length);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (scopeTab === 'gemini' && trimmed) {
        handleAskGemini(trimmed);
      } else if (open && unifiedRows[activeIndex]) {
        activateRow(unifiedRows[activeIndex]);
      } else if (trimmed) {
        runWebSearch();
      }
    }
  }

  const isLight = theme === 'light';
  const popoverSurface = isLight
    ? 'shadow-[0_24px_60px_rgba(15,23,42,0.12)]'
    : 'shadow-[0_24px_64px_rgba(0,0,0,0.62)]';

  return (
    <div
      ref={containerRef}
      className="relative w-full max-w-xl xl:max-w-2xl mx-auto min-w-0"
    >
      {/* Sleek Pill-Shaped Command Search Input */}
      <div
        className="flex items-center gap-2 rounded-full border px-3.5 h-[38px] transition-all duration-150 focus-within:shadow-[0_0_0_3px_var(--mode-accent-soft)]"
        style={{
          background: 'var(--bg-base)',
          borderColor: open ? 'var(--mode-accent-border)' : 'var(--border-strong)',
        }}
      >
        <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />

        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls="finlytics-command-popover"
          aria-label="Global command search for tickers, reports, or Ask Gemini"
          placeholder={
            scopeTab === 'gemini'
              ? 'Ask Gemini about margins, DCF, debt, or risks…'
              : scopeTab === 'reports'
                ? 'Filter your uploaded company reports & filings…'
                : 'Search tickers, filings, or ask Gemini…'
          }
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setErrorMsg(null);
          }}
          onKeyDown={handleInputKeyDown}
          className="cmd-search-input flex-1 min-w-0 bg-transparent border-0 text-[13px] focus:outline-none"
          style={{ color: 'var(--tx)' }}
        />

        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setWebResults([]);
              setLastSearchedQuery('');
              setErrorMsg(null);
              inputRef.current?.focus();
            }}
            aria-label="Clear search query"
            className="p-1 rounded hover:bg-white/10 cursor-pointer border-0 bg-transparent"
            style={{ color: 'var(--mut)' }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}

        <kbd
          className="hidden sm:inline-flex items-center justify-center rounded-full border px-2 py-0.5 text-[10px] font-medium num shrink-0"
          title="Press / to search tickers"
          style={{
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-muted)',
            background: 'var(--bg-elevated)',
          }}
        >
          /
        </kbd>
      </div>

      {/* Expanded Global Command Popover */}
      {open && (
        <div
          id="finlytics-command-popover"
          role="dialog"
          aria-label="Global Command Search"
          className={`modal-enter absolute left-1/2 -translate-x-1/2 top-full mt-2 w-[min(680px,calc(100vw-24px))] max-h-[78vh] overflow-y-auto rounded-[12px] border backdrop-blur-xl z-50 p-3 space-y-3 ${popoverSurface}`}
          style={{
            background: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          {/* Scoped Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b" style={{ borderColor: 'var(--line)' }}>
            <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Search scope tabs">
              {SCOPE_TABS.map((tab) => {
                const isActive = scopeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => {
                      setScopeTab(tab.id);
                      if (trimmed && (tab.id === 'IN' || tab.id === 'US')) {
                        runWebSearch(trimmed, tab.id);
                      }
                    }}
                    className="px-2.5 py-1 rounded-[6px] text-[11.5px] font-medium border cursor-pointer transition-colors whitespace-nowrap"
                    style={
                      isActive
                        ? {
                            background: 'var(--mode-accent-soft)',
                            borderColor: 'var(--mode-accent-border)',
                            color: 'var(--mode-accent-text)',
                          }
                        : {
                            background: 'transparent',
                            borderColor: 'transparent',
                            color: 'var(--mut)',
                          }
                    }
                  >
                    <span className="hidden sm:inline">{tab.label}</span>
                    <span className="sm:hidden">{tab.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            {/* Compact Timeline selector */}
            {scopeTab !== 'gemini' && scopeTab !== 'reports' && (
              <div className="flex items-center gap-1">
                {TIMELINE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTimelinePreset(opt.value)}
                    className="px-1.5 py-0.5 rounded text-[10.5px] num border cursor-pointer transition-colors"
                    style={
                      timelinePreset === opt.value
                        ? {
                            background: 'var(--surface-hover)',
                            borderColor: 'var(--mode-accent-border)',
                            color: 'var(--tx-strong)',
                          }
                        : {
                            background: 'transparent',
                            borderColor: 'transparent',
                            color: 'var(--mut)',
                          }
                    }
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {timelinePreset === 'custom' && scopeTab !== 'gemini' && scopeTab !== 'reports' && (
            <div className="flex flex-wrap items-center gap-2 text-xs px-1">
              <label className="inline-flex items-center gap-1.5" style={{ color: 'var(--mut)' }}>
                From FY
                <input
                  type="number"
                  min={2010}
                  max={currentYear}
                  value={customStartYear}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (Number.isFinite(v)) setCustomStartYear(v);
                  }}
                  className="fs-input num w-[72px] py-0.5 px-1.5 text-xs"
                />
              </label>
              <label className="inline-flex items-center gap-1.5" style={{ color: 'var(--mut)' }}>
                To FY
                <input
                  type="number"
                  min={2010}
                  max={currentYear + 1}
                  value={customEndYear}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (Number.isFinite(v)) setCustomEndYear(v);
                  }}
                  className="fs-input num w-[72px] py-0.5 px-1.5 text-xs"
                />
              </label>
            </div>
          )}

          {loadingTicker && (
            <div
              className="rounded-[8px] border px-3 py-2.5 text-xs"
              style={{ borderColor: 'var(--mode-accent-border)', background: 'var(--mode-accent-soft)' }}
            >
              <div className="font-medium" style={{ color: 'var(--tx-strong)' }}>
                Loading {timelineLabel} audited filings & market data for {loadingTicker}…
              </div>
              <div className="load-bar mt-2">
                <i style={{ width: '72%' }} />
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              className="text-xs border rounded-[7px] px-3 py-2"
              style={{
                color: 'var(--sem-neg)',
                borderColor: 'var(--sem-neg-border)',
                background: 'var(--sem-neg-bg)',
              }}
            >
              {errorMsg}
            </div>
          )}

          {/* Action Bar when user has typed something */}
          {trimmed && scopeTab !== 'gemini' && scopeTab !== 'reports' && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                className="flex-1 inline-flex items-center justify-between gap-2 px-3 py-1.5 rounded-[7px] text-xs font-medium border cursor-pointer transition-colors"
                style={{
                  background: 'var(--mode-accent-soft)',
                  borderColor: 'var(--mode-accent-border)',
                  color: 'var(--tx-strong)',
                }}
                disabled={searching || Boolean(loadingTicker)}
                onClick={() => runWebSearch()}
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Globe2 className="w-3.5 h-3.5 shrink-0" />
                  {searching
                    ? `Searching ${effectiveMarketScope === 'ALL' ? 'India & US' : effectiveMarketScope} filings…`
                    : `Search live ${effectiveMarketScope === 'ALL' ? 'NSE/BSE + US' : effectiveMarketScope} filings for “${trimmed}”`}
                </span>
                <span className="text-[10.5px] opacity-75 shrink-0">Enter</span>
              </button>

              <button
                type="button"
                onClick={() => handleAskGemini(trimmed)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] text-xs font-medium border cursor-pointer transition-colors"
                style={{
                  background: 'var(--surface)',
                  borderColor: 'var(--line)',
                  color: 'var(--tx)',
                }}
              >
                <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--mode-accent-text)' }} />
                Ask Gemini
              </button>
            </div>
          )}

          {/* Empty Input: Recent Searches + Daily AI Radar & Suggestions */}
          {!trimmed && scopeTab !== 'gemini' && scopeTab !== 'reports' && (
            <div className="space-y-3">
              {/* Clearable Recent Searches */}
              {scopedRecentSearches.length > 0 && (
                <div>
                  <div className="flex items-center justify-between px-1 mb-1.5">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--mut)' }}>
                      <Clock className="w-3 h-3" />
                      Recent Searches
                    </span>
                    <button
                      type="button"
                      onClick={handleClearHistory}
                      className="text-[11px] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                      style={{ color: 'var(--mut)' }}
                    >
                      Clear history
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {scopedRecentSearches.map((item) => (
                      <div
                        key={item.id}
                        className="inline-flex items-center gap-1 rounded-[6px] border pl-2.5 pr-1 py-1 text-xs"
                        style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (item.tab === 'gemini') {
                              handleAskGemini(item.query);
                            } else {
                              setQuery(item.ticker || item.query);
                              runWebSearch(item.ticker || item.query, item.market || 'ALL');
                            }
                          }}
                          className="bg-transparent border-0 p-0 cursor-pointer text-xs truncate max-w-[180px]"
                          style={{ color: 'var(--tx)' }}
                        >
                          {item.ticker ? `${item.ticker} · ` : ''}
                          {item.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveRecent(item.id)}
                          aria-label={`Remove ${item.label} from history`}
                          className="p-0.5 rounded hover:bg-white/10 bg-transparent border-0 cursor-pointer"
                          style={{ color: 'var(--mut)' }}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Daily AI Radar & Suggestions (strictly filtered by active tab) */}
              {scopedRadarMovers.length > 0 && (
              <div>
                <div className="flex items-center justify-between px-1 mb-1.5">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--mut)' }}>
                    <TrendingUp className="w-3 h-3" style={{ color: 'var(--mode-accent-text)' }} />
                    Daily AI Radar &amp; Suggestions
                    {scopeTab === 'IN' ? ' · India' : scopeTab === 'US' ? ' · US' : ''}
                  </span>
                  <span className="text-[10.5px] num" style={{ color: 'var(--mut)' }}>
                    Refreshed {dailyRadar.dateKey}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {scopedRadarMovers.map((eq) => {
                    const sym = eq.currency === 'USD' ? '$' : '₹';
                    const isUp = eq.changePct >= 0;
                    const wsMatch = companies.find(
                      (c) => c.ticker.toUpperCase() === eq.ticker.toUpperCase(),
                    );
                    const starred = wsMatch ? watchlistIds.includes(wsMatch.id) : false;

                    return (
                      <div
                        key={eq.ticker}
                        onClick={() =>
                          handleLoadCandidate({
                            ticker: eq.ticker,
                            symbol: eq.symbol,
                            name: eq.name,
                            sector: eq.sector,
                            exchange: eq.exchange,
                            market: eq.market,
                            query: eq.name,
                          })
                        }
                        className="group flex flex-col gap-1.5 rounded-[8px] border p-2.5 cursor-pointer transition-colors"
                        style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <CompanyLogo ticker={eq.ticker} domain={eq.domain} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-semibold num" style={{ color: 'var(--tx-strong)' }}>
                                  {eq.ticker}
                                </span>
                                <span
                                  className="text-[9.5px] px-1 py-0.2 rounded border num"
                                  style={{ borderColor: 'var(--line)', color: 'var(--mut)' }}
                                >
                                  {eq.exchange}
                                </span>
                              </div>
                              <div className="text-[11px] truncate" style={{ color: 'var(--mut)' }}>
                                {eq.sector}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <MiniSparkline seed={`radar-${eq.ticker}`} changePct={eq.changePct} />
                            <div className="text-right">
                              <div className="text-[11.5px] font-medium num" style={{ color: 'var(--tx-strong)' }}>
                                {sym}{eq.price.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                              </div>
                              <div
                                className="text-[10.5px] num"
                                style={{ color: isUp ? 'var(--sem-pos)' : 'var(--sem-neg)' }}
                              >
                                {isUp ? '+' : ''}
                                {eq.changePct.toFixed(2)}%
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10.5px] truncate" style={{ color: 'var(--mut)' }}>
                            {eq.radarNote}
                          </span>
                          <div className="hidden group-hover:flex items-center gap-1 shrink-0">
                            {wsMatch && onToggleWatchlist && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleWatchlist(wsMatch.id);
                                }}
                                aria-label="Toggle watchlist"
                                className="p-1 rounded border cursor-pointer"
                                style={{ borderColor: 'var(--line)', background: 'var(--panel)' }}
                              >
                                <Star className={`w-3 h-3 ${starred ? 'fill-amber-400 text-amber-400' : ''}`} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAskGeminiForCandidate(
                                  {
                                    ticker: eq.ticker,
                                    symbol: eq.symbol,
                                    name: eq.name,
                                    sector: eq.sector,
                                    exchange: eq.exchange,
                                    market: eq.market,
                                    workspaceCompany: wsMatch,
                                  },
                                  `Summarise ${eq.name} (${eq.ticker}) outlook, margins, and valuation.`,
                                );
                              }}
                              className="px-1.5 py-0.5 rounded border text-[10px] font-medium cursor-pointer whitespace-nowrap"
                              style={{
                                borderColor: 'var(--mode-accent-border)',
                                background: 'var(--mode-accent-soft)',
                                color: 'var(--mode-accent-text)',
                              }}
                            >
                              Ask Gemini
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Smart One-Tap AI Prompts */}
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {scopedRadarPrompts.map((promptText) => (
                    <button
                      key={promptText}
                      type="button"
                      onClick={() => handleAskGemini(promptText)}
                      className="inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors"
                      style={{
                        background: 'var(--panel)',
                        borderColor: 'var(--line)',
                        color: 'var(--tx)',
                      }}
                    >
                      <Sparkles className="w-3 h-3 shrink-0" style={{ color: 'var(--mode-accent-text)' }} />
                      {promptText}
                    </button>
                  ))}
                </div>
              </div>
              )}
            </div>
          )}

          {/* Unified Interactive Results List */}
          {unifiedRows.length > 0 && (
            <div>
              <div className="flex items-center justify-between px-1 mb-1.5">
                <span className="text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--mut)' }}>
                  {scopeTab === 'gemini'
                    ? 'Ask Gemini'
                    : scopeTab === 'reports'
                      ? `My Reports (${unifiedRows.length})`
                      : `Results (${unifiedRows.length})`}
                </span>
                {searching && (
                  <span className="text-[11px]" style={{ color: 'var(--mode-accent-text)' }}>
                    Fetching live filings…
                  </span>
                )}
              </div>

              <div className="space-y-1">
                {unifiedRows.map((row, idx) => {
                  const selected = idx === activeIndex;
                  const isUp = (row.changePct ?? 0) >= 0;
                  const isStarred = row.watchlistId
                    ? watchlistIds.includes(row.watchlistId)
                    : false;

                  if (row.kind === 'gemini') {
                    return (
                      <button
                        key={row.key}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => activateRow(row)}
                        className="w-full text-left flex items-center gap-3 px-3 py-2.5 rounded-[8px] border cursor-pointer transition-colors"
                        style={
                          selected
                            ? {
                                background: 'var(--mode-accent-soft)',
                                borderColor: 'var(--mode-accent-border)',
                              }
                            : {
                                background: 'var(--surface)',
                                borderColor: 'var(--line)',
                              }
                        }
                      >
                        <div
                          className="w-8 h-8 rounded-[7px] shrink-0 flex items-center justify-center border"
                          style={{
                            background: 'var(--mode-accent-soft)',
                            borderColor: 'var(--mode-accent-border)',
                            color: 'var(--mode-accent-text)',
                          }}
                        >
                          <Sparkles className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium truncate" style={{ color: 'var(--tx-strong)' }}>
                            {row.name}
                          </div>
                          <div className="text-[11px] truncate" style={{ color: 'var(--mut)' }}>
                            {row.subtitle}
                          </div>
                        </div>
                        <span className="text-[11px] shrink-0" style={{ color: 'var(--mode-accent-text)' }}>
                          Ask →
                        </span>
                      </button>
                    );
                  }

                  return (
                    <div
                      key={row.key}
                      role="option"
                      aria-selected={selected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => activateRow(row)}
                      className="group flex items-center justify-between gap-3 px-2.5 py-2 rounded-[8px] border cursor-pointer transition-colors"
                      style={
                        selected
                          ? {
                              background: 'var(--surface-hover)',
                              borderColor: 'var(--mode-accent-border)',
                            }
                          : {
                              background: 'var(--surface)',
                              borderColor: row.workspaceCompany?.id === activeCompanyId ? 'var(--mode-accent-border)' : 'var(--line)',
                            }
                      }
                    >
                      {/* Left: Logo + Identity */}
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {row.isPrivateReport ? (
                          <div
                            className="w-8 h-8 rounded-[7px] shrink-0 flex items-center justify-center border"
                            style={{
                              background: 'var(--mode-accent-soft)',
                              borderColor: 'var(--mode-accent-border)',
                              color: 'var(--mode-accent-text)',
                            }}
                          >
                            <FileText className="w-4 h-4" />
                          </div>
                        ) : (
                          <CompanyLogo ticker={row.ticker || row.name} domain={row.domain} />
                        )}

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-semibold num" style={{ color: 'var(--tx-strong)' }}>
                              {row.ticker}
                            </span>
                            {row.exchange && (
                              <span
                                className="text-[9.5px] px-1.5 py-0.2 rounded border num"
                                style={{ borderColor: 'var(--line)', color: 'var(--mut)' }}
                              >
                                {row.exchange}
                              </span>
                            )}
                            {row.sector && (
                              <span className="hidden sm:inline text-[10.5px]" style={{ color: 'var(--mut)' }}>
                                {row.sector}
                              </span>
                            )}
                          </div>
                          <div className="text-[11.5px] truncate" style={{ color: 'var(--tx)' }}>
                            {row.name}
                          </div>
                        </div>
                      </div>

                      {/* Right: Sparkline + Price + Hover Quick Actions */}
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="hidden group-hover:flex items-center gap-1">
                          {row.watchlistId && onToggleWatchlist && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleWatchlist(row.watchlistId!);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-[5px] border text-[10.5px] font-medium cursor-pointer"
                              style={{
                                borderColor: 'var(--line)',
                                background: 'var(--panel)',
                                color: isStarred ? 'var(--sem-warn)' : 'var(--text-primary)',
                              }}
                            >
                              <Star className={`w-3 h-3 ${isStarred ? 'fill-amber-400 text-amber-400' : ''}`} />
                              {isStarred ? 'Saved' : 'Watchlist'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const promptText = `Analyse ${row.name} (${row.ticker}): revenue trend, margins, balance sheet & valuation.`;
                              if (row.workspaceCompany) {
                                onSelectWorkspaceCompany(row.workspaceCompany.id);
                                handleAskGemini(promptText, row.workspaceCompany, row.workspaceCompany.ticker);
                              } else if (row.catalogItem) {
                                handleAskGeminiForCandidate(row.catalogItem, promptText);
                              } else if (row.webCandidate) {
                                handleAskGeminiForCandidate(row.webCandidate, promptText);
                              } else {
                                handleAskGemini(promptText, undefined, row.ticker);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-[5px] border text-[10.5px] font-medium cursor-pointer"
                            style={{
                              borderColor: 'var(--mode-accent-border)',
                              background: 'var(--mode-accent-soft)',
                              color: 'var(--mode-accent-text)',
                            }}
                          >
                            <Sparkles className="w-3 h-3" />
                            Ask Gemini
                          </button>
                        </div>

                        {row.changePct !== undefined && (
                          <div className="hidden sm:block">
                            <MiniSparkline seed={row.key} changePct={row.changePct} />
                          </div>
                        )}

                        {row.priceText ? (
                          <div className="text-right min-w-[66px]">
                            <div className="text-xs font-medium num" style={{ color: 'var(--tx-strong)' }}>
                              {row.priceText}
                            </div>
                            {row.changePct !== undefined && (
                              <div
                                className="text-[10.5px] num"
                                style={{ color: isUp ? 'var(--sem-pos)' : 'var(--sem-neg)' }}
                              >
                                {isUp ? '+' : ''}
                                {row.changePct.toFixed(2)}%
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] font-medium" style={{ color: 'var(--mode-accent-text)' }}>
                            Open →
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {scopeTab === 'reports' && unifiedRows.length === 0 && (
            <div
              className="rounded-[8px] border px-4 py-6 text-center space-y-2.5"
              style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
            >
              <FileText className="w-5 h-5 mx-auto" style={{ color: 'var(--mut)' }} />
              <div className="text-xs font-medium" style={{ color: 'var(--tx-strong)' }}>
                No private company reports uploaded yet
              </div>
              <p className="text-[11px] m-0" style={{ color: 'var(--mut)' }}>
                Upload your Balance Sheet, P&amp;L, or Excel workbook to search it here.
              </p>
              {onUploadReport && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onUploadReport();
                  }}
                  className="btn pri text-xs py-1.5 px-3"
                >
                  + Upload Report
                </button>
              )}
            </div>
          )}

          {scopeTab !== 'reports' && trimmed && !searching && unifiedRows.length === 0 && (
            <div className="text-xs px-2 py-4 text-center" style={{ color: 'var(--mut)' }}>
              No local matches for “{trimmed}”. Press <strong style={{ color: 'var(--tx)' }}>Enter</strong> to search live NSE/BSE &amp; US filings.
            </div>
          )}

          {webCitations.length > 0 && (
            <div className="flex flex-wrap gap-2 px-1 pt-2 border-t text-[11px]" style={{ borderColor: 'var(--line)', color: 'var(--mut)' }}>
              <span>Sources:</span>
              {webCitations.slice(0, 3).map((cite) => (
                <a
                  key={cite.url}
                  href={cite.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:opacity-80 truncate max-w-[160px]"
                  style={{ color: 'var(--tx)' }}
                >
                  {cite.title}
                </a>
              ))}
            </div>
          )}

          {/* Footer keyboard hint */}
          <div
            className="flex items-center justify-between pt-2 border-t text-[10.5px]"
            style={{ borderColor: 'var(--line)', color: 'var(--mut)' }}
          >
            <div className="flex items-center gap-3">
              <span>↑↓ Navigate</span>
              <span>↵ Select</span>
              <span>Esc Close</span>
            </div>
            <span>Timeline: {timelineLabel}</span>
          </div>
        </div>
      )}
    </div>
  );
}
