import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, RefreshCw, X } from 'lucide-react';
import {
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import {
  computeDcf,
  computeMarketMultiples,
  convertReportedAmount,
  formatMultiple,
  formatNumber,
  formatPercent,
  getCurrencySymbol,
  getShortUnitLabel,
  getValue,
} from '../finance/engine.ts';
import { ILLUSTRATIVE_PEERS } from '../finance/demoData.ts';
import { computeMean, computePercentile } from '../finance/forensics.ts';
import { HISTORICAL_YEARS, type CompanyProfile } from '../finance/types.ts';
import { fetchWithResilience, formatApiErrorMessage } from '../lib/apiClient.ts';
import { optionalAuthHeaders } from '../lib/firebase.ts';
import { CHART_PALETTE, ComboChart } from './Charts.tsx';
import { BattleCompareSection } from './BattleCompareSection.tsx';

type FxMode = 'reported' | 'INR' | 'USD';
type CompareMode = 'table' | 'battle';

function median(values: number[]): number {
  const clean = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (clean.length === 0) return NaN;
  const mid = Math.floor(clean.length / 2);
  return clean.length % 2 === 0 ? (clean[mid - 1] + clean[mid]) / 2 : clean[mid];
}

function pctDiff(active: number, benchmark: number): number {
  if (!Number.isFinite(active) || !Number.isFinite(benchmark) || Math.abs(benchmark) < 1e-6) return NaN;
  return ((active - benchmark) / Math.abs(benchmark)) * 100;
}

function linearRegressionPoints(pts: Array<{ x: number; y: number }>): Array<{ x: number; y: number }> {
  const valid = pts.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (valid.length < 2) return [];
  const n = valid.length;
  const sumX = valid.reduce((a, p) => a + p.x, 0);
  const sumY = valid.reduce((a, p) => a + p.y, 0);
  const sumXY = valid.reduce((a, p) => a + p.x * p.y, 0);
  const sumXX = valid.reduce((a, p) => a + p.x * p.x, 0);
  const denom = n * sumXX - sumX * sumX;
  if (Math.abs(denom) < 1e-9) return [];
  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  const xs = valid.map((p) => p.x);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  return [
    { x: Number(minX.toFixed(1)), y: Number(Math.max(0, slope * minX + intercept).toFixed(1)) },
    { x: Number(maxX.toFixed(1)), y: Number(Math.max(0, slope * maxX + intercept).toFixed(1)) },
  ];
}

export function CompareView({
  company,
  allCompanies,
  preferredCurrency = 'REPORTED',
  defaultUsdInrRate = 84.5,
  onUpdateUsdInrRate,
  onAddPeerCompanies,
  onSelectCompany,
  onAskCopilot,
}: {
  company: CompanyProfile;
  allCompanies: CompanyProfile[];
  preferredCurrency?: 'REPORTED' | 'INR' | 'USD';
  defaultUsdInrRate?: number;
  onUpdateUsdInrRate?: (rate: number) => void;
  onAddPeerCompanies?: (peers: CompanyProfile[], notice: string) => void;
  onSelectCompany?: (id: string) => void;
  onAskCopilot?: (prompt: string) => void;
}) {
  const [compareMode, setCompareMode] = useState<CompareMode>('table');
  const [includeCrossBorder, setIncludeCrossBorder] = useState(true);
  const [fxMode, setFxMode] = useState<FxMode>(() => {
    if (preferredCurrency === 'INR' || preferredCurrency === 'USD') {
      return preferredCurrency;
    }
    return allCompanies.some((c) => c.currency === 'USD') && allCompanies.some((c) => c.currency === 'INR')
      ? 'USD'
      : 'reported';
  });
  const [usdInrRate, setUsdInrRate] = useState<number>(
    () => (defaultUsdInrRate !== 84.5 ? defaultUsdInrRate : company.marketMetrics?.usdInrRate ?? defaultUsdInrRate),
  );
  const [fetchingPeers, setFetchingPeers] = useState(false);
  const [syncingFx, setSyncingFx] = useState(false);
  const [peerStatus, setPeerStatus] = useState<string | null>(null);
  const [peerError, setPeerError] = useState<string | null>(null);
  const [includeDemoPeers, setIncludeDemoPeers] = useState<boolean>(() =>
    allCompanies.every((c) => c.isIllustrativeDemo),
  );
  const [excludedIds, setExcludedIds] = useState<string[]>([]);
  const [addPeerOpen, setAddPeerOpen] = useState(false);

  // Track which subject company IDs have already triggered automatic peer discovery
  const autoFetchedRef = useRef<Set<string>>(new Set());

  // Sync currency preference changes made in SettingsView
  useEffect(() => {
    if (preferredCurrency === 'INR' || preferredCurrency === 'USD') {
      setFxMode(preferredCurrency);
    } else if (preferredCurrency === 'REPORTED') {
      setFxMode('reported');
    }
  }, [preferredCurrency]);

  // Sync baseline USD/INR exchange rate changes made in SettingsView
  useEffect(() => {
    if (Number.isFinite(defaultUsdInrRate) && defaultUsdInrRate > 0) {
      setUsdInrRate(defaultUsdInrRate);
    }
  }, [defaultUsdInrRate]);

  useEffect(() => {
    // Respect an explicit custom Settings rate instead of overwriting it silently
    if (defaultUsdInrRate !== 86) return;
    if (company.marketMetrics?.usdInrRate) {
      setUsdInrRate(company.marketMetrics.usdInrRate);
      return;
    }
    const controller = new AbortController();
    fetchWithResilience('/api/market/fx', {}, { timeoutMs: 10000, retries: 1, signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { usdInrRate?: number } | null) => {
        if (!controller.signal.aborted && data?.usdInrRate) {
          setUsdInrRate(data.usdInrRate);
        }
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
    };
  }, [company.id, company.marketMetrics?.usdInrRate, defaultUsdInrRate]);

  // Auto-switch to normalized currency when cross-currency peers exist in table and no preference set
  useEffect(() => {
    if (preferredCurrency !== 'REPORTED') return;
    const hasUsd = allCompanies.some((c) => !c.isIllustrativeDemo && c.currency === 'USD');
    const hasInr = allCompanies.some((c) => !c.isIllustrativeDemo && c.currency === 'INR');
    if (hasUsd && hasInr && fxMode === 'reported') {
      setFxMode(company.currency === 'INR' ? 'INR' : 'USD');
    }
  }, [allCompanies, company.currency, fxMode, preferredCurrency]);

  const handleSyncLiveFx = async () => {
    if (syncingFx) return;
    setSyncingFx(true);
    setPeerError(null);
    try {
      const resp = await fetchWithResilience('/api/market/fx', {}, { timeoutMs: 10000, retries: 1 });
      if (resp.ok) {
        const data = (await resp.json()) as { usdInrRate?: number };
        if (data.usdInrRate && Number.isFinite(data.usdInrRate)) {
          setUsdInrRate(data.usdInrRate);
          onUpdateUsdInrRate?.(data.usdInrRate);
          setPeerStatus(`Synced live FX rate: 1 USD = ₹${data.usdInrRate.toFixed(2)}.`);
        }
      } else {
        setPeerError('Could not sync live FX rate right now.');
      }
    } catch (err) {
      setPeerError(formatApiErrorMessage(err, 'Could not sync live FX rate.'));
    } finally {
      setSyncingFx(false);
    }
  };

  const fetchLivePeers = useCallback(
    async (crossBorderOverride?: boolean) => {
      if (fetchingPeers) return;
      const crossBorder = crossBorderOverride ?? includeCrossBorder;
      setFetchingPeers(true);
      setPeerError(null);
      try {
        const mkt = company.market ?? (company.currency.toUpperCase() === 'USD' ? 'US' : 'IN');
        const authHeaders = await optionalAuthHeaders();
        const resp = await fetchWithResilience(
          '/api/market/peers',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...authHeaders },
            body: JSON.stringify({
              ticker: company.ticker,
              sector: company.sector,
              market: mkt,
              maxPeers: 5,
              includeCrossBorder: crossBorder,
            }),
          },
          { timeoutMs: 25000, retries: 1 },
        );
        const json = (await resp.json()) as {
          peers?: CompanyProfile[];
          usdInrRate?: number;
          error?: string;
        };
        if (!resp.ok) {
          throw new Error(json.error || 'Could not retrieve live sector peers.');
        }
        if (json.usdInrRate) {
          setUsdInrRate(json.usdInrRate);
        }
        const fetched = json.peers ?? [];
        if (fetched.length === 0) {
          setPeerStatus(`No additional listed peers returned for ${company.ticker}. Try searching a peer in the top bar.`);
          return;
        }
        setIncludeDemoPeers(false);
        if (onAddPeerCompanies) {
          onAddPeerCompanies(
            fetched,
            `Auto-loaded ${fetched.length} sector peer${fetched.length > 1 ? 's' : ''} (${fetched.map((p) => p.ticker).join(', ')}) for ${company.ticker}.`,
          );
        }
        setPeerStatus(
          `Ingested ${fetched.length} live sector peers (${fetched.map((p) => `${p.ticker} · ${p.currency}`).join(', ')}) at 1 USD = ₹${(json.usdInrRate ?? usdInrRate).toFixed(2)}.`,
        );
      } catch (err) {
        setPeerError(formatApiErrorMessage(err, 'Failed to fetch live peers.'));
      } finally {
        setFetchingPeers(false);
      }
    },
    [company.currency, company.market, company.sector, company.ticker, fetchingPeers, includeCrossBorder, onAddPeerCompanies, usdInrRate],
  );

  // Automatically fetch live sector peers when opening Compare on any real/non-demo company
  useEffect(() => {
    if (company.isIllustrativeDemo) return;
    const autoKey = `${company.id}:${company.ticker}:${includeCrossBorder ? 'cb' : 'dom'}`;
    if (autoFetchedRef.current.has(autoKey)) return;

    const existingRealPeers = allCompanies.filter(
      (c) => !c.isIllustrativeDemo && c.id !== company.id && c.ticker !== company.ticker,
    );
    const hasCrossBorderAlready =
      !includeCrossBorder || existingRealPeers.some((p) => p.currency !== company.currency);

    // If user already has >=3 real peers matching mode, don't duplicate fetch unnecessarily
    if (existingRealPeers.length >= 3 && hasCrossBorderAlready) {
      autoFetchedRef.current.add(autoKey);
      return;
    }

    autoFetchedRef.current.add(autoKey);
    fetchLivePeers(includeCrossBorder);
  }, [allCompanies, company.currency, company.id, company.isIllustrativeDemo, company.ticker, fetchLivePeers, includeCrossBorder]);

  const hasNonDemoCompany = allCompanies.some((c) => !c.isIllustrativeDemo);

  const removableCandidates = useMemo(
    () =>
      allCompanies.filter(
        (c) => c.id !== company.id && excludedIds.includes(c.id),
      ),
    [allCompanies, company.id, excludedIds],
  );

  const demoCandidates = useMemo(
    () =>
      ILLUSTRATIVE_PEERS.filter((p) => excludedIds.includes(p.name) || !includeDemoPeers),
    [excludedIds, includeDemoPeers],
  );

  const { rows, activeRow, medianRow, meanRow, scatterPoints, trendLine, percentiles } = useMemo(() => {
    const visibleCompanies = allCompanies.filter(
      (c) =>
        c.id === company.id ||
        (!excludedIds.includes(c.id) && (includeDemoPeers || !hasNonDemoCompany || !c.isIllustrativeDemo)),
    );

    const cRows = visibleCompanies.map((c) => {
      const histYears = c.years.length ? c.years : [...HISTORICAL_YEARS];
      const n = histYears.length - 1;
      const revRaw = getValue(c.inputs, 'rev', n);
      const prevRevRaw = getValue(c.inputs, 'rev', Math.max(0, n - 1));
      const multiples = computeMarketMultiples(c.inputs, c.assumptions, n);
      const dcfEv = computeDcf(c.inputs, c.assumptions, { lastIndex: n, historicalYears: histYears }).ev;
      const ebitda = getValue(c.inputs, 'ebitda', n);
      const evVal = Number.isFinite(multiples.enterpriseValue) && multiples.enterpriseValue > 0
        ? multiples.enterpriseValue
        : dcfEv;

      const targetCur = fxMode === 'reported' ? c.currency : fxMode;
      const targetUnit = targetCur === 'USD' ? 'million' : 'crore';
      const sym = getCurrencySymbol(targetCur);
      const unitShort = getShortUnitLabel(targetUnit);

      const revNorm = convertReportedAmount(revRaw, c.currency, targetCur, usdInrRate);
      const mcapNorm = convertReportedAmount(multiples.marketCap, c.currency, targetCur, usdInrRate);
      const evNorm = convertReportedAmount(evVal, c.currency, targetCur, usdInrRate);

      return {
        id: c.id,
        companyId: c.id,
        shortLabel: c.ticker,
        exchange: c.exchange || (c.currency === 'USD' ? 'NASDAQ' : 'NSE'),
        marketTag: c.currency,
        name: `${c.ticker} · ${c.name}${c.id === company.id ? ' (active)' : ''}`,
        isActive: c.id === company.id,
        isDemo: c.isIllustrativeDemo,
        rev: revNorm,
        revLabel: `${sym}${formatNumber(revNorm, targetCur)} ${unitShort}`,
        mcapLabel: mcapNorm > 0 ? `${sym}${formatNumber(mcapNorm, targetCur)} ${unitShort}` : '–',
        evLabel: evNorm > 0 ? `${sym}${formatNumber(evNorm, targetCur)} ${unitShort}` : '–',
        peRatio: multiples.peRatio,
        pbRatio: multiples.pbRatio,
        evEbitda: Number.isFinite(multiples.evToEbitda) ? multiples.evToEbitda : dcfEv / Math.max(1e-6, ebitda),
        ebitdaMargin: getValue(c.inputs, 'ebitdam', n) * 100,
        patMargin: getValue(c.inputs, 'patm', n) * 100,
        roe: getValue(c.inputs, 'roe', n) * 100,
        de: getValue(c.inputs, 'de', n),
        revGrowth: prevRevRaw > 0 ? (revRaw / prevRevRaw - 1) * 100 : NaN,
      };
    });

    const pRows = includeDemoPeers
      ? ILLUSTRATIVE_PEERS.filter((p) => !excludedIds.includes(p.name)).map((p, idx) => {
          const targetCur = fxMode === 'reported' ? 'INR' : fxMode;
          const targetUnit = targetCur === 'USD' ? 'million' : 'crore';
          const sym = getCurrencySymbol(targetCur);
          const unitShort = getShortUnitLabel(targetUnit);
          const revNorm = convertReportedAmount(p.rev, 'INR', targetCur, usdInrRate);
          const ebitdaProxy = (p.rev * p.ebitdaMargin) / 100;
          const evNorm = convertReportedAmount(ebitdaProxy * p.evEbitda, 'INR', targetCur, usdInrRate);
          return {
            id: p.name,
            companyId: undefined as string | undefined,
            shortLabel: `Peer ${String.fromCharCode(65 + idx)}`,
            exchange: idx % 2 === 0 ? 'NSE' : 'BSE',
            marketTag: 'INR',
            name: p.name,
            isActive: false,
            isDemo: true,
            rev: revNorm,
            revLabel: `${sym}${formatNumber(revNorm, targetCur)} ${unitShort}`,
            mcapLabel: '–',
            evLabel: evNorm > 0 ? `${sym}${formatNumber(evNorm, targetCur)} ${unitShort}` : '–',
            peRatio: Number((p.evEbitda * 1.48).toFixed(1)),
            pbRatio: Number((p.roe / 6.2).toFixed(2)),
            evEbitda: p.evEbitda,
            ebitdaMargin: p.ebitdaMargin,
            patMargin: Number((p.ebitdaMargin * 0.62).toFixed(1)),
            roe: p.roe,
            de: p.de,
            revGrowth: p.revGrowth,
          };
        })
      : [];

    const combined = [...cRows, ...pRows];
    const active = combined.find((r) => r.isActive) ?? combined[0] ?? null;
    const peersOnly = combined.filter((r) => !r.isActive);

    const med =
      peersOnly.length > 0
        ? {
            peRatio: median(peersOnly.map((r) => r.peRatio)),
            pbRatio: median(peersOnly.map((r) => r.pbRatio)),
            evEbitda: median(peersOnly.map((r) => r.evEbitda)),
            ebitdaMargin: median(peersOnly.map((r) => r.ebitdaMargin)),
            patMargin: median(peersOnly.map((r) => r.patMargin)),
            roe: median(peersOnly.map((r) => r.roe)),
            de: median(peersOnly.map((r) => r.de)),
            revGrowth: median(peersOnly.map((r) => r.revGrowth)),
          }
        : null;

    const avg =
      peersOnly.length > 0
        ? {
            peRatio: computeMean(peersOnly.map((r) => r.peRatio)),
            pbRatio: computeMean(peersOnly.map((r) => r.pbRatio)),
            evEbitda: computeMean(peersOnly.map((r) => r.evEbitda)),
            ebitdaMargin: computeMean(peersOnly.map((r) => r.ebitdaMargin)),
            patMargin: computeMean(peersOnly.map((r) => r.patMargin)),
            roe: computeMean(peersOnly.map((r) => r.roe)),
            de: computeMean(peersOnly.map((r) => r.de)),
            revGrowth: computeMean(peersOnly.map((r) => r.revGrowth)),
          }
        : null;

    const sPts = combined
      .filter((r) => Number.isFinite(r.revGrowth) && Number.isFinite(r.evEbitda) && r.evEbitda > 0)
      .map((r) => ({
        name: r.shortLabel,
        fullName: r.name,
        x: Number(r.revGrowth.toFixed(1)),
        y: Number(r.evEbitda.toFixed(1)),
        z: r.isActive ? 260 : 120,
        isActive: r.isActive,
      }));

    const regLine = linearRegressionPoints(sPts);

    const pctBars = active
      ? [
          {
            label: 'Valuation (EV/EBITDA)',
            metricText: formatMultiple(active.evEbitda),
            pct: computePercentile(active.evEbitda, combined.map((r) => r.evEbitda)),
            hint: 'Higher = richer market multiple',
          },
          {
            label: 'Growth (Rev YoY)',
            metricText: formatPercent(active.revGrowth),
            pct: computePercentile(active.revGrowth, combined.map((r) => r.revGrowth)),
            hint: 'Higher = faster top-line expansion',
          },
          {
            label: 'Profitability (EBITDA Margin)',
            metricText: formatPercent(active.ebitdaMargin),
            pct: computePercentile(active.ebitdaMargin, combined.map((r) => r.ebitdaMargin)),
            hint: 'Higher = stronger margin moat',
          },
          {
            label: 'Leverage (Debt / Equity)',
            metricText: formatMultiple(active.de),
            pct: computePercentile(active.de, combined.map((r) => r.de)),
            hint: 'Lower = cleaner balance sheet',
          },
        ]
      : [];

    return {
      rows: combined,
      activeRow: active,
      medianRow: med,
      meanRow: avg,
      scatterPoints: sPts,
      trendLine: regLine,
      percentiles: pctBars,
    };
  }, [allCompanies, company.id, excludedIds, fxMode, hasNonDemoCompany, includeDemoPeers, usdInrRate]);

  const labels = rows.map((r) => r.shortLabel);
  const activeCurrencyNote =
    fxMode === 'reported'
      ? 'Native reporting currency per company'
      : fxMode === 'INR'
        ? `Normalized to INR crore at 1 USD = ₹${usdInrRate.toFixed(2)}`
        : `Normalized to USD million at 1 USD = ₹${usdInrRate.toFixed(2)}`;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2>Peer &amp; cross-border comparison</h2>
          <div className="seg" role="tablist" aria-label="Comparison layout">
            <button
              type="button"
              role="tab"
              aria-selected={compareMode === 'table'}
              className={`btn text-[11px] py-1 px-2.5 ${compareMode === 'table' ? 'act' : ''}`}
              onClick={() => setCompareMode('table')}
            >
              Full Peer Comps Table
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={compareMode === 'battle'}
              className={`btn text-[11px] py-1 px-2.5 ${compareMode === 'battle' ? 'act' : ''}`}
              onClick={() => setCompareMode('battle')}
            >
              Head-to-Head Battle
            </button>
          </div>
        </div>
        <span className="text-xs text-[var(--text-muted)] num">{activeCurrencyNote}</span>
      </div>
      <p className="mut mt-1">
        {compareMode === 'battle'
          ? 'Split side-by-side comparison with auto FX normalization, winner badges, 5-axis radar scoring, and indexed revenue trajectory.'
          : 'Live sector peers auto-ingest across domestic and global markets. Toggle FX normalization or adjust USD/INR to compare multiples side by side.'}
      </p>

      {compareMode === 'battle' ? (
        <div className="mt-3">
          <BattleCompareSection
            defaultLeft={company}
            companies={allCompanies}
            usdInrRate={usdInrRate}
            onAskCopilot={onAskCopilot}
          />
        </div>
      ) : (
      <>
      <div className="panel px-3 py-2.5 my-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            className={`btn pri btn-ingest-fill text-xs py-1 px-3 inline-flex items-center gap-1.5 ${fetchingPeers ? 'is-loading' : ''}`}
            onClick={() => fetchLivePeers()}
            disabled={fetchingPeers}
          >
            <RefreshCw className={`w-3 h-3 ${fetchingPeers ? 'animate-spin' : ''}`} />
            {fetchingPeers ? `Ingesting ${company.ticker} peers…` : `Refresh ${company.ticker} peers`}
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setAddPeerOpen((v) => !v)}
              className="btn btn-tactile-press text-xs py-1 px-2.5 inline-flex items-center gap-1"
              aria-expanded={addPeerOpen}
            >
              <Plus className="w-3 h-3" /> Add Peer
            </button>
            {addPeerOpen && (
              <div className="absolute left-0 top-full mt-1.5 z-30 w-64 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-xl p-1.5 space-y-0.5">
                {removableCandidates.length === 0 && demoCandidates.length === 0 ? (
                  <div className="text-[11px] text-[var(--text-muted)] px-2 py-2">
                    All workspace peers are active in this comp set.
                  </div>
                ) : (
                  <>
                    {removableCandidates.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setExcludedIds((prev) => prev.filter((id) => id !== c.id));
                          setAddPeerOpen(false);
                        }}
                        className="w-full text-left rounded px-2 py-1.5 text-[11.5px] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] flex items-center justify-between cursor-pointer"
                      >
                        <span className="truncate">{c.ticker} · {c.name}</span>
                        <span className="font-mono text-[10px] text-[var(--mode-accent)]">+ Add</span>
                      </button>
                    ))}
                    {demoCandidates.map((p) => (
                      <button
                        key={p.name}
                        type="button"
                        onClick={() => {
                          setIncludeDemoPeers(true);
                          setExcludedIds((prev) => prev.filter((id) => id !== p.name));
                          setAddPeerOpen(false);
                        }}
                        className="w-full text-left rounded px-2 py-1.5 text-[11.5px] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] flex items-center justify-between cursor-pointer"
                      >
                        <span className="truncate">{p.name}</span>
                        <span className="font-mono text-[10px] text-[var(--text-muted)]">+ Demo</span>
                      </button>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={includeCrossBorder}
              onChange={(e) => {
                const next = e.target.checked;
                setIncludeCrossBorder(next);
                if (!company.isIllustrativeDemo) {
                  fetchLivePeers(next);
                }
              }}
              className="accent-[var(--mode-accent)]"
            />
            Global cross-border (IN ↔ US)
          </label>

          <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] cursor-pointer">
            <input
              type="checkbox"
              checked={includeDemoPeers}
              onChange={(e) => setIncludeDemoPeers(e.target.checked)}
              className="accent-[var(--mode-accent)]"
            />
            Illustrative benchmarks
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[var(--text-muted)]">FX Basis</span>
          <div className="seg" role="group" aria-label="FX normalization currency">
            {(
              [
                ['reported', 'Reported'],
                ['INR', '₹ INR (Cr)'],
                ['USD', '$ USD (Mn)'],
              ] as Array<[FxMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                className={`btn text-xs py-1 px-2 ${fxMode === mode ? 'act' : ''}`}
                onClick={() => setFxMode(mode)}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-1 text-xs">
            <span className="text-[var(--text-muted)]">₹/USD</span>
            <input
              type="number"
              step={0.1}
              value={usdInrRate}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (Number.isFinite(v) && v > 0) {
                  setUsdInrRate(v);
                  onUpdateUsdInrRate?.(v);
                }
              }}
              aria-label="USD to INR exchange rate"
              className="fs-input num font-mono w-[68px]"
            />
          </label>

          <button
            type="button"
            aria-label="Sync FX rate"
            className="btn btn-icon-spin text-[11px] py-1 px-2 inline-flex items-center gap-1"
            onClick={handleSyncLiveFx}
            disabled={syncingFx}
            title="Sync live USD/INR spot exchange rate"
          >
            <span className="spin-glyph" aria-hidden="true"><RefreshCw className="w-3 h-3" /></span>
            <span>{syncingFx ? '…' : 'Sync FX'}</span>
          </button>
        </div>
      </div>

      {fetchingPeers && (
        <div className="panel px-3 py-2 mb-2.5 space-y-1.5" aria-live="polite">
          <div className="text-xs font-medium text-[var(--text-primary)]">
            Discovering &amp; ingesting live {company.sector} peers for {company.ticker}…
          </div>
          <div className="skeleton-line w-full" />
          <div className="skeleton-line w-2/3" />
        </div>
      )}

      {peerStatus && <p className="text-xs text-emerald-600 dark:text-emerald-400 mb-2">{peerStatus}</p>}
      {peerError && <p className="text-xs text-rose-600 dark:text-rose-400 mb-2">{peerError}</p>}

      <div className="grid grid-cols-12 gap-2.5 mt-2.5">
        <div className="panel col-span-12">
          <div className="ph flex flex-wrap items-center justify-between gap-2">
            <span>Banker Trading Comps Sheet</span>
            <span className="font-mono text-[10.5px]">{activeCurrencyNote}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="fs-table num font-mono">
              <thead>
                <tr>
                  <th className="font-sans">Company / Ticker</th>
                  <th className="font-sans">Exch</th>
                  <th>Market Cap</th>
                  <th>Ent. Value</th>
                  <th>Revenue</th>
                  <th>EBITDA %</th>
                  <th>PAT %</th>
                  <th>ROE %</th>
                  <th>P/E</th>
                  <th>EV/EBITDA</th>
                  <th>P/B</th>
                  <th className="font-sans w-8" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={r.isActive ? 'b bg-[var(--mode-accent-soft)]' : ''}>
                    <td className="font-sans">
                      {r.companyId && onSelectCompany && !r.isActive ? (
                        <button
                          type="button"
                          onClick={() => onSelectCompany(r.companyId!)}
                          className="bg-transparent border-0 p-0 text-left text-[var(--text-primary)] hover:text-[var(--mode-accent)] cursor-pointer underline decoration-[var(--border-strong)]"
                        >
                          {r.name}
                        </button>
                      ) : (
                        r.name
                      )}
                    </td>
                    <td className="font-sans">
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                        {r.exchange}
                      </span>
                    </td>
                    <td>{r.mcapLabel}</td>
                    <td>{r.evLabel}</td>
                    <td>{r.revLabel}</td>
                    <td>{formatPercent(r.ebitdaMargin)}</td>
                    <td>{formatPercent(r.patMargin)}</td>
                    <td>{formatPercent(r.roe)}</td>
                    <td>{formatMultiple(r.peRatio)}</td>
                    <td>{formatMultiple(r.evEbitda)}</td>
                    <td>{formatMultiple(r.pbRatio)}</td>
                    <td className="text-right">
                      {!r.isActive && (
                        <button
                          type="button"
                          onClick={() => setExcludedIds((prev) => [...prev, r.id])}
                          aria-label={`Remove ${r.name} from peer comps`}
                          className="p-1 rounded hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {medianRow && (
                  <tr className="b border-t-2 border-[var(--border-strong)] bg-[var(--bg-elevated)]">
                    <td className="font-sans font-semibold text-[var(--text-primary)]">Peer Median</td>
                    <td className="font-sans text-[var(--text-muted)]">–</td>
                    <td>–</td>
                    <td>–</td>
                    <td>–</td>
                    <td>{formatPercent(medianRow.ebitdaMargin)}</td>
                    <td>{formatPercent(medianRow.patMargin)}</td>
                    <td>{formatPercent(medianRow.roe)}</td>
                    <td>{formatMultiple(medianRow.peRatio)}</td>
                    <td>{formatMultiple(medianRow.evEbitda)}</td>
                    <td>{formatMultiple(medianRow.pbRatio)}</td>
                    <td />
                  </tr>
                )}
                {meanRow && (
                  <tr className="bg-[var(--bg-elevated)]">
                    <td className="font-sans text-[var(--text-secondary)] font-medium">Peer Mean</td>
                    <td className="font-sans text-[var(--text-muted)]">–</td>
                    <td>–</td>
                    <td>–</td>
                    <td>–</td>
                    <td>{formatPercent(meanRow.ebitdaMargin)}</td>
                    <td>{formatPercent(meanRow.patMargin)}</td>
                    <td>{formatPercent(meanRow.roe)}</td>
                    <td>{formatMultiple(meanRow.peRatio)}</td>
                    <td>{formatMultiple(meanRow.evEbitda)}</td>
                    <td>{formatMultiple(meanRow.pbRatio)}</td>
                    <td />
                  </tr>
                )}
                {medianRow && activeRow && (
                  <tr className="b bg-[var(--bg-base)]">
                    <td className="font-sans text-[var(--text-primary)]">
                      {activeRow.shortLabel} vs. Median (Prem / Disc)
                    </td>
                    <td className="font-sans text-[var(--text-muted)]">Δ%</td>
                    <td>–</td>
                    <td>–</td>
                    <td>–</td>
                    {[
                      pctDiff(activeRow.ebitdaMargin, medianRow.ebitdaMargin),
                      pctDiff(activeRow.patMargin, medianRow.patMargin),
                      pctDiff(activeRow.roe, medianRow.roe),
                      pctDiff(activeRow.peRatio, medianRow.peRatio),
                      pctDiff(activeRow.evEbitda, medianRow.evEbitda),
                      pctDiff(activeRow.pbRatio, medianRow.pbRatio),
                    ].map((diff, idx) => {
                      const pos = Number.isFinite(diff) && diff >= 0;
                      const isValuationCol = idx >= 3;
                      const colorClass = !Number.isFinite(diff)
                        ? 'text-[var(--text-muted)]'
                        : isValuationCol
                          ? pos
                            ? 'text-amber-600 dark:text-amber-300'
                            : 'text-emerald-600 dark:text-emerald-400'
                          : pos
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400';
                      return (
                        <td key={idx} className={`font-semibold ${colorClass}`}>
                          {Number.isFinite(diff) ? `${pos ? '+' : ''}${diff.toFixed(1)}%` : '–'}
                        </td>
                      );
                    })}
                    <td />
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Visual Peer Positioning: Recharts Scatter Plot + Percentile Range Bars */}
        <div className="panel col-span-12 lg:col-span-7">
          <div className="ph flex items-center justify-between gap-2">
            <span>Valuation vs. Growth Positioning</span>
            <span className="font-mono text-[10.5px]">EV/EBITDA (Y) vs Revenue Growth % (X)</span>
          </div>
          <div className="p-3 h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 14, right: 20, bottom: 18, left: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis
                  type="number"
                  dataKey="x"
                  name="Rev Growth"
                  unit="%"
                  tick={{ fontSize: 11, fill: 'var(--chart-axis)' }}
                  stroke="var(--border-subtle)"
                />
                <YAxis
                  type="number"
                  dataKey="y"
                  name="EV/EBITDA"
                  unit="x"
                  tick={{ fontSize: 11, fill: 'var(--chart-axis)' }}
                  stroke="var(--border-subtle)"
                />
                <ZAxis type="number" dataKey="z" range={[90, 280]} />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const d = payload[0]?.payload as { fullName?: string; x?: number; y?: number; isActive?: boolean };
                    if (!d?.fullName) return null;
                    return (
                      <div className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-2 shadow-lg text-[11px] font-mono">
                        <div className="font-sans font-semibold text-[var(--text-primary)] mb-1">
                          {d.fullName}
                        </div>
                        <div className="text-[var(--text-secondary)]">EV/EBITDA: {d.y}x</div>
                        <div className="text-[var(--text-secondary)]">Rev Growth: {d.x}%</div>
                      </div>
                    );
                  }}
                />
                {trendLine.length === 2 && (
                  <Scatter
                    name="Trendline"
                    data={trendLine}
                    fill="none"
                    line={{ stroke: '#94a3b8', strokeDasharray: '5 4', strokeWidth: 1.5 }}
                    shape={() => <g />}
                    isAnimationActive={false}
                  />
                )}
                <Scatter name="Peers" data={scatterPoints} isAnimationActive>
                  {scatterPoints.map((entry, idx) => (
                    <Cell
                      key={entry.name + idx}
                      fill={entry.isActive ? '#10b981' : '#64748b'}
                      stroke={entry.isActive ? '#ecfdf5' : '#cbd5e1'}
                      strokeWidth={entry.isActive ? 2.5 : 1}
                    />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel col-span-12 lg:col-span-5">
          <div className="ph">
            Peer Percentile Rank
            <span>0th–100th vs comp set</span>
          </div>
          <div className="p-3.5 space-y-4">
            {percentiles.map((bar) => {
              const p = bar.pct ?? 50;
              return (
                <div key={bar.label}>
                  <div className="flex items-center justify-between text-[12px] mb-1">
                    <span className="font-medium text-[var(--text-primary)]">{bar.label}</span>
                    <span className="font-mono tabular-nums text-[11.5px] font-semibold text-[var(--mode-accent)]">
                      {bar.metricText} · P{bar.pct ?? '–'}
                    </span>
                  </div>
                  <div className="relative h-2.5 rounded-full bg-[var(--bg-hover)] overflow-visible">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-slate-500/35 via-[var(--mode-accent)]/60 to-[var(--mode-accent)] transition-all duration-300"
                      style={{ width: `${Math.max(4, p)}%` }}
                    />
                    <div
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-[var(--mode-accent)] ring-2 ring-[var(--bg-surface)] shadow"
                      style={{ left: `${Math.max(3, Math.min(97, p))}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[9.5px] font-mono text-[var(--text-muted)] mt-1">
                    <span>0th</span>
                    <span className="font-sans">{bar.hint}</span>
                    <span>100th</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="panel col-span-12 lg:col-span-6">
          <div className="ph">
            EV / EBITDA multiple
            <span>times</span>
          </div>
          <div className="pb">
            <ComboChart
              labels={labels}
              bars={[
                {
                  name: 'EV / EBITDA',
                  color: CHART_PALETTE[3],
                  values: rows.map((r) => (Number.isFinite(r.evEbitda) ? r.evEbitda : 0)),
                },
              ]}
              ariaLabel="Peer comparison EV to EBITDA multiple"
            />
          </div>
        </div>

        <div className="panel col-span-12 lg:col-span-6">
          <div className="ph">
            EBITDA margin & ROE
            <span>%</span>
          </div>
          <div className="pb">
            <ComboChart
              labels={labels}
              bars={[
                { name: 'EBITDA margin %', color: CHART_PALETTE[1], values: rows.map((r) => r.ebitdaMargin) },
                { name: 'ROE %', color: CHART_PALETTE[2], values: rows.map((r) => r.roe) },
              ]}
              ariaLabel="Peer comparison EBITDA margin and ROE"
            />
          </div>
        </div>
      </div>
      </>
      )}
    </div>
  );
}
