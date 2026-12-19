import { useState } from 'react';
import { ExternalLink, Pin, Search } from 'lucide-react';
import type { CompanyProfile } from '../finance/types.ts';
import { formatNumber, getCurrencySymbol, getShortUnitLabel, getValue } from '../finance/engine.ts';
import { optionalAuthHeaders } from '../lib/firebase.ts';
import type { MarketScope, MarketSearchCandidate, TimelinePreset } from '../server/marketSearch.ts';

interface CuratedTicker {
  ticker: string;
  symbol?: string;
  name: string;
  market: 'IN' | 'US';
  exchange: string;
  sector: string;
}

const CURATED_TICKERS: CuratedTicker[] = [
  { ticker: 'AAPL', symbol: 'AAPL', name: 'Apple Inc.', market: 'US', exchange: 'NASDAQ', sector: 'Technology' },
  { ticker: 'MSFT', symbol: 'MSFT', name: 'Microsoft Corporation', market: 'US', exchange: 'NASDAQ', sector: 'Technology' },
  { ticker: 'NVDA', symbol: 'NVDA', name: 'NVIDIA Corporation', market: 'US', exchange: 'NASDAQ', sector: 'Semiconductors' },
  { ticker: 'GOOG', symbol: 'GOOG', name: 'Alphabet Inc.', market: 'US', exchange: 'NASDAQ', sector: 'Communication Services' },
  { ticker: 'RELIANCE', symbol: 'RELIANCE.NS', name: 'Reliance Industries Ltd', market: 'IN', exchange: 'NSE', sector: 'Energy & Conglomerate' },
  { ticker: 'TCS', symbol: 'TCS.NS', name: 'Tata Consultancy Services Ltd', market: 'IN', exchange: 'NSE', sector: 'IT Services' },
  { ticker: 'INFY', symbol: 'INFY.NS', name: 'Infosys Limited', market: 'IN', exchange: 'NSE', sector: 'IT Services' },
  { ticker: 'ITC', symbol: 'ITC.NS', name: 'ITC Limited', market: 'IN', exchange: 'NSE', sector: 'Consumer Defensive' },
];

interface TickerHubViewProps {
  companies: CompanyProfile[];
  activeCompanyId: string;
  watchlistIds: string[];
  onToggleWatchlist: (id: string) => void;
  onSelectCompany: (id: string, targetView?: 'dash' | 'outlook') => void;
  onLoadedWebCompany: (company: CompanyProfile, notice: string) => void;
}

