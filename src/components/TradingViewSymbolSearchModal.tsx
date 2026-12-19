import { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Globe2, Plus, Search, Star, X } from 'lucide-react';
import { formatNumber, getCurrencySymbol } from '../finance/engine.ts';
import type { CompanyProfile } from '../finance/types.ts';
import { safeReadJson, safeWriteJson } from '../lib/safeStorage.ts';
import {
  SIMULATED_INDICES,
  generateSimulatedOhlcv,
  type IndexBenchmark,
} from '../utils/chartTerminalMath.ts';

type SearchCategory = 'all' | 'stocks' | 'indices' | 'india' | 'us' | 'watchlist';

const CATEGORIES: Array<{ id: SearchCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'stocks', label: 'Stocks' },
  { id: 'indices', label: 'Indices' },
  { id: 'india', label: 'India (NSE/BSE)' },
  { id: 'us', label: 'US (NASDAQ/NYSE)' },
  { id: 'watchlist', label: 'Watchlist' },
];

const LS_RECENT_KEY = 'finlytics_tv_recent_symbols_v1';

interface SearchRowItem {
  id: string;
  ticker: string;
  name: string;
  sector: string;
  exchange: string;
  country: 'IN' | 'US';
  currency: 'INR' | 'USD';
  price: number;
  changePct: number;
  kind: 'stock' | 'index';
  companyId?: string;
  indexBenchmark?: IndexBenchmark;
}

interface TradingViewSymbolSearchModalProps {
  open: boolean;
  onClose: () => void;
  companies: CompanyProfile[];
  watchlistIds: string[];
  activeTicker: string;
  onSelectCompany: (companyId: string) => void;
  onSelectIndex?: (index: IndexBenchmark) => void;
  onToggleWatchlist: (companyId: string) => void;
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <span className="bg-[#10B981]/25 text-[#10B981] rounded-[2px] px-[1px]">
        {text.slice(idx, idx + q.length)}
      </span>
      {text.slice(idx + q.length)}
    </>
  );
}

