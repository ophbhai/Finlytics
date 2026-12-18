import { useCallback, useEffect, useRef, useState } from 'react';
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
import { HISTORICAL_YEARS, type CompanyProfile } from '../finance/types.ts';
import { optionalAuthHeaders } from '../lib/firebase.ts';
import { CHART_PALETTE, ComboChart } from './Charts.tsx';

type FxMode = 'reported' | 'INR' | 'USD';

function median(values: number[]): number {
  const clean = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (clean.length === 0) return NaN;
  const mid = Math.floor(clean.length / 2);
  return clean.length % 2 === 0 ? (clean[mid - 1] + clean[mid]) / 2 : clean[mid];
}

export function CompareView({
  company,
  allCompanies,
  preferredCurrency = 'REPORTED',
  defaultUsdInrRate = 86,
  onUpdateUsdInrRate,
  onAddPeerCompanies,
  onSelectCompany,
}: {
  company: CompanyProfile;
  allCompanies: CompanyProfile[];
  preferredCurrency?: 'REPORTED' | 'INR' | 'USD';
  defaultUsdInrRate?: number;
  onUpdateUsdInrRate?: (rate: number) => void;
  onAddPeerCompanies?: (peers: CompanyProfile[], notice: string) => void;
  onSelectCompany?: (id: string) => void;
}) {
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
    () => (defaultUsdInrRate !== 86 ? defaultUsdInrRate : company.marketMetrics?.usdInrRate ?? defaultUsdInrRate),
  );
  const [fetchingPeers, setFetchingPeers] = useState(false);
  const [syncingFx, setSyncingFx] = useState(false);
  const [peerStatus, setPeerStatus] = useState<string | null>(null);
  const [peerError, setPeerError] = useState<string | null>(null);
  const [includeDemoPeers, setIncludeDemoPeers] = useState<boolean>(() =>
    allCompanies.every((c) => c.isIllustrativeDemo),
  );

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
    let cancelled = false;
    fetch('/api/market/fx')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { usdInrRate?: number } | null) => {
        if (!cancelled && data?.usdInrRate) {
          setUsdInrRate(data.usdInrRate);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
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
    setSyncingFx(true);
    try {
      const resp = await fetch('/api/market/fx');
      if (resp.ok) {
        const data = (await resp.json()) as { usdInrRate?: number };
        if (data.usdInrRate) {
          setUsdInrRate(data.usdInrRate);
          onUpdateUsdInrRate?.(data.usdInrRate);
          setPeerStatus(`Synced live FX rate: 1 USD = ₹${data.usdInrRate.toFixed(2)}.`);
        }
      }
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
        const resp = await fetch('/api/market/peers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({
            ticker: company.ticker,
            sector: company.sector,
            market: mkt,
            maxPeers: 5,
            includeCrossBorder: crossBorder,
          }),
        });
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
        setPeerError(err instanceof Error ? err.message : 'Failed to fetch live peers.');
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
  const visibleCompanies = allCompanies.filter(
    (c) => c.id === company.id || includeDemoPeers || !hasNonDemoCompany || !c.isIllustrativeDemo,
  );

  const companyRows = visibleCompanies.map((c) => {
    const histYears = c.years.length ? c.years : [...HISTORICAL_YEARS];
    const n = histYears.length - 1;
    const revRaw = getValue(c.inputs, 'rev', n);
    const prevRevRaw = getValue(c.inputs, 'rev', Math.max(0, n - 1));
    const multiples = computeMarketMultiples(c.inputs, c.assumptions, n);
    const dcfEv = computeDcf(c.inputs, c.assumptions, { lastIndex: n, historicalYears: histYears }).ev;
    const ebitda = getValue(c.inputs, 'ebitda', n);

    const targetCur = fxMode === 'reported' ? c.currency : fxMode;
    const targetUnit = targetCur === 'USD' ? 'million' : 'crore';
    const sym = getCurrencySymbol(targetCur);
    const unitShort = getShortUnitLabel(targetUnit);

    const revNorm = convertReportedAmount(revRaw, c.currency, targetCur, usdInrRate);
    const mcapNorm = convertReportedAmount(multiples.marketCap, c.currency, targetCur, usdInrRate);

    return {
      id: c.id,
      companyId: c.id,
      shortLabel: c.ticker,
      marketTag: c.currency,
      name: `${c.ticker} · ${c.name}${c.id === company.id ? ' (active)' : ''}`,
      isActive: c.id === company.id,
      isDemo: c.isIllustrativeDemo,
      rev: revNorm,
      revLabel: `${sym}${formatNumber(revNorm, targetCur)} ${unitShort}`,
      mcapLabel: mcapNorm > 0 ? `${sym}${formatNumber(mcapNorm, targetCur)} ${unitShort}` : '–',
      peRatio: multiples.peRatio,
      pbRatio: multiples.pbRatio,
      evEbitda: Number.isFinite(multiples.evToEbitda) ? multiples.evToEbitda : dcfEv / ebitda,
      ebitdaMargin: getValue(c.inputs, 'ebitdam', n) * 100,
      roe: getValue(c.inputs, 'roe', n) * 100,
      de: getValue(c.inputs, 'de', n),
      revGrowth: prevRevRaw > 0 ? (revRaw / prevRevRaw - 1) * 100 : NaN,
    };
  });

  const peerRows = includeDemoPeers
    ? ILLUSTRATIVE_PEERS.map((p, idx) => {
        const targetCur = fxMode === 'reported' ? 'INR' : fxMode;
        const targetUnit = targetCur === 'USD' ? 'million' : 'crore';
        const sym = getCurrencySymbol(targetCur);
        const unitShort = getShortUnitLabel(targetUnit);
        const revNorm = convertReportedAmount(p.rev, 'INR', targetCur, usdInrRate);
        return {
          id: p.name,
          companyId: undefined as string | undefined,
          shortLabel: `Peer ${String.fromCharCode(65 + idx)}`,
          marketTag: 'INR',
          name: p.name,
          isActive: false,
          isDemo: true,
          rev: revNorm,
          revLabel: `${sym}${formatNumber(revNorm, targetCur)} ${unitShort}`,
          mcapLabel: '–',
          peRatio: NaN,
          pbRatio: NaN,
          evEbitda: p.evEbitda,
          ebitdaMargin: p.ebitdaMargin,
          roe: p.roe,
          de: p.de,
          revGrowth: p.revGrowth,
        };
      })
    : [];

  const rows = [...companyRows, ...peerRows];
  const compRowsExcludingActive = rows.filter((r) => !r.isActive);
  const medianRow =
    compRowsExcludingActive.length > 0
      ? {
          peRatio: median(compRowsExcludingActive.map((r) => r.peRatio)),
          pbRatio: median(compRowsExcludingActive.map((r) => r.pbRatio)),
          evEbitda: median(compRowsExcludingActive.map((r) => r.evEbitda)),
          ebitdaMargin: median(compRowsExcludingActive.map((r) => r.ebitdaMargin)),
          roe: median(compRowsExcludingActive.map((r) => r.roe)),
          de: median(compRowsExcludingActive.map((r) => r.de)),
          revGrowth: median(compRowsExcludingActive.map((r) => r.revGrowth)),
        }
      : null;

  const labels = rows.map((r) => r.shortLabel);
  const activeCurrencyNote =
    fxMode === 'reported'
      ? 'Native reporting currency per company'
      : fxMode === 'INR'
        ? `Normalized to INR crore at 1 USD = ₹${usdInrRate.toFixed(2)}`
        : `Normalized to USD million at 1 USD = ₹${usdInrRate.toFixed(2)}`;

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2>Peer & cross-border comparison</h2>
        <span className="text-xs text-[#8e8e9a] num">{activeCurrencyNote}</span>
      </div>
      <p className="mut mt-1">
        Live sector peers auto-ingest across domestic and global markets. Toggle FX normalization or adjust USD/INR to compare multiples side by side.
      </p>

      <div className="panel px-3 py-2.5 my-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            className="btn pri text-xs py-1 px-3"
            onClick={() => fetchLivePeers()}
            disabled={fetchingPeers}
          >
            {fetchingPeers ? `Ingesting ${company.ticker} peers…` : `Refresh ${company.ticker} peers`}
          </button>

          <label className="inline-flex items-center gap-1.5 text-xs text-[#d4d4dc] cursor-pointer">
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
              className="accent-white"
            />
            Global cross-border peers (IN ↔ US)
          </label>

          <label className="inline-flex items-center gap-1.5 text-xs text-[#8e8e9a] cursor-pointer">
            <input
              type="checkbox"
              checked={includeDemoPeers}
              onChange={(e) => setIncludeDemoPeers(e.target.checked)}
              className="accent-white"
            />
            Illustrative benchmarks
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[#8e8e9a]">FX Basis</span>
          <div className="seg" role="group" aria-label="FX normalization currency">
            {(
              [
                ['reported', 'Reported'],
                ['INR', 'INR (₹ cr)'],
                ['USD', 'USD ($ M)'],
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
            <span className="text-[#8e8e9a]">USD/INR</span>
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
              className="fs-input num w-[68px]"
            />
          </label>

          <button
            type="button"
            className="btn text-[11px] py-1 px-2"
            onClick={handleSyncLiveFx}
            disabled={syncingFx}
            title="Sync live USD/INR spot exchange rate"
          >
            {syncingFx ? '…' : 'Sync FX'}
          </button>
        </div>
      </div>

      {fetchingPeers && (
        <div className="panel px-3 py-2 mb-2.5 space-y-1.5" aria-live="polite">
          <div className="text-xs text-white font-medium">
            Discovering & ingesting live {company.sector} peers for {company.ticker}…
          </div>
          <div className="skeleton-line w-full" />
          <div className="skeleton-line w-2/3" />
        </div>
      )}

      {peerStatus && <p className="text-xs text-[#34d399] mb-2">{peerStatus}</p>}
      {peerError && <p className="text-xs text-[#f87171] mb-2">{peerError}</p>}

      <div className="grid grid-cols-12 gap-2.5 mt-2.5">
        <div className="panel col-span-12">
          <div className="ph">
            Side-by-side trading comps
            <span>{activeCurrencyNote}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="fs-table num">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Currency</th>
                  <th>Revenue</th>
                  <th>Market Cap</th>
                  <th>EV / EBITDA</th>
                  <th>P/E</th>
                  <th>P/B</th>
                  <th>EBITDA margin</th>
                  <th>ROE</th>
                  <th>Debt / equity</th>
                  <th>Rev growth</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={r.isActive ? 'b' : ''}>
                    <td>
                      {r.companyId && onSelectCompany && !r.isActive ? (
                        <button
                          type="button"
                          onClick={() => onSelectCompany(r.companyId!)}
                          className="bg-transparent border-0 p-0 text-left text-[#f4f4f6] hover:text-white cursor-pointer underline decoration-[#3a3a46]"
                        >
                          {r.name}
                        </button>
                      ) : (
                        r.name
                      )}
                    </td>
                    <td className="text-[#8e8e9a]">{r.marketTag}</td>
                    <td>{r.revLabel}</td>
                    <td>{r.mcapLabel}</td>
                    <td>{formatMultiple(r.evEbitda)}</td>
                    <td>{formatMultiple(r.peRatio)}</td>
                    <td>{formatMultiple(r.pbRatio)}</td>
                    <td>{formatPercent(r.ebitdaMargin)}</td>
                    <td>{formatPercent(r.roe)}</td>
                    <td>{formatMultiple(r.de)}</td>
                    <td>{formatPercent(r.revGrowth)}</td>
                  </tr>
                ))}
                {medianRow && (
                  <tr className="b text-white">
                    <td>Peer Median (excl. active)</td>
                    <td className="text-[#8e8e9a]">–</td>
                    <td>–</td>
                    <td>–</td>
                    <td>{formatMultiple(medianRow.evEbitda)}</td>
                    <td>{formatMultiple(medianRow.peRatio)}</td>
                    <td>{formatMultiple(medianRow.pbRatio)}</td>
                    <td>{formatPercent(medianRow.ebitdaMargin)}</td>
                    <td>{formatPercent(medianRow.roe)}</td>
                    <td>{formatMultiple(medianRow.de)}</td>
                    <td>{formatPercent(medianRow.revGrowth)}</td>
                  </tr>
                )}
              </tbody>
            </table>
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
    </div>
  );
}