export function TickerHubView({
  companies,
  activeCompanyId,
  watchlistIds,
  onToggleWatchlist,
  onSelectCompany,
  onLoadedWebCompany,
}: TickerHubViewProps) {
  const currentYear = new Date().getFullYear();
  const [marketFilter, setMarketFilter] = useState<MarketScope>('ALL');
  const [timelinePreset, setTimelinePreset] = useState<TimelinePreset>('5Y');
  const [customStartYear, setCustomStartYear] = useState<number>(currentYear - 9);
  const [customEndYear, setCustomEndYear] = useState<number>(currentYear);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [loadingSym, setLoadingSym] = useState<string | null>(null);
  const [searchHits, setSearchHits] = useState<MarketSearchCandidate[]>([]);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const activeTimeline =
    timelinePreset === 'custom'
      ? {
          preset: 'custom' as const,
          startYear: Math.min(customStartYear, customEndYear),
          endYear: Math.max(customStartYear, customEndYear),
        }
      : { preset: timelinePreset };
  const timelineLabel =
    timelinePreset === 'custom'
      ? `${Math.min(customStartYear, customEndYear)}–${Math.max(customStartYear, customEndYear)}`
      : timelinePreset;

  const visibleCurated = CURATED_TICKERS.filter(
    (item) => marketFilter === 'ALL' || item.market === marketFilter,
  );

  async function runSearch() {
    const q = query.trim();
    if (!q || searching) return;
    setSearching(true);
    setErrMsg(null);
    try {
      const headers = await optionalAuthHeaders();
      const resp = await fetch(
        `/api/market/search?q=${encodeURIComponent(q)}&market=${marketFilter}`,
        { headers },
      );
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Search failed');
      setSearchHits(Array.isArray(json.candidates) ? json.candidates : []);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Market search failed');
    } finally {
      setSearching(false);
    }
  }

  async function loadTicker(cand: {
    ticker: string;
    symbol?: string;
    name?: string;
    sector?: string;
    exchange?: string;
    market: 'IN' | 'US';
  }) {
    if (loadingSym) return;
    setLoadingSym(cand.ticker);
    setErrMsg(null);
    try {
      const headers = await optionalAuthHeaders();
      const resp = await fetch('/api/market/load', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          ...cand,
          timeline: activeTimeline,
        }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.company) {
        throw new Error(json.error || `Could not load ${cand.ticker}`);
      }
      onLoadedWebCompany(json.company as CompanyProfile, json.notice || `Loaded ${cand.ticker}`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to fetch company statements');
    } finally {
      setLoadingSym(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2>Ticker Hub & Global Directory</h2>
          <div className="text-xs text-[#8e8e9a] mt-0.5">
            Direct SEC (US GAAP) & NSE/BSE (Ind AS) live statement ingestion across flexible reporting horizons
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="seg" role="group" aria-label="Market exchange scope">
            {(['ALL', 'IN', 'US'] as MarketScope[]).map((m) => (
              <button
                key={m}
                type="button"
                className={`btn text-xs py-1 px-2.5 ${marketFilter === m ? 'act' : ''}`}
                onClick={() => setMarketFilter(m)}
              >
                {m === 'ALL' ? 'IN + US' : m === 'IN' ? 'India (NSE/BSE)' : 'US (SEC)'}
              </button>
            ))}
          </div>
          <div className="seg" role="group" aria-label="Ticker hub timeline depth">
            {(['3Y', '5Y', '7Y', '10Y', 'custom'] as TimelinePreset[]).map((p) => (
              <button
                key={p}
                type="button"
                className={`btn text-xs py-1 px-2 num ${timelinePreset === p ? 'act' : ''}`}
                onClick={() => setTimelinePreset(p)}
              >
                {p === 'custom' ? 'Custom' : p}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Live Search Panel */}
      <div className="panel pb space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center flex-1 min-w-[220px] bg-[#09090d] border border-[#272730] rounded-[6px] px-2.5">
            <Search size={14} className="text-[#7c7c88] shrink-0" />
            <input
              type="search"
              placeholder="Search ticker or company name (e.g., ZOMATO, HDFCBANK, AMZN, TSLA)…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') runSearch();
              }}
              className="bg-transparent border-0 text-xs text-white px-2 py-2 flex-1 min-w-0 focus:outline-none"
            />
          </div>
          <button
            type="button"
            className="btn pri text-xs py-2 px-3"
            onClick={runSearch}
            disabled={searching || !query.trim()}
          >
            {searching ? 'Searching…' : `Search Markets (${timelineLabel})`}
          </button>
        </div>

        {timelinePreset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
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
                className="fs-input num w-[76px] py-0.5 px-1.5 text-xs"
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
                className="fs-input num w-[76px] py-0.5 px-1.5 text-xs"
              />
            </label>
          </div>
        )}

        {loadingSym && (
          <div className="rounded-[5px] border border-white/30 bg-[#111118] px-3 py-2 text-xs text-white">
            Ingesting {timelineLabel} audited financials for {loadingSym}…
            <div className="load-bar mt-1.5">
              <i style={{ width: '75%' }} />
            </div>
          </div>
        )}

        {errMsg && <div className="text-xs text-[#f87171]">{errMsg}</div>}

        {searchHits.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
            {searchHits.map((cand) => (
              <div
                key={`${cand.market}-${cand.ticker}`}
                className="rounded-[6px] border border-[#24242f] bg-[#0c0c12] px-3 py-2 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white num">
                    {cand.ticker} · {cand.exchange}
                  </div>
                  <div className="text-xs text-[#d4d4dc] truncate">{cand.name}</div>
                  <div className="text-[11px] text-[#8e8e9a]">
                    {cand.sector} · {cand.accountingStandard}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn text-xs py-1 px-2.5 shrink-0"
                  disabled={Boolean(loadingSym)}
                  onClick={() => loadTicker(cand)}
                >
                  {loadingSym === cand.ticker ? 'Loading…' : `Load ${timelineLabel} →`}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Curated Quick-Load Directory */}
      <div className="panel">
        <div className="ph">
          Featured US & Indian Equities
          <span>One-click {timelineLabel} statement ingestion</span>
        </div>
        <div className="pb grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {visibleCurated.map((item) => {
            const inWorkspace = companies.find(
              (c) => c.ticker === item.ticker && !c.isIllustrativeDemo,
            );
            return (
              <div
                key={item.ticker}
                className="rounded-[6px] border border-[#20202a] bg-[#0b0b10] p-2.5 flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-white num">{item.ticker}</span>
                    <span className="text-[10.5px] text-[#9fb0ce]">
                      {item.exchange} · {item.market === 'US' ? 'US GAAP' : 'Ind AS'}
                    </span>
                  </div>
                  <div className="text-xs text-[#e4e4e7] mt-0.5 truncate">{item.name}</div>
                  <div className="text-[11px] text-[#8e8e9a] truncate">{item.sector}</div>
                </div>

                <div className="flex items-center gap-1.5">
                  {inWorkspace ? (
                    <button
                      type="button"
                      className="btn pri text-[11px] py-1 px-2 flex-1"
                      onClick={() => onSelectCompany(inWorkspace.id, 'outlook')}
                    >
                      Open Outlook →
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn text-[11px] py-1 px-2 flex-1"
                      disabled={Boolean(loadingSym)}
                      onClick={() => loadTicker(item)}
                    >
                      {loadingSym === item.ticker ? 'Loading…' : `Ingest ${timelineLabel}`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Active Models in Session */}
      <div className="panel">
        <div className="ph">
          Loaded Workspace Models
          <span>{companies.length} companies</span>
        </div>
        <div className="overflow-x-auto">
          <table className="fs-table num">
            <thead>
              <tr>
                <th>Company</th>
                <th>Market / Std</th>
                <th>Timeline</th>
                <th>Latest Revenue</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {companies.map((c) => {
                const n = Math.max(0, c.years.length - 1);
                const rev = getValue(c.inputs, 'rev', n);
                const sym = getCurrencySymbol(c.currency);
                const pinned = watchlistIds.includes(c.id);
                return (
                  <tr key={c.id} className={c.id === activeCompanyId ? 'b' : ''}>
                    <td className="max-w-[210px] truncate" title={`${c.ticker} · ${c.name}`}>
                      <span className="font-semibold">{c.ticker}</span> · {c.name}
                    </td>
                    <td>
                      {[c.exchange || c.market, c.accountingStandard].filter(Boolean).join(' · ')}
                    </td>
                    <td>
                      {c.years[0]}–{c.years[n]} ({c.years.length}Y)
                    </td>
                    <td>
                      {sym}
                      {formatNumber(rev, c.currency)} {getShortUnitLabel(c.unitLabel)}
                    </td>
                    <td>
                      <div className="inline-flex items-center gap-1 justify-end">
                        <button
                          type="button"
                          className={`btn text-[11px] py-0.5 px-2 ${pinned ? 'act' : ''}`}
                          onClick={() => onToggleWatchlist(c.id)}
                          title="Pin to Watchlist"
                        >
                          <Pin size={11} />
                        </button>
                        <button
                          type="button"
                          className="btn text-[11px] py-0.5 px-2"
                          onClick={() => onSelectCompany(c.id, 'dash')}
                        >
                          Open
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

interface FilingsLibraryViewProps {
  company: CompanyProfile;
  onGoToUpload: () => void;
  onGoToHub: () => void;
}

export function FilingsLibraryView({
  company,
  onGoToUpload,
  onGoToHub,
}: FilingsLibraryViewProps) {
  const isUS = company.market === 'US' || company.currency === 'USD';
  const cleanTicker = company.ticker.replace(/\.(NS|BO)$/i, '').toUpperCase();

  const repositoryLinks = isUS
    ? [
        {
          title: `SEC EDGAR 10-K / 10-Q Filings (${cleanTicker})`,
          sub: 'Primary annual & quarterly XBRL regulatory filings',
          url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&company=${encodeURIComponent(cleanTicker)}&type=10-`,
        },
        {
          title: `Yahoo Finance ${cleanTicker} Statements`,
          sub: 'Standardized Income, Balance Sheet & Cash Flow feed',
          url: `https://finance.yahoo.com/quote/${encodeURIComponent(cleanTicker)}/financials`,
        },
      ]
    : [
        {
          title: `NSE India Corporate Filings (${cleanTicker})`,
          sub: 'Annual reports, XBRL results & exchange announcements',
          url: `https://www.nseindia.com/get-quotes/equity?symbol=${encodeURIComponent(cleanTicker)}`,
        },
        {
          title: `Screener.in Consolidated Filings (${cleanTicker})`,
          sub: '10-year Ind AS & Indian GAAP statement history',
          url: `https://www.screener.in/company/${encodeURIComponent(cleanTicker)}/consolidated/`,
        },
      ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2>Filings Library</h2>
          <div className="text-xs text-[#8e8e9a] mt-0.5">
            {company.name} ({company.ticker}) · {isUS ? 'US SEC 10-K / 10-Q Repository' : 'India Annual Reports & NSE/BSE XBRL Repository'}
          </div>
        </div>
        <div className="flex gap-1.5">
          <button type="button" className="btn text-xs py-1 px-2.5" onClick={onGoToHub}>
            Browse Market Tickers
          </button>
          <button type="button" className="btn pri text-xs py-1 px-2.5" onClick={onGoToUpload}>
            Upload Annual PDFs / Excel
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {repositoryLinks.map((lnk) => (
          <a
            key={lnk.url}
            href={lnk.url}
            target="_blank"
            rel="noopener noreferrer"
            className="panel pb flex items-center justify-between gap-3 no-underline hover:border-white/45 transition-colors"
          >
            <div>
              <div className="text-xs font-semibold text-white">{lnk.title}</div>
              <div className="text-[11px] text-[#8e8e9a] mt-0.5">{lnk.sub}</div>
            </div>
            <ExternalLink size={14} className="text-[#a1a1aa] shrink-0" />
          </a>
        ))}
      </div>

      <div className="panel">
        <div className="ph">
          Ingested Document & Filing Register
          <span>{company.filings.length} records</span>
        </div>
        <div className="overflow-x-auto">
          <table className="fs-table">
            <thead>
              <tr>
                <th>Fiscal Year</th>
                <th>Document Type</th>
                <th>Source File / Feed</th>
                <th>Auditor & Tie Note</th>
                <th>Validation</th>
              </tr>
            </thead>
            <tbody>
              {company.filings.map((f, idx) => (
                <tr key={`${f.fiscalYear}-${idx}`}>
                  <td className="num">{f.fiscalYear}</td>
                  <td>{f.docType}</td>
                  <td>
                    {f.sourceUrl ? (
                      <a
                        href={f.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline text-white"
                      >
                        {f.sourceFileName}
                      </a>
                    ) : (
                      f.sourceFileName
                    )}
                  </td>
                  <td className="max-w-[340px] truncate">{f.auditorSummary}</td>
                  <td className={f.validationStatus === 'verified' ? 'up' : 'dn'}>
                    {f.validationStatus}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

interface WatchlistViewProps {
  companies: CompanyProfile[];
  watchlistIds: string[];
  onToggleWatchlist: (id: string) => void;
  onSelectCompany: (id: string, view: 'dash' | 'outlook' | 'cmp') => void;
  onGoToHub: () => void;
}

export function WatchlistView({
  companies,
  watchlistIds,
  onToggleWatchlist,
  onSelectCompany,
  onGoToHub,
}: WatchlistViewProps) {
  const pinnedCompanies = companies.filter((c) => watchlistIds.includes(c.id));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2>Saved Watchlist & Recent Models</h2>
          <div className="text-xs text-[#8e8e9a] mt-0.5">
            Pinned tickers & valuation models persisted locally across sessions
          </div>
        </div>
        <button type="button" className="btn pri text-xs py-1 px-2.5" onClick={onGoToHub}>
          + Add Tickers from Directory
        </button>
      </div>

      {pinnedCompanies.length === 0 ? (
        <div className="panel pb text-xs text-[#a1a1aa] flex flex-wrap items-center justify-between gap-2">
          <span>
            No companies pinned yet. Pin any company from the Mode 2 Market Snapshot Strip or Ticker Hub.
          </span>
          <button type="button" className="btn text-xs py-1 px-2.5" onClick={onGoToHub}>
            Open Ticker Hub
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {pinnedCompanies.map((c) => {
            const n = Math.max(0, c.years.length - 1);
            const rev = getValue(c.inputs, 'rev', n);
            const ebitdam = getValue(c.inputs, 'ebitdam', n) * 100;
            const sym = getCurrencySymbol(c.currency);
            return (
              <div key={c.id} className="panel pb space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-white num">
                      {c.ticker} · {c.exchange ?? c.market}
                    </div>
                    <div className="text-[13px] font-medium text-[#f4f4f6]">{c.name}</div>
                    <div className="text-[11px] text-[#8e8e9a]">
                      {c.sector} · {c.accountingStandard}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn text-[11px] py-0.5 px-2"
                    onClick={() => onToggleWatchlist(c.id)}
                  >
                    Unpin
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1 border-t border-[#1d1d24] text-xs num">
                  <div>
                    <div className="text-[10px] text-[#7c7c88]">Spot Price</div>
                    <div className="text-white font-medium">
                      {sym}
                      {formatNumber(c.assumptions.px, c.currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#7c7c88]">{c.years[n]} Rev</div>
                    <div className="text-white font-medium">
                      {sym}
                      {formatNumber(rev, c.currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#7c7c88]">EBITDA %</div>
                    <div className="text-white font-medium">{ebitdam.toFixed(1)}%</div>
                  </div>
                </div>

                <div className="flex gap-1.5 pt-1">
                  <button
                    type="button"
                    className="btn text-[11px] py-1 px-2 flex-1"
                    onClick={() => onSelectCompany(c.id, 'dash')}
                  >
                    Model
                  </button>
                  <button
                    type="button"
                    className="btn pri text-[11px] py-1 px-2 flex-1"
                    onClick={() => onSelectCompany(c.id, 'outlook')}
                  >
                    AI Outlook
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