export function TradingViewSymbolSearchModal({
  open,
  onClose,
  companies,
  watchlistIds,
  activeTicker,
  onSelectCompany,
  onSelectIndex,
  onToggleWatchlist,
}: TradingViewSymbolSearchModalProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<SearchCategory>('all');
  const [activeIdx, setActiveIdx] = useState(0);
  const [recentTickers, setRecentTickers] = useState<string[]>(() =>
    safeReadJson<string[]>(LS_RECENT_KEY, [], (v): v is string[] => Array.isArray(v)),
  );

  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const allRows = useMemo<SearchRowItem[]>(() => {
    const stockRows: SearchRowItem[] = companies.map((c) => {
      const candles = generateSimulatedOhlcv(c.ticker, c.assumptions.px, '1D', 20);
      const last = candles[candles.length - 1];
      const prev = candles[candles.length - 2] ?? last;
      const chg = last && prev && prev.close > 0 ? ((last.close - prev.close) / prev.close) * 100 : 0;
      const isUs = (c.market ?? (c.currency.toUpperCase() === 'USD' ? 'US' : 'IN')) === 'US';
      return {
        id: `stk-${c.id}`,
        ticker: c.ticker,
        name: c.name,
        sector: c.sector || (isUs ? 'US Equity' : 'Indian Equity'),
        exchange: c.exchange ?? (isUs ? 'NASDAQ' : 'NSE'),
        country: isUs ? 'US' : 'IN',
        currency: isUs ? 'USD' : 'INR',
        price: last?.close ?? c.assumptions.px,
        changePct: chg,
        kind: 'stock',
        companyId: c.id,
      };
    });

    const indexRows: SearchRowItem[] = SIMULATED_INDICES.map((idx) => {
      const candles = generateSimulatedOhlcv(idx.ticker, idx.spot, '1D', 20);
      const last = candles[candles.length - 1];
      const prev = candles[candles.length - 2] ?? last;
      const chg = last && prev && prev.close > 0 ? ((last.close - prev.close) / prev.close) * 100 : 0;
      return {
        id: `idx-${idx.id}`,
        ticker: idx.ticker,
        name: idx.name,
        sector: idx.sector,
        exchange: idx.exchange,
        country: idx.market,
        currency: idx.currency,
        price: last?.close ?? idx.spot,
        changePct: chg,
        kind: 'index',
        indexBenchmark: idx,
      };
    });

    return [...stockRows, ...indexRows];
  }, [companies]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allRows.filter((row) => {
      if (category === 'stocks' && row.kind !== 'stock') return false;
      if (category === 'indices' && row.kind !== 'index') return false;
      if (category === 'india' && row.country !== 'IN') return false;
      if (category === 'us' && row.country !== 'US') return false;
      if (category === 'watchlist' && (!row.companyId || !watchlistIds.includes(row.companyId))) return false;
      if (!q) return true;
      return (
        row.ticker.toLowerCase().includes(q) ||
        row.name.toLowerCase().includes(q) ||
        row.sector.toLowerCase().includes(q) ||
        row.exchange.toLowerCase().includes(q)
      );
    });
  }, [allRows, category, query, watchlistIds]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIdx(0);
    const raf = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query, category]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector(`[data-tv-search-idx="${activeIdx}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx, open]);

  if (!open) return null;

  const pushRecent = (ticker: string) => {
    setRecentTickers((prev) => {
      const next = [ticker, ...prev.filter((t) => t !== ticker)].slice(0, 5);
      safeWriteJson(LS_RECENT_KEY, next);
      return next;
    });
  };

  const commitRow = (row: SearchRowItem | undefined) => {
    if (!row) return;
    pushRecent(row.ticker);
    if (row.kind === 'stock' && row.companyId) {
      onSelectCompany(row.companyId);
    } else if (row.kind === 'index' && row.indexBenchmark) {
      onSelectIndex?.(row.indexBenchmark);
    }
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const idx = CATEGORIES.findIndex((c) => c.id === category);
      const next = (idx + (e.shiftKey ? -1 : 1) + CATEGORIES.length) % CATEGORIES.length;
      setCategory(CATEGORIES[next].id);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((prev) => Math.min(Math.max(0, filtered.length - 1), prev + 1));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((prev) => Math.max(0, prev - 1));
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      commitRow(filtered[activeIdx]);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex items-start justify-center pt-[9vh] px-4 bg-black/70 backdrop-blur-md"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Symbol Search"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="w-full max-w-2xl rounded-xl border border-white/15 bg-[#0B0B0D] text-[#F5F5F7] shadow-2xl overflow-hidden flex flex-col max-h-[76vh]"
      >
        {/* Header Search Input */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/10">
          <Search className="w-4.5 h-4.5 text-[#A1A1AA] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search symbol, company, or ISIN (e.g. RELIANCE, NVDA, TCS, NIFTY)..."
            className="flex-1 bg-transparent border-0 outline-none text-[14px] text-[#F5F5F7] placeholder:text-[#71717A]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 rounded hover:bg-[#18181C] text-[#A1A1AA] cursor-pointer bg-transparent border-0"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-white/15 text-[#A1A1AA] bg-[#111114]">
            ESC
          </kbd>
        </div>

        {/* Category Filter Pills */}
        <div className="px-4 py-2.5 border-b border-white/10 flex items-center gap-1.5 overflow-x-auto bg-[#050506]/60">
          {CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors border ${
                  active
                    ? 'bg-[#18181C] text-[#10B981] border-[#10B981]/40'
                    : 'bg-transparent text-[#A1A1AA] border-white/10 hover:text-[#F5F5F7] hover:bg-[#111114]'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Recent Searches Strip */}
        {recentTickers.length > 0 && !query && (
          <div className="px-4 py-2 border-b border-white/8 flex items-center gap-2 overflow-x-auto">
            <Clock className="w-3 h-3 text-[#71717A] shrink-0" />
            <span className="text-[10.5px] text-[#71717A] shrink-0">Recent:</span>
            {recentTickers.map((t) => {
              const found = allRows.find((r) => r.ticker === t);
              if (!found) return null;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => commitRow(found)}
                  className="px-2 py-0.5 rounded bg-[#111114] border border-white/10 hover:border-[#10B981]/50 text-[10.5px] font-mono text-[#F5F5F7] cursor-pointer shrink-0"
                >
                  {t}
                </button>
              );
            })}
          </div>
        )}

        {/* Column Header */}
        <div className="px-4 py-1.5 text-[10px] uppercase tracking-wider text-[#71717A] border-b border-white/8 flex items-center justify-between">
          <span>Symbol · Description</span>
          <span>Source / Last · Watch</span>
        </div>

        {/* Result List */}
        <div ref={listRef} className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#71717A]">
              No matching symbols in &ldquo;{CATEGORIES.find((c) => c.id === category)?.label}&rdquo;. Try clearing filters or searching another ticker.
            </div>
          ) : (
            filtered.map((row, idx) => {
              const isSelected = idx === activeIdx;
              const isCurrent = row.ticker === activeTicker;
              const pinned = Boolean(row.companyId && watchlistIds.includes(row.companyId));
              const sym = getCurrencySymbol(row.currency);
              const up = row.changePct >= 0;
              return (
                <div
                  key={row.id}
                  data-tv-search-idx={idx}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => commitRow(row)}
                  className={`px-4 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                    isSelected ? 'bg-[#18181C]' : 'hover:bg-[#111114]'
                  }`}
                >
                  {/* Left: Symbol + Company + Sector */}
                  <div className="min-w-0 flex items-center gap-3">
                    <div className="w-7 h-7 rounded-md bg-[#111114] border border-white/10 flex items-center justify-center shrink-0 font-mono text-[10px] font-bold text-[#10B981]">
                      {row.kind === 'index' ? <Globe2 className="w-3.5 h-3.5 text-[#38bdf8]" /> : row.ticker.slice(0, 2)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[12.5px] font-bold text-[#F5F5F7]">
                          <HighlightMatch text={row.ticker} query={query} />
                        </span>
                        <span className="text-[12px] text-[#A1A1AA] truncate">
                          <HighlightMatch text={row.name} query={query} />
                        </span>
                        {isCurrent && (
                          <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-[#10B981]/15 text-[#10B981] font-medium shrink-0">
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <div className="text-[10.5px] text-[#71717A] truncate mt-0.5">
                        {row.sector}
                      </div>
                    </div>
                  </div>

                  {/* Right: Exchange + Price + Pin */}
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-[12px] font-semibold text-[#F5F5F7]">
                        {sym}{formatNumber(row.price, row.currency)}
                      </div>
                      <div className={`text-[10px] ${up ? 'text-[#089981]' : 'text-[#F23645]'}`}>
                        {up ? '+' : ''}{row.changePct.toFixed(2)}%
                      </div>
                    </div>
                    <div className="hidden sm:flex items-center gap-1.5">
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#111114] border border-white/10 text-[#A1A1AA]">
                        {row.exchange}
                      </span>
                      <span className="font-mono text-[9.5px] w-5 text-center text-[#71717A]">
                        {row.country}
                      </span>
                    </div>
                    {row.companyId ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleWatchlist(row.companyId!);
                        }}
                        title={pinned ? 'Remove from Watchlist' : 'Pin to Watchlist'}
                        aria-label={pinned ? `Unpin ${row.ticker}` : `Pin ${row.ticker}`}
                        className={`w-7 h-7 rounded-md flex items-center justify-center border cursor-pointer transition-colors ${
                          pinned
                            ? 'bg-[#10B981]/15 border-[#10B981]/40 text-[#10B981]'
                            : 'bg-transparent border-white/10 text-[#A1A1AA] hover:text-[#F5F5F7] hover:bg-[#111114]'
                        }`}
                      >
                        {pinned ? <Star className="w-3.5 h-3.5 fill-[#10B981]" /> : <Plus className="w-3.5 h-3.5" />}
                      </button>
                    ) : (
                      <span className="w-7" />
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Hints */}
        <div className="px-4 py-2 border-t border-white/10 bg-[#050506] flex items-center justify-between text-[10.5px] text-[#71717A]">
          <div className="flex items-center gap-3">
            <span><kbd className="font-mono px-1 rounded bg-[#111114] border border-white/10">↑↓</kbd> Navigate</span>
            <span><kbd className="font-mono px-1 rounded bg-[#111114] border border-white/10">Enter</kbd> Load chart</span>
            <span><kbd className="font-mono px-1 rounded bg-[#111114] border border-white/10">Tab</kbd> Filter</span>
          </div>
          <span>Delayed / Simulated Feed</span>
        </div>
      </div>
    </div>
  );
}
