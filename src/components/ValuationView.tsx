import { useEffect, useMemo, useState } from 'react';
import { RotateCcw, SlidersHorizontal, Target } from 'lucide-react';
import {
  SCENARIO_PRESETS,
  computeCapmWacc,
  computeDcf,
  deriveDefaultWaccInputs,
  formatMultiple,
  formatNumber,
  formatPercent,
  getCurrencySymbol,
  getShortUnitLabel,
  getValue,
} from '../finance/engine.ts';
import {
  HISTORICAL_YEARS,
  type Assumptions,
  type CompanyProfile,
  type DcfResult,
  type ScenarioKey,
  type WaccInputs,
} from '../finance/types.ts';
import { buildFallbackSnapshot } from '../finance/analytics.ts';
import { solveReverseDcf } from '../finance/forensics.ts';
import { CHART_PALETTE, FootballFieldChart } from './Charts.tsx';

interface ValuationViewProps {
  company: CompanyProfile;
  onUpdateAssumptions: (patch: Partial<Assumptions>) => void;
  onOpenOutlook?: () => void;
}

export function ValuationView({ company, onUpdateAssumptions, onOpenOutlook }: ValuationViewProps) {
  const inputs = company.inputs;
  const A = company.assumptions;
  const histYears = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const n = histYears.length - 1;
  const latestYr = histYears[n] ?? 'FY24';
  const sym = getCurrencySymbol(company.currency);
  const unitShort = getShortUnitLabel(company.unitLabel);

  const [waccOpen, setWaccOpen] = useState(false);
  const [waccInputs, setWaccInputs] = useState<WaccInputs>(() => deriveDefaultWaccInputs(company));
  const [waccBusy, setWaccBusy] = useState(false);
  const [waccNotice, setWaccNotice] = useState<string | null>(null);
  const [previewCell, setPreviewCell] = useState<{ wacc: number; tg: number } | null>(null);

  useEffect(() => {
    setWaccInputs(deriveDefaultWaccInputs(company));
    setWaccNotice(null);
    setPreviewCell(null);
  }, [company.id, company.assumptions.px, company.assumptions.sh, company.assumptions.tx]);

  const waccCalc = useMemo(() => computeCapmWacc(waccInputs), [waccInputs]);

  async function refreshLiveBetaAndRf() {
    setWaccBusy(true);
    setWaccNotice(null);
    try {
      const mkt = company.market ?? (company.currency.toUpperCase() === 'USD' ? 'US' : 'IN');
      const url = `/api/market/wacc-inputs?ticker=${encodeURIComponent(company.ticker)}&market=${mkt}`;
      const resp = await fetch(url);
      if (!resp.ok) throw new Error('Live market WACC feed unavailable');
      const data = (await resp.json()) as {
        beta?: number | null;
        riskFreeRatePct?: number;
        equityRiskPremiumPct?: number;
      };
      setWaccInputs((prev) => ({
        ...prev,
        riskFreeRatePct:
          typeof data.riskFreeRatePct === 'number' ? data.riskFreeRatePct : prev.riskFreeRatePct,
        beta: typeof data.beta === 'number' ? data.beta : prev.beta,
        equityRiskPremiumPct:
          typeof data.equityRiskPremiumPct === 'number'
            ? data.equityRiskPremiumPct
            : prev.equityRiskPremiumPct,
      }));
      setWaccNotice(
        data.beta != null
          ? `Synced 1Y equity beta (${data.beta.toFixed(2)}) and benchmark Rf (${data.riskFreeRatePct?.toFixed(2)}%).`
          : `Synced benchmark Rf (${data.riskFreeRatePct?.toFixed(2)}%).`,
      );
    } catch (err) {
      setWaccNotice(err instanceof Error ? err.message : 'Could not refresh live beta.');
    } finally {
      setWaccBusy(false);
    }
  }

  const effectiveWacc = previewCell ? previewCell.wacc : A.w;
  const effectiveTg = previewCell ? previewCell.tg : A.tg;

  const dPerp = useMemo(
    () =>
      computeDcf(inputs, A, {
        wacc: effectiveWacc,
        terminalGrowth: effectiveTg,
        lastIndex: n,
        historicalYears: histYears,
      }),
    [inputs, A, effectiveWacc, effectiveTg, n, histYears],
  );
  const dExit = useMemo(
    () =>
      computeDcf(inputs, A, {
        wacc: effectiveWacc,
        terminalGrowth: effectiveTg,
        exitMultiple: A.xm,
        lastIndex: n,
        historicalYears: histYears,
      }),
    [inputs, A, effectiveWacc, effectiveTg, n, histYears],
  );
  const reverseDcf = useMemo(
    () => solveReverseDcf(inputs, A, n, histYears, company.currency),
    [inputs, A, n, histYears, company.currency],
  );

  const renderBridgeRows = (d: DcfResult, isExit: boolean) => {
    const ebitdaLatest = getValue(inputs, 'ebitda', n);
    const rows: Array<{ label: string; value: string; bold?: boolean }> = [
      {
        label: isExit ? `Terminal EBITDA × ${A.xm}x` : 'Terminal-year FCFF',
        value: formatNumber(isExit ? d.f[4].ebitda : d.f[4].fcff, company.currency),
      },
      { label: 'Terminal value', value: formatNumber(d.tv, company.currency) },
      { label: 'PV of terminal value', value: formatNumber(d.pvtv, company.currency) },
      { label: 'Sum of PV of FCFF', value: formatNumber(d.pv, company.currency) },
      { label: 'Enterprise value', value: formatNumber(d.ev, company.currency), bold: true },
      { label: '(−) Net debt', value: formatNumber(d.nd, company.currency) },
      { label: 'Equity value', value: formatNumber(d.eq, company.currency), bold: true },
      { label: `Shares (${company.unitLabel})`, value: formatNumber(A.sh, company.currency) },
      { label: `Implied price (${sym})`, value: formatNumber(d.px, company.currency), bold: true },
      {
        label: 'Premium / (discount) to current',
        value: formatPercent((d.px / A.px - 1) * 100),
      },
      { label: 'PV of TV as % of EV', value: formatPercent((d.pvtv / d.ev) * 100) },
      { label: `Implied EV / ${latestYr} EBITDA`, value: formatMultiple(d.ev / ebitdaLatest) },
    ];

    return rows.map((r) => (
      <tr key={r.label} className={r.bold ? 'b' : ''}>
        <td>{r.label}</td>
        <td>{r.value}</td>
      </tr>
    ));
  };

  const scenarioList: ScenarioKey[] = ['bear', 'base', 'bull'];
  const scenarioPrices = (exitMult?: number): [number, number, number] => {
    const vals = scenarioList.map((sc) => {
      const overrides =
        sc === A.sc
          ? {}
          : sc === 'bear'
            ? { g: Math.max(1, Number((A.g - 3).toFixed(1))), m: Math.max(3, Number((A.m - 2).toFixed(1))) }
            : sc === 'bull'
              ? { g: Number((A.g + 3).toFixed(1)), m: Math.min(80, Number((A.m + 2).toFixed(1))) }
              : { g: SCENARIO_PRESETS.base.g, m: A.m };
      return computeDcf(
        inputs,
        { ...A, ...overrides, sc },
        { exitMultiple: exitMult, lastIndex: n, historicalYears: histYears },
      ).px;
    });
    return [vals[0], vals[1], vals[2]];
  };

  const ebitdaLatest = getValue(inputs, 'ebitda', n);
  const patLatest = getValue(inputs, 'pat', n);
  const netDebt = getValue(inputs, 'debt', n) - getValue(inputs, 'cash', n);
  const shares = Math.max(1e-6, A.sh);
  const epsLatest = patLatest / shares;
  const fallbackSnap = buildFallbackSnapshot(company, '1Y');
  const range52Low = Number.isFinite(fallbackSnap.low52w) && fallbackSnap.low52w > 0 ? fallbackSnap.low52w : A.px * 0.78;
  const range52High = Number.isFinite(fallbackSnap.high52w) && fallbackSnap.high52w > range52Low ? fallbackSnap.high52w : A.px * 1.24;
  const range52Prices: [number, number, number] = [range52Low, A.px, range52High];
  const evEbitdaPrices: [number, number, number] = [
    (10 * ebitdaLatest - netDebt) / shares,
    (13 * ebitdaLatest - netDebt) / shares,
    (16 * ebitdaLatest - netDebt) / shares,
  ];
  const pePrices: [number, number, number] =
    epsLatest > 0
      ? [epsLatest * 14, epsLatest * 18, epsLatest * 22]
      : [A.px * 0.8, A.px, A.px * 1.2];

  const waccOffsets = [-1.0, -0.5, 0, 0.5, 1.0];
  const growthOffsets = [-1.0, -0.5, 0, 0.5, 1.0];
  const waccGrid = useMemo(
    () => waccOffsets.map((d) => Number(Math.max(2, A.w + d).toFixed(1))),
    [A.w],
  );
  const growthGrid = useMemo(
    () => growthOffsets.map((d) => Number((A.tg + d).toFixed(1))),
    [A.tg],
  );
  const heatmapMatrix = useMemo(
    () =>
      waccGrid.map((w) =>
        growthGrid.map((g) => {
          const dcf = computeDcf(inputs, A, {
            wacc: w,
            terminalGrowth: g,
            lastIndex: n,
            historicalYears: histYears,
          });
          const upsidePct = A.px > 0 && Number.isFinite(dcf.px) ? ((dcf.px - A.px) / A.px) * 100 : 0;
          return { w, g, px: dcf.px, ev: dcf.ev, eq: dcf.eq, upsidePct };
        }),
      ),
    [waccGrid, growthGrid, inputs, A, n, histYears],
  );

  const numericInputs: Array<{
    id: string;
    key: keyof Pick<Assumptions, 'w' | 'tg' | 'xm' | 'px' | 'sh'>;
    label: string;
    step: number;
    width: string;
  }> = [
    { id: 'val-wacc', key: 'w', label: 'WACC %', step: 0.5, width: 'w-[72px]' },
    { id: 'val-tg', key: 'tg', label: 'Terminal growth %', step: 0.5, width: 'w-[72px]' },
    { id: 'val-xm', key: 'xm', label: 'Exit EV/EBITDA', step: 0.5, width: 'w-[72px]' },
    { id: 'val-px', key: 'px', label: `Current price ${sym}`, step: 5, width: 'w-[84px]' },
    { id: 'val-sh', key: 'sh', label: `Shares (${company.unitLabel})`, step: 1, width: 'w-[80px]' },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2>Valuation</h2>
        {onOpenOutlook && (
          <button type="button" className="btn text-xs py-1 px-2.5" onClick={onOpenOutlook}>
            AI Forecast & Outlook →
          </button>
        )}
      </div>
      {previewCell && (
        <div
          role="status"
          aria-live="polite"
          className="mb-3 rounded-lg border border-[var(--mode-accent)]/40 bg-[var(--mode-accent-soft)] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2"
        >
          <div className="text-[12px] text-[var(--text-primary)] flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums">
            <span className="font-sans font-semibold text-[var(--mode-accent)]">
              Preview Scenario (WACC {previewCell.wacc.toFixed(1)}% · g {previewCell.tg.toFixed(1)}%)
            </span>
            <span>EV {sym}{formatNumber(dPerp.ev, company.currency)} {unitShort}</span>
            <span>Equity {sym}{formatNumber(dPerp.eq, company.currency)} {unitShort}</span>
            <span>Implied {sym}{formatNumber(dPerp.px, company.currency)}</span>
            <span className={dPerp.px >= A.px ? 'text-emerald-600 dark:text-emerald-300 font-semibold' : 'text-rose-600 dark:text-rose-300 font-semibold'}>
              {((dPerp.px / Math.max(0.01, A.px) - 1) * 100 >= 0 ? '+' : '')}
              {((dPerp.px / Math.max(0.01, A.px) - 1) * 100).toFixed(1)}% vs Spot
            </span>
          </div>
          <button
            type="button"
            aria-label="Reset to Base"
            onClick={() => setPreviewCell(null)}
            className="btn-tactile-press btn-icon-spin inline-flex items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] cursor-pointer"
          >
            <span className="spin-glyph" aria-hidden="true"><RotateCcw className="w-3 h-3" /></span>
            <span>Reset to Base</span>
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 my-2.5">
        {numericInputs.map((item) => (
          <label key={item.id} htmlFor={item.id} className="inline-flex items-center gap-1.5 text-xs">
            <span style={{ color: 'var(--text-primary)' }}>{item.label}</span>
            <input
              id={item.id}
              type="number"
              step={item.step}
              value={A[item.key]}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (Number.isFinite(v)) {
                  setPreviewCell(null);
                  onUpdateAssumptions({ [item.key]: v });
                }
              }}
              className={`fs-input num ${item.width}`}
            />
          </label>
        ))}
        <button
          type="button"
          className={`btn btn-tactile-press text-xs py-1 px-2.5 inline-flex items-center gap-1.5 ${waccOpen ? 'act' : ''}`}
          aria-expanded={waccOpen}
          onClick={() => setWaccOpen((v) => !v)}
        >
          <SlidersHorizontal className="w-3 h-3" />
          Live WACC Builder ({waccCalc.waccPct.toFixed(1)}%)
        </button>
        <span className="mut text-xs">Click any heatmap cell to preview EV &amp; upside.</span>
      </div>

      {waccOpen && (
        <div className="panel px-3.5 py-3 mb-3 border border-[var(--mode-accent)]/25">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              CAPM Live WACC Builder · Ke {waccCalc.costOfEquityPct.toFixed(1)}% · After-tax Kd{' '}
              {waccCalc.afterTaxCostOfDebtPct.toFixed(1)}% · Weights{' '}
              <span className="font-mono">{waccCalc.equityWeightPct.toFixed(0)}% E / {waccCalc.debtWeightPct.toFixed(0)}% D</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-label="Sync live Beta and Rf"
                className="btn btn-icon-spin text-xs py-1 px-2.5 inline-flex items-center gap-1"
                onClick={refreshLiveBetaAndRf}
                disabled={waccBusy}
              >
                <span className="spin-glyph" aria-hidden="true"><RotateCcw className="w-3 h-3" /></span>
                <span>{waccBusy ? 'Syncing…' : 'Sync live Beta & Rf'}</span>
              </button>
              <button
                type="button"
                className="btn pri btn-shimmer text-xs py-1 px-2.5"
                onClick={() => {
                  setPreviewCell(null);
                  onUpdateAssumptions({ w: Number(waccCalc.waccPct.toFixed(1)) });
                }}
              >
                Apply {waccCalc.waccPct.toFixed(1)}% to DCF
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {(
              [
                ['riskFreeRatePct', 'Risk-free Rf %', 0.1],
                ['beta', 'Beta (1Y)', 0.05],
                ['equityRiskPremiumPct', 'ERP %', 0.25],
                ['preTaxCostOfDebtPct', 'Pre-tax Kd %', 0.25],
                ['taxRatePct', 'Tax %', 1],
              ] as Array<[keyof WaccInputs, string, number]>
            ).map(([k, lbl, st]) => (
              <label key={k} className="inline-flex items-center gap-1.5 text-xs">
                <span style={{ color: 'var(--text-secondary)' }}>{lbl}</span>
                <input
                  type="number"
                  step={st}
                  value={waccInputs[k]}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v)) {
                      const next = { ...waccInputs, [k]: v };
                      setWaccInputs(next);
                      const updated = computeCapmWacc(next);
                      if (Number.isFinite(updated.waccPct)) {
                        onUpdateAssumptions({ w: Number(updated.waccPct.toFixed(1)) });
                      }
                    }
                  }}
                  className="fs-input num w-[68px]"
                />
              </label>
            ))}
            <label className="inline-flex items-center gap-1.5 text-xs">
              <span style={{ color: 'var(--text-secondary)' }}>Debt Weight %</span>
              <input
                type="range"
                min={0}
                max={80}
                step={1}
                value={Math.round(waccCalc.debtWeightPct)}
                onChange={(e) => {
                  const dPct = Number(e.target.value);
                  const total = Math.max(1, waccInputs.marketCap + waccInputs.totalDebt);
                  const next = {
                    ...waccInputs,
                    totalDebt: Number(((total * dPct) / 100).toFixed(1)),
                    marketCap: Number(((total * (100 - dPct)) / 100).toFixed(1)),
                  };
                  setWaccInputs(next);
                  const updated = computeCapmWacc(next);
                  if (Number.isFinite(updated.waccPct)) {
                    onUpdateAssumptions({ w: Number(updated.waccPct.toFixed(1)) });
                  }
                }}
                className="w-24 accent-[var(--mode-accent)]"
              />
              <span className="font-mono text-[11px] w-9 text-right" style={{ color: 'var(--text-primary)' }}>
                {Math.round(waccCalc.debtWeightPct)}%
              </span>
            </label>
            <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
              Live WACC: <strong>{waccCalc.waccPct.toFixed(2)}%</strong>
            </span>
          </div>

          {waccNotice && (
            <p className="text-[11px] mt-1.5 mb-0" style={{ color: 'var(--sem-pos)' }}>
              {waccNotice}
            </p>
          )}
        </div>
      )}

      {/* Reverse-DCF: Implied Market Expectations */}
      <div className="panel p-3.5 sm:p-4 mb-3 border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-[var(--mode-accent)]" />
            <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
              Reverse-DCF · Implied Market Expectations
            </h3>
          </div>
          {reverseDcf.impliedGrowthPct !== null && (
            <span className="font-mono tabular-nums text-[11px] px-2 py-0.5 rounded-full border border-[var(--mode-accent)]/30 bg-[var(--mode-accent-soft)] text-[var(--mode-accent)] font-semibold">
              Implied 5Y CAGR: {reverseDcf.impliedGrowthPct.toFixed(1)}%
            </span>
          )}
        </div>
        <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed mb-3">
          {reverseDcf.narrative}
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {[
            {
              label: 'Market-Implied Growth',
              val: reverseDcf.impliedGrowthPct ?? 0,
              color: 'bg-[var(--mode-accent)]',
              text: reverseDcf.impliedGrowthPct !== null ? `${reverseDcf.impliedGrowthPct.toFixed(1)}%` : '–',
            },
            {
              label: `Historical ${histYears.length}Y CAGR`,
              val: reverseDcf.historicalCagrPct,
              color: 'bg-sky-500',
              text: `${reverseDcf.historicalCagrPct.toFixed(1)}%`,
            },
            {
              label: 'Your Model Forecast',
              val: reverseDcf.modelForecastGrowthPct,
              color: 'bg-amber-500',
              text: `${reverseDcf.modelForecastGrowthPct.toFixed(1)}%`,
            },
          ].map((bar) => {
            const maxBar = Math.max(
              25,
              Math.abs(reverseDcf.impliedGrowthPct ?? 0),
              Math.abs(reverseDcf.historicalCagrPct),
              Math.abs(reverseDcf.modelForecastGrowthPct),
            );
            const widthPct = Math.max(4, Math.min(100, (Math.max(0, bar.val) / maxBar) * 100));
            return (
              <div key={bar.label} className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2">
                <div className="flex items-center justify-between text-[11px] mb-1.5">
                  <span className="text-[var(--text-secondary)] font-medium">{bar.label}</span>
                  <span className="font-mono tabular-nums font-semibold text-[var(--text-primary)]">{bar.text}</span>
                </div>
                <div className="h-2 rounded-full bg-[var(--bg-hover)] overflow-hidden">
                  <div className={`h-full rounded-full transition-all duration-300 ${bar.color}`} style={{ width: `${widthPct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-12 gap-2.5">
        <div className="panel col-span-12 lg:col-span-6">
          <div className="ph">Perpetuity growth method</div>
          <div className="overflow-x-auto">
            <table className="fs-table num">
              <tbody>{renderBridgeRows(dPerp, false)}</tbody>
            </table>
          </div>
        </div>

        <div className="panel col-span-12 lg:col-span-6">
          <div className="ph">Exit multiple method</div>
          <div className="overflow-x-auto">
            <table className="fs-table num">
              <tbody>{renderBridgeRows(dExit, true)}</tbody>
            </table>
          </div>
        </div>

        <div className="panel col-span-12 lg:col-span-6">
          <div className="ph">
            Football field
            <span>{sym} per share · dashed line = current price</span>
          </div>
          <div className="pb">
            <FootballFieldChart
              currentPrice={A.px}
              currency={company.currency}
              ranges={[
                { label: '52-Week Trading Range', values: range52Prices, color: CHART_PALETTE[3] },
                { label: 'DCF · Perpetuity Growth', values: scenarioPrices(), color: CHART_PALETTE[0] },
                { label: 'DCF · Exit Multiple', values: scenarioPrices(A.xm), color: CHART_PALETTE[1] },
                { label: 'Peer Comps · EV/EBITDA', values: evEbitdaPrices, color: CHART_PALETTE[2] },
                { label: 'Peer Comps · P/E', values: pePrices, color: 'var(--sem-warn)' },
              ]}
            />
          </div>
        </div>

        <div className="panel col-span-12 lg:col-span-6">
          <div className="ph flex items-center justify-between gap-2">
            <span>2D Sensitivity Heatmap (WACC × Terminal g)</span>
            <span className="font-mono text-[10.5px]">Click cell to preview · Implied {sym} &amp; vs Spot</span>
          </div>
          <div className="overflow-x-auto p-2.5">
            <table className="w-full border-separate border-spacing-1 text-center font-mono tabular-nums text-[11px]">
              <thead>
                <tr>
                  <th className="py-1.5 px-2 text-left text-[10.5px] text-[var(--text-muted)] font-semibold">
                    WACC \ g
                  </th>
                  {growthGrid.map((g, cIdx) => (
                    <th key={g} className={`py-1.5 px-1.5 text-[10.5px] font-semibold ${cIdx === 2 ? 'text-[var(--mode-accent)]' : 'text-[var(--text-secondary)]'}`}>
                      {g.toFixed(1)}%
                      {cIdx === 2 && <span className="block text-[9px] font-sans font-normal opacity-80">Base</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {heatmapMatrix.map((row, rIdx) => (
                  <tr key={waccGrid[rIdx]}>
                    <td className={`py-1.5 px-2 text-left text-[10.5px] font-semibold whitespace-nowrap ${rIdx === 2 ? 'text-[var(--mode-accent)]' : 'text-[var(--text-secondary)]'}`}>
                      {waccGrid[rIdx].toFixed(1)}%
                      {rIdx === 2 && <span className="ml-1 text-[9px] font-sans font-normal opacity-80">Base</span>}
                    </td>
                    {row.map((cell, cIdx) => {
                      const isCenter = rIdx === 2 && cIdx === 2;
                      const isSelected = previewCell?.wacc === cell.w && previewCell?.tg === cell.g;
                      const tint =
                        cell.upsidePct > 10
                          ? 'bg-emerald-500/18 text-emerald-700 dark:text-emerald-200 border-emerald-500/35'
                          : cell.upsidePct < -10
                            ? 'bg-rose-500/18 text-rose-700 dark:text-rose-200 border-rose-500/35'
                            : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-subtle)]';
                      return (
                        <td key={`${cell.w}-${cell.g}`} className="p-0">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewCell(isCenter ? null : { wacc: cell.w, tg: cell.g })
                            }
                            aria-label={`WACC ${cell.w.toFixed(1)}%, Terminal Growth ${cell.g.toFixed(1)}%, Implied ${sym}${formatNumber(cell.px, company.currency)}, ${cell.upsidePct.toFixed(1)}% vs spot`}
                            className={`w-full rounded-md border px-1.5 py-2 transition-all duration-150 cursor-pointer hover:scale-[1.03] hover:z-10 ${tint} ${
                              isSelected
                                ? 'ring-2 ring-[var(--mode-accent)] shadow-sm'
                                : isCenter
                                  ? 'ring-1 ring-[var(--text-primary)]/60 font-semibold'
                                  : ''
                            }`}
                          >
                            <div className="font-semibold leading-tight text-[11.5px]">
                              {formatNumber(cell.px, company.currency)}
                            </div>
                            <div className="text-[9.5px] opacity-85 mt-0.5 leading-none">
                              {cell.upsidePct >= 0 ? '+' : ''}
                              {cell.upsidePct.toFixed(1)}%
                            </div>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex flex-wrap items-center justify-between gap-2 mt-2 px-1 text-[10.5px] text-[var(--text-muted)]">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-500/40 inline-block" /> &gt; +10% Upside</span>
                <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-slate-500/30 inline-block" /> Within ±10%</span>
                <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-rose-500/40 inline-block" /> &lt; −10% Downside</span>
              </div>
              {previewCell && (
                <button
                  type="button"
                  onClick={() => setPreviewCell(null)}
                  className="text-[var(--mode-accent)] font-medium hover:underline cursor-pointer"
                >
                  Reset to Base
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
