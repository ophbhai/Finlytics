import { useEffect, useId, useState } from 'react';
import {
  buildFallbackSnapshot,
  type MarketSnapshotData,
  type SnapshotRange,
} from '../finance/analytics.ts';
import {
  computeMarketMultiples,
  formatMultiple,
  formatNumber,
  getCurrencySymbol,
  getShortUnitLabel,
} from '../finance/engine.ts';
import { HISTORICAL_YEARS, type CompanyProfile } from '../finance/types.ts';

interface MarketSnapshotStripProps {
  company: CompanyProfile;
  isWatchlisted: boolean;
  onToggleWatchlist: (id: string) => void;
  onOpenOutlook: () => void;
}

export function MarketSnapshotStrip({
  company,
  isWatchlisted,
  onToggleWatchlist,
  onOpenOutlook,
}: MarketSnapshotStripProps) {
  const gradId = useId();
  const [range, setRange] = useState<SnapshotRange>('1M');
  const [snapshot, setSnapshot] = useState<MarketSnapshotData>(() =>
    buildFallbackSnapshot(company, '1M'),
  );
  const [loadingFeed, setLoadingFeed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const fallback = buildFallbackSnapshot(company, range);
    setSnapshot(fallback);

    if (company.isIllustrativeDemo) {
      setLoadingFeed(false);
      return;
    }

    setLoadingFeed(true);
    const params = new URLSearchParams({
      ticker: company.ticker,
      market: company.market ?? 'IN',
      range,
      fallbackPrice: String(company.assumptions.px || 100),
    });

    fetch(`/api/market/snapshot?${params.toString()}`)
      .then(async (resp) => {
        if (!resp.ok) throw new Error('Snapshot unavailable');
        return (await resp.json()) as MarketSnapshotData;
      })
      .then((live) => {
        if (!cancelled && live && Array.isArray(live.sparkline) && live.sparkline.length >= 2) {
          setSnapshot(live);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSnapshot(fallback);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingFeed(false);
      });

    return () => {
      cancelled = true;
    };
  }, [company.id, company.ticker, company.market, company.isIllustrativeDemo, company.assumptions.px, range]);

  const n = Math.max(0, (company.years?.length || HISTORICAL_YEARS.length) - 1);
  const effectiveCompany = {
    ...company,
    assumptions: { ...company.assumptions, px: snapshot.price || company.assumptions.px },
  };
  const multiples = computeMarketMultiples(effectiveCompany.inputs, effectiveCompany.assumptions, n);
  const sym = getCurrencySymbol(company.currency);
  const unitShort = getShortUnitLabel(company.unitLabel);

  const isUp = snapshot.changePct >= 0;
  const strokeColor = isUp ? '#34d399' : '#f87171';

  const pts = snapshot.sparkline;
  const minVal = Math.min(...pts);
  const maxVal = Math.max(...pts);
  const span = Math.max(1e-6, maxVal - minVal);
  const w = 132;
  const h = 34;
  const svgPoints = pts
    .map((v, i) => {
      const x = (i / Math.max(1, pts.length - 1)) * w;
      const y = h - 4 - ((v - minVal) / span) * (h - 8);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const areaPoints = `0,${h} ${svgPoints} ${w},${h}`;

  return (
    <section
      aria-label="Market Snapshot Strip"
      className="mb-3 rounded-[6px] border border-[#222532] bg-[#090a0f] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
    >
      {/* Left: Ticker, Latest Price, Day Change & Feed Indicator */}
      <div className="flex flex-wrap items-center gap-3 min-w-0">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-white tracking-tight num">
              {company.ticker}
            </span>
            <span className="text-[11px] text-[#8e8e9a]">
              {company.exchange ?? (company.market === 'US' ? 'NASDAQ/NYSE' : 'NSE/BSE')}
            </span>
            <span
              className={`text-[10.5px] font-medium px-1.5 py-0.5 rounded border ${
                snapshot.isLiveFeed
                  ? 'border-[#1d4e3e] bg-[#0b1f18] text-[#6ee7b7]'
                  : 'border-[#2c3347] bg-[#101420] text-[#9fb0ce]'
              }`}
            >
              {loadingFeed
                ? 'Refreshing feed…'
                : snapshot.isLiveFeed
                  ? 'Live Exchange Feed'
                  : 'Delayed / Snapshot Data'}
            </span>
          </div>

          <div className="flex items-baseline gap-2 mt-1 flex-wrap">
            <span className="text-[19px] font-semibold text-white num leading-none">
              {sym}
              {snapshot.price.toLocaleString(company.currency === 'INR' ? 'en-IN' : 'en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </span>
            <span className={`text-xs font-medium num ${isUp ? 'up' : 'dn'}`}>
              {isUp ? '+' : ''}
              {snapshot.changeAbs.toFixed(2)} ({isUp ? '+' : ''}
              {snapshot.changePct.toFixed(2)}% · {range})
            </span>
          </div>
        </div>

        {/* Sparkline + 1D / 1M / 1Y Toggle */}
        <div className="flex items-center gap-2.5 pl-0 sm:pl-2 sm:border-l border-[#1f222d]">
          <svg
            width={w}
            height={h}
            viewBox={`0 0 ${w} ${h}`}
            role="img"
            aria-label={`${company.ticker} ${range} price sparkline`}
            className="overflow-visible shrink-0"
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
                <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
              </linearGradient>
            </defs>
            <polygon points={areaPoints} fill={`url(#${gradId})`} />
            <polyline
              fill="none"
              stroke={strokeColor}
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={svgPoints}
            />
          </svg>

          <div className="seg" role="group" aria-label="Snapshot timeframe">
            {(['1D', '1M', '1Y'] as SnapshotRange[]).map((r) => (
              <button
                key={r}
                type="button"
                className={`btn text-[10.5px] py-0.5 px-2 num ${range === r ? 'act' : ''}`}
                onClick={() => setRange(r)}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right: Key Multiples & 52W Range */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-[#7c7c88]">Market Cap</div>
          <div className="num text-[#f4f4f6] font-medium">
            {multiples.marketCap > 0
              ? `${sym}${formatNumber(multiples.marketCap, company.currency)} ${unitShort}`
              : '–'}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-[#7c7c88]">P/E Ratio</div>
          <div className="num text-[#f4f4f6] font-medium">{formatMultiple(multiples.peRatio)}</div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-[#7c7c88]">EV/EBITDA</div>
          <div className="num text-[#f4f4f6] font-medium">{formatMultiple(multiples.evToEbitda)}</div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-[#7c7c88]">52W H / L</div>
          <div className="num text-[#f4f4f6] font-medium">
            {sym}
            {formatNumber(snapshot.high52w, company.currency)} / {sym}
            {formatNumber(snapshot.low52w, company.currency)}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className={`btn text-[11px] py-1 px-2 ${isWatchlisted ? 'act' : ''}`}
            onClick={() => onToggleWatchlist(company.id)}
          >
            {isWatchlisted ? 'Pinned ★' : 'Watchlist'}
          </button>
          <button
            type="button"
            className="btn pri text-[11px] py-1 px-2.5"
            onClick={onOpenOutlook}
          >
            AI Outlook
          </button>
        </div>
      </div>
    </section>
  );
}
