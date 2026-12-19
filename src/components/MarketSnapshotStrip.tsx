import { memo, useEffect, useId, useState } from 'react';
import { fetchWithResilience } from '../lib/apiClient.ts';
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

export const MarketSnapshotStrip = memo(function MarketSnapshotStrip({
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
    const controller = new AbortController();
    const fallback = buildFallbackSnapshot(company, range);
    setSnapshot(fallback);

    if (company.isIllustrativeDemo) {
      setLoadingFeed(false);
      return () => controller.abort();
    }

    setLoadingFeed(true);
    const params = new URLSearchParams({
      ticker: company.ticker,
      market: company.market ?? 'IN',
      range,
      fallbackPrice: String(company.assumptions.px || 100),
    });

    fetchWithResilience(
      `/api/market/snapshot?${params.toString()}`,
      {},
      { timeoutMs: 12000, retries: 1, signal: controller.signal },
    )
      .then(async (resp) => {
        if (!resp.ok) throw new Error('Snapshot unavailable');
        return (await resp.json()) as MarketSnapshotData;
      })
      .then((live) => {
        if (!controller.signal.aborted && live && Array.isArray(live.sparkline) && live.sparkline.length >= 2) {
          setSnapshot(live);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSnapshot(fallback);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingFeed(false);
      });

    return () => {
      controller.abort();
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

  const pts = snapshot.sparkline.filter((v) => Number.isFinite(v));
  const minVal = pts.length ? Math.min(...pts) : 0;
  const maxVal = pts.length ? Math.max(...pts) : 1;
  const span = Math.max(1e-6, maxVal - minVal);
  const w = 132;
  const h = 34;
  const svgPoints = pts.length >= 2
    ? pts
        .map((v, i) => {
          const x = (i / Math.max(1, pts.length - 1)) * w;
          const y = h - 4 - ((v - minVal) / span) * (h - 8);
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ')
    : `0,${h / 2} ${w},${h / 2}`;
  const areaPoints = `0,${h} ${svgPoints} ${w},${h}`;

  return (
    <section
      aria-label="Market Snapshot Strip"
      className="panel mb-3 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
    >
      {/* Left: Ticker, Latest Price, Day Change & Feed Indicator */}
      <div className="flex flex-wrap items-center gap-3 min-w-0">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold tracking-tight num" style={{ color: 'var(--tx-strong)' }}>
              {company.ticker}
            </span>
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {company.exchange || (company.market === 'US' ? 'NASDAQ/NYSE' : 'NSE/BSE')}
            </span>
            <span
              className={`text-[10.5px] font-medium px-2 py-0.5 rounded-full border ${
                snapshot.isLiveFeed
                  ? 'delta-pill-pos'
                  : ''
              }`}
              style={
                snapshot.isLiveFeed
                  ? undefined
                  : {
                      borderColor: 'var(--border-strong)',
                      background: 'var(--bg-surface)',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              {loadingFeed
                ? 'Refreshing feed…'
                : snapshot.isLiveFeed
                  ? 'Live Exchange Feed'
                  : 'Delayed / Snapshot Data'}
            </span>
          </div>

          <div className="flex items-baseline gap-2 mt-1 flex-wrap">
            <span className="text-[19px] font-semibold num leading-none" style={{ color: 'var(--tx-strong)' }}>
              {Number.isFinite(snapshot.price)
                ? `${sym}${snapshot.price.toLocaleString(company.currency === 'INR' ? 'en-IN' : 'en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}`
                : '—'}
            </span>
            <span className={`num ${isUp ? 'delta-pill-pos' : 'delta-pill-neg'}`}>
              {Number.isFinite(snapshot.changeAbs) && Number.isFinite(snapshot.changePct)
                ? `${isUp ? '+' : ''}${snapshot.changeAbs.toFixed(2)} (${isUp ? '+' : ''}${snapshot.changePct.toFixed(2)}% · ${range})`
                : `— · ${range}`}
            </span>
          </div>
        </div>

        {/* Sparkline + 1D / 1M / 1Y Toggle */}
        <div
          className="flex items-center gap-2.5 pl-0 sm:pl-3 sm:border-l"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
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
          <div className="text-[10px] uppercase tracking-[0.06em]" style={{ color: 'var(--text-muted)' }}>Market Cap</div>
          <div className="num font-medium" style={{ color: 'var(--tx-strong)' }}>
            {multiples.marketCap > 0
              ? `${sym}${formatNumber(multiples.marketCap, company.currency)} ${unitShort}`
              : '–'}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-[0.06em]" style={{ color: 'var(--text-muted)' }}>P/E Ratio</div>
          <div className="num font-medium" style={{ color: 'var(--tx-strong)' }}>{formatMultiple(multiples.peRatio)}</div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-[0.06em]" style={{ color: 'var(--text-muted)' }}>EV/EBITDA</div>
          <div className="num font-medium" style={{ color: 'var(--tx-strong)' }}>{formatMultiple(multiples.evToEbitda)}</div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-[0.06em]" style={{ color: 'var(--text-muted)' }}>52W H / L</div>
          <div className="num font-medium" style={{ color: 'var(--tx-strong)' }}>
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
});
