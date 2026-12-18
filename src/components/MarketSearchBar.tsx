import { useEffect, useRef, useState } from 'react';
import type { CompanyProfile, WebSourceLink } from '../finance/types.ts';
import { optionalAuthHeaders } from '../lib/firebase.ts';
import type {
  MarketScope,
  MarketSearchCandidate,
  TimelineFilter,
  TimelinePreset,
} from '../server/marketSearch.ts';

interface MarketSearchBarProps {
  companies: CompanyProfile[];
  activeCompanyId: string;
  onSelectWorkspaceCompany: (id: string) => void;
  onLoadedWebCompany: (company: CompanyProfile, notice: string) => void;
  onAskCopilot: (question: string) => void;
}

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

export function MarketSearchBar({
  companies,
  activeCompanyId,
  onSelectWorkspaceCompany,
  onLoadedWebCompany,
  onAskCopilot,
}: MarketSearchBarProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const currentYear = new Date().getFullYear();

  const [query, setQuery] = useState('');
  const [market, setMarket] = useState<MarketScope>('ALL');
  const [timelinePreset, setTimelinePreset] = useState<TimelinePreset>('5Y');
  const [customStartYear, setCustomStartYear] = useState<number>(currentYear - 9);
  const [customEndYear, setCustomEndYear] = useState<number>(currentYear);
  const [open, setOpen] = useState(false);

  const [searching, setSearching] = useState(false);
  const [loadingTicker, setLoadingTicker] = useState<string | null>(null);
  const [webResults, setWebResults] = useState<MarketSearchCandidate[]>([]);
  const [webCitations, setWebCitations] = useState<WebSourceLink[]>([]);
  const [lastSearchedQuery, setLastSearchedQuery] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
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

  const workspaceMatches = companies.filter((c) => {
    if (!qLower) return true;
    return (
      c.ticker.toLowerCase().includes(qLower) ||
      c.name.toLowerCase().includes(qLower) ||
      c.sector.toLowerCase().includes(qLower)
    );
  });

  async function runWebSearch(overrideQuery?: string, overrideMarket?: MarketScope) {
    const targetQ = (overrideQuery ?? query).trim();
    const targetMkt = overrideMarket ?? market;
    if (!targetQ || searching || loadingTicker) return;

    setOpen(true);
    setSearching(true);
    setErrorMsg(null);
    setLastSearchedQuery(targetQ);

    try {
      const authHeaders = await optionalAuthHeaders();
      const params = new URLSearchParams({ q: targetQ, market: targetMkt });
      const resp = await fetch(`/api/market/search?${params.toString()}`, {
        headers: authHeaders,
      });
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
      setWebResults([]);
      setErrorMsg(err instanceof Error ? err.message : 'Web search failed.');
    } finally {
      setSearching(false);
    }
  }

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

    try {
      const authHeaders = await optionalAuthHeaders();
      const resp = await fetch('/api/market/load', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          ...candidate,
          timeline: activeTimeline,
        }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.company) {
        throw new Error(json.error || `Could not load ${candidate.ticker}`);
      }
      onLoadedWebCompany(json.company as CompanyProfile, json.notice || `Loaded ${candidate.ticker}`);
      setQuery('');
      setOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load company financials.');
    } finally {
      setLoadingTicker(null);
    }
  }

  return (
    <div
      ref={containerRef}
      className="relative flex items-center gap-1 min-w-0 basis-full md:basis-auto order-2 md:order-none"
    >
      <div className="flex items-center bg-[#09090d] border border-[#272730] focus-within:border-white/70 rounded-[6px] min-w-0 w-full md:w-[360px] lg:w-[410px] overflow-hidden">
        <input
          type="search"
          aria-label="Search India and US markets or ask Copilot"
          placeholder="Search AAPL, TCS, or ask…"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setErrorMsg(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
            } else if (e.key === 'Enter' && trimmed) {
              e.preventDefault();
              runWebSearch();
            }
          }}
          className="bg-transparent border-0 text-[#f4f4f6] placeholder:text-[#7c7c88] px-2.5 py-1 text-xs flex-1 min-w-0 focus:outline-none"
        />

        <select
          aria-label="Report timeline preset"
          value={timelinePreset}
          onChange={(e) => {
            setTimelinePreset(e.target.value as TimelinePreset);
            setOpen(true);
          }}
          className="bg-[#0e0e13] border-0 border-l border-[#272730] text-white text-[11px] font-medium px-1.5 py-1 focus:outline-none cursor-pointer shrink-0 num"
          title="Select historical report timeline"
        >
          {TIMELINE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Market filter"
          value={market}
          onChange={(e) => {
            const next = e.target.value as MarketScope;
            setMarket(next);
            if (trimmed && open) {
              runWebSearch(trimmed, next);
            }
          }}
          className="bg-[#0e0e13] border-0 border-l border-[#272730] text-[#b4b4c0] text-[11px] px-1.5 py-1 focus:outline-none cursor-pointer shrink-0"
          title="Filter web search by market"
        >
          <option value="ALL">IN + US</option>
          <option value="IN">India</option>
          <option value="US">US</option>
        </select>

        <button
          type="button"
          onClick={() => (trimmed ? runWebSearch() : setOpen(true))}
          disabled={searching || Boolean(loadingTicker)}
          className="btn border-0 border-l border-[#272730] rounded-l-none rounded-r-[5px] py-1 px-2.5 text-[11px] text-white shrink-0 font-semibold"
          title="Search NSE/BSE and NYSE/NASDAQ on the web"
        >
          {searching ? '…' : 'Search'}
        </button>
      </div>

      {open && (
        <div
          role="region"
          aria-label="Market search results"
          className="absolute left-0 top-full mt-1.5 w-[min(490px,calc(100vw-24px))] max-h-[75vh] overflow-y-auto bg-[#09090d] border border-[#2c2c36] rounded-[6px] shadow-2xl z-40 p-2.5 space-y-2.5"
        >
          {/* Customizable Report Timeline Bar */}
          <div className="bg-[#0e0e14] border border-[#23232c] rounded-[5px] px-2.5 py-2 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[#d4d4dc]">
                Historical filings timeline
              </span>
              <div className="seg" role="group" aria-label="Historical report timeline">
                {TIMELINE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`btn text-[11px] py-0.5 px-2 num ${timelinePreset === opt.value ? 'act' : ''}`}
                    onClick={() => setTimelinePreset(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {timelinePreset === 'custom' && (
              <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#1e1e26] text-xs">
                <label className="inline-flex items-center gap-1.5 text-[#a1a1aa]">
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
                    aria-label="Start fiscal year"
                    className="fs-input num w-[72px] py-0.5 px-1.5 text-xs"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 text-[#a1a1aa]">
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
                    aria-label="End fiscal year"
                    className="fs-input num w-[72px] py-0.5 px-1.5 text-xs"
                  />
                </label>
                <span className="text-[11px] text-[#7c7c88]">
                  Pulls SEC 10-K (US) & Screener/NSE (India)
                </span>
              </div>
            )}
          </div>

          {loadingTicker && (
            <div className="panel px-3 py-2 border-white/30 bg-[#111118]">
              <div className="text-xs text-white font-medium">
                Fetching {timelineLabel} audited filings & market data for {loadingTicker}…
              </div>
              <div className="load-bar mt-2">
                <i style={{ width: '72%' }} />
              </div>
            </div>
          )}

          {trimmed && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                className="btn pri text-xs py-1 px-2.5 flex-1 justify-between"
                disabled={searching || Boolean(loadingTicker)}
                onClick={() => runWebSearch()}
              >
                <span className="truncate">
                  {searching
                    ? `Searching ${market === 'ALL' ? 'IN & US' : market} markets…`
                    : `Search web (${market === 'ALL' ? 'NSE/BSE + US' : market}) for “${trimmed}”`}
                </span>
                <span className="text-[11px] opacity-75">Enter</span>
              </button>

              <button
                type="button"
                className="btn text-xs py-1 px-2.5"
                onClick={() => {
                  onAskCopilot(trimmed);
                  setQuery('');
                  setOpen(false);
                }}
              >
                Ask Copilot
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="text-xs text-[#f87171] border border-[#5a2520] bg-[#160909] rounded px-2.5 py-1.5">
              {errorMsg}
            </div>
          )}

          {/* Web search results */}
          {(searching || webResults.length > 0 || (lastSearchedQuery && !errorMsg)) && (
            <div>
              <div className="flex items-center justify-between text-[11px] text-[#8e8e9a] px-1 mb-1">
                <span>
                  Market results {lastSearchedQuery ? `for “${lastSearchedQuery}”` : ''}
                </span>
                <span className="num">Timeline: {timelineLabel}</span>
              </div>

              {searching ? (
                <div className="space-y-1.5 p-1">
                  <div className="skeleton-line w-full" />
                  <div className="skeleton-line w-4/5" />
                </div>
              ) : webResults.length > 0 ? (
                <div className="space-y-1">
                  {webResults.map((cand) => {
                    const isBusy = loadingTicker === cand.ticker;
                    return (
                      <button
                        key={`${cand.market}-${cand.exchange}-${cand.ticker}`}
                        type="button"
                        disabled={Boolean(loadingTicker)}
                        onClick={() =>
                          handleLoadCandidate({
                            ticker: cand.ticker,
                            symbol: cand.symbol,
                            name: cand.name,
                            sector: cand.sector,
                            exchange: cand.exchange,
                            market: cand.market,
                            query: trimmed || cand.name,
                          })
                        }
                        className="w-full text-left px-2.5 py-2 rounded-[5px] bg-[#0d0d12] hover:bg-[#16161e] border border-[#1e1e26] hover:border-white/40 transition-colors cursor-pointer flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-semibold text-white num">
                              {cand.ticker}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.2 rounded border border-[#2f2f3b] text-[#e4e4e7]">
                              {cand.exchange}
                            </span>
                            <span className="text-xs text-[#f4f4f6] truncate">{cand.name}</span>
                          </div>
                          <div className="text-[11px] text-[#8e8e9a] truncate mt-0.5">
                            {cand.sector} · {cand.accountingStandard} · {cand.currency} {cand.unitLabel}
                            {cand.latestPrice !== undefined
                              ? ` · ~${cand.currency === 'USD' ? '$' : '₹'}${cand.latestPrice}`
                              : ''}
                          </div>
                        </div>
                        <span className="text-[11px] text-white shrink-0 font-semibold num">
                          {isBusy ? 'Loading…' : `Load ${timelineLabel} →`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="text-xs text-[#8e8e9a] px-1.5 py-1">
                  No public equities matched “{lastSearchedQuery}”. Try another ticker or company name.
                </div>
              )}

              {webCitations.length > 0 && (
                <div className="flex flex-wrap gap-2 px-1 pt-1.5 text-[11px] text-[#8e8e9a]">
                  <span>Sources:</span>
                  {webCitations.slice(0, 3).map((cite) => (
                    <a
                      key={cite.url}
                      href={cite.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline hover:text-white truncate max-w-[140px]"
                    >
                      {cite.title}
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Workspace companies */}
          <div>
            <div className="text-[11px] text-[#8e8e9a] px-1 mb-1">
              In workspace ({workspaceMatches.length})
            </div>
            <div className="space-y-1">
              {workspaceMatches.slice(0, 5).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onSelectWorkspaceCompany(c.id);
                    setOpen(false);
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded-[5px] border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                    c.id === activeCompanyId
                      ? 'bg-[#16161e] border-white/45'
                      : 'bg-[#0b0b10] border-[#1d1d24] hover:border-[#3a3a46]'
                  }`}
                >
                  <div className="min-w-0 truncate text-xs">
                    <span className="font-semibold text-white num">{c.ticker}</span>{' '}
                    <span className="text-[#b4b4c0]">· {c.name}</span>
                  </div>
                  <span className="text-[11px] text-[#8e8e9a] shrink-0 num">
                    {c.years.length}Y · {c.accountingStandard} · {c.currency}
                  </span>
                </button>
              ))}
              {workspaceMatches.length === 0 && (
                <div className="text-xs text-[#8e8e9a] px-1.5 py-1">
                  Not in workspace yet — press Enter or click Search above to fetch live filings.
                </div>
              )}
            </div>
          </div>

          {!trimmed && (
            <div className="text-[11px] text-[#7c7c88] px-1 pt-1 border-t border-[#1d1d24]">
              Search Indian (TCS, Infosys, Reliance) or US stocks (AAPL, MSFT, NVDA) across 3Y, 5Y, 7Y, 10Y, or custom FY ranges directly from live market filings.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
