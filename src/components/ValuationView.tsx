import { useEffect, useState } from 'react';
import {
  SCENARIO_PRESETS,
  computeCapmWacc,
  computeDcf,
  deriveDefaultWaccInputs,
  formatMultiple,
  formatNumber,
  formatPercent,
  getCurrencySymbol,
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

  const [waccOpen, setWaccOpen] = useState(false);
  const [waccInputs, setWaccInputs] = useState<WaccInputs>(() => deriveDefaultWaccInputs(company));
  const [waccBusy, setWaccBusy] = useState(false);
  const [waccNotice, setWaccNotice] = useState<string | null>(null);

  useEffect(() => {
    setWaccInputs(deriveDefaultWaccInputs(company));
    setWaccNotice(null);
  }, [company.id, company.assumptions.px, company.assumptions.sh, company.assumptions.tx]);

  const waccCalc = computeCapmWacc(waccInputs);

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

  const dPerp = computeDcf(inputs, A, { lastIndex: n, historicalYears: histYears });
  const dExit = computeDcf(inputs, A, { exitMultiple: A.xm, lastIndex: n, historicalYears: histYears });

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
  const netDebt = getValue(inputs, 'debt', n) - getValue(inputs, 'cash', n);
  const tradingPrices: [number, number, number] = [
    (10 * ebitdaLatest - netDebt) / A.sh,
    (13 * ebitdaLatest - netDebt) / A.sh,
    (16 * ebitdaLatest - netDebt) / A.sh,
  ];

  const waccGrid = [A.w - 2, A.w - 1, A.w, A.w + 1, A.w + 2];
  const growthGrid = [A.tg - 1, A.tg - 0.5, A.tg, A.tg + 0.5, A.tg + 1];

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
      <div className="flex flex-wrap items-center gap-3 my-2.5">
        {numericInputs.map((item) => (
          <label key={item.id} htmlFor={item.id} className="inline-flex items-center gap-1.5 text-xs">
            <span className="text-[#ecece9]">{item.label}</span>
            <input
              id={item.id}
              type="number"
              step={item.step}
              value={A[item.key]}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (Number.isFinite(v)) {
                  onUpdateAssumptions({ [item.key]: v });
                }
              }}
              className={`fs-input num ${item.width}`}
            />
          </label>
        ))}
        <button
          type="button"
          className={`btn text-xs py-1 px-2.5 ${waccOpen ? 'act' : ''}`}
          aria-expanded={waccOpen}
          onClick={() => setWaccOpen((v) => !v)}
        >
          Auto-WACC ({waccCalc.waccPct.toFixed(1)}%)
        </button>
        <span className="mut text-xs">Edit any input. Everything recalculates.</span>
      </div>

      {waccOpen && (
        <div className="panel px-3 py-2.5 mb-3">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="text-xs font-semibold text-white">
              CAPM Auto-WACC Builder · Ke {waccCalc.costOfEquityPct.toFixed(1)}% · After-tax Kd{' '}
              {waccCalc.afterTaxCostOfDebtPct.toFixed(1)}% · Weights {waccCalc.equityWeightPct.toFixed(0)}% E /{' '}
              {waccCalc.debtWeightPct.toFixed(0)}% D
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn text-xs py-1 px-2.5"
                onClick={refreshLiveBetaAndRf}
                disabled={waccBusy}
              >
                {waccBusy ? 'Syncing…' : 'Sync live Beta & Rf'}
              </button>
              <button
                type="button"
                className="btn pri text-xs py-1 px-2.5"
                onClick={() => onUpdateAssumptions({ w: Number(waccCalc.waccPct.toFixed(1)) })}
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
                <span className="text-[#8a8a95]">{lbl}</span>
                <input
                  type="number"
                  step={st}
                  value={waccInputs[k]}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v)) {
                      setWaccInputs((prev) => ({ ...prev, [k]: v }));
                    }
                  }}
                  className="fs-input num w-[68px]"
                />
              </label>
            ))}
            <span className="text-xs text-[#ecece9] num">
              Computed WACC: <strong>{waccCalc.waccPct.toFixed(2)}%</strong>
            </span>
          </div>

          {waccNotice && <p className="text-[11px] text-[#4fd18b] mt-1.5 mb-0">{waccNotice}</p>}
        </div>
      )}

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
                { label: 'DCF · perpetuity', values: scenarioPrices(), color: CHART_PALETTE[0] },
                { label: `DCF · exit ${A.xm}x`, values: scenarioPrices(A.xm), color: CHART_PALETTE[1] },
                { label: 'EV/EBITDA 10–16x', values: tradingPrices, color: CHART_PALETTE[2] },
              ]}
            />
          </div>
        </div>

        <div className="panel col-span-12 lg:col-span-6">
          <div className="ph">
            Sensitivity
            <span>value per share ({sym}), WACC down vs growth across</span>
          </div>
          <div className="overflow-x-auto">
            <table className="fs-table num">
              <thead>
                <tr>
                  <th>WACC \ g</th>
                  {growthGrid.map((g) => (
                    <th key={g}>{g.toFixed(1)}%</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {waccGrid.map((w, rIdx) => (
                  <tr key={w}>
                    <td>{w.toFixed(1)}%</td>
                    {growthGrid.map((g, cIdx) => (
                      <td key={g} className={rIdx === 2 && cIdx === 2 ? 'inp' : ''}>
                        {formatNumber(
                          computeDcf(inputs, A, {
                            wacc: w,
                            terminalGrowth: g,
                            lastIndex: n,
                            historicalYears: histYears,
                          }).px,
                          company.currency,
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
