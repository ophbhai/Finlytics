import {
  SCENARIO_LABELS,
  SCENARIO_PRESETS,
  buildForecast,
  computeDcf,
  formatNumber,
  formatPercent,
  getCurrencySymbol,
  getForecastYears,
  getValue,
} from '../finance/engine.ts';
import {
  HISTORICAL_YEARS,
  type Assumptions,
  type CompanyProfile,
  type ScenarioKey,
} from '../finance/types.ts';
import { CHART_PALETTE, MultiLineChart } from './Charts.tsx';

interface ForecastViewProps {
  company: CompanyProfile;
  onUpdateAssumptions: (patch: Partial<Assumptions>) => void;
  onOpenOutlook?: () => void;
}

const SLIDERS: Array<{
  key: keyof Pick<Assumptions, 'g' | 'm' | 'da' | 'cx' | 'nwc' | 'tx' | 'w' | 'tg'>;
  label: string;
  min: number;
  max: number;
  step: number;
}> = [
  { key: 'g', label: 'Revenue growth', min: 0, max: 35, step: 0.5 },
  { key: 'm', label: 'EBITDA margin, year 5', min: 5, max: 65, step: 0.5 },
  { key: 'da', label: 'D&A % of revenue', min: 0.5, max: 20, step: 0.5 },
  { key: 'cx', label: 'Capex % of revenue', min: 0.5, max: 20, step: 0.5 },
  { key: 'nwc', label: 'Working capital % of Δ revenue', min: 0, max: 30, step: 1 },
  { key: 'tx', label: 'Tax rate', min: 10, max: 35, step: 1 },
  { key: 'w', label: 'WACC', min: 6, max: 16, step: 0.5 },
  { key: 'tg', label: 'Terminal growth', min: 1.5, max: 7, step: 0.5 },
];

export function ForecastView({ company, onUpdateAssumptions, onOpenOutlook }: ForecastViewProps) {
  const inputs = company.inputs;
  const A = company.assumptions;
  const histYears = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const fcYears = getForecastYears(histYears);
  const n = histYears.length - 1;
  const latestYr = histYears[n] ?? 'FY24';
  const lastFcYr = fcYears[fcYears.length - 1] ?? 'FY29';
  const sym = getCurrencySymbol(company.currency);

  const forecast = buildForecast(inputs, A, n, histYears);
  const scenarioKeys: ScenarioKey[] = ['bear', 'base', 'bull'];

  const scenarioRuns = scenarioKeys.map((sc) => ({
    sc,
    forecast: buildForecast(inputs, { ...A, ...SCENARIO_PRESETS[sc], sc }, n, histYears),
    dcf: computeDcf(inputs, { ...A, ...SCENARIO_PRESETS[sc], sc }, { lastIndex: n, historicalYears: histYears }),
  }));

  const revLatest = getValue(inputs, 'rev', n);
  const ebitdaLatest = getValue(inputs, 'ebitda', n);
  const prevRevGrowth = (revLatest / getValue(inputs, 'rev', n - 1) - 1) * 100;
  const ebitdaMarginLatest = getValue(inputs, 'ebitdam', n) * 100;

  const cashFlowRows: Array<{
    label: string;
    actual: number;
    getVal: (f: (typeof forecast)[number]) => number;
    isInputPct?: boolean;
    bold?: boolean;
  }> = [
    { label: 'Revenue', actual: revLatest, getVal: (x) => x.rev },
    { label: 'Growth %', actual: prevRevGrowth, getVal: () => A.g, isInputPct: true },
    { label: 'EBITDA', actual: ebitdaLatest, getVal: (x) => x.ebitda },
    { label: 'EBITDA margin %', actual: ebitdaMarginLatest, getVal: (x) => x.mg, isInputPct: true },
    { label: 'D&A', actual: getValue(inputs, 'da', n), getVal: (x) => x.da },
    { label: 'EBIT', actual: getValue(inputs, 'ebit', n), getVal: (x) => x.ebit },
    { label: 'Tax on EBIT', actual: getValue(inputs, 'tax', n), getVal: (x) => x.tax },
    { label: 'Capex', actual: getValue(inputs, 'capex', n), getVal: (x) => x.capex },
    { label: 'Δ working capital', actual: NaN, getVal: (x) => x.dn },
    { label: 'Unlevered FCF', actual: NaN, getVal: (x) => x.fcff, bold: true },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2>Forecast and scenarios</h2>
        {onOpenOutlook && (
          <button type="button" className="btn text-xs py-1 px-2.5" onClick={onOpenOutlook}>
            AI Forecast & Outlook →
          </button>
        )}
      </div>
      <div className="grid grid-cols-12 gap-2.5 mt-2.5">
        <div className="panel col-span-12 lg:col-span-4">
          <div className="ph">
            Assumptions
            <span>{A.sc === 'custom' ? 'Custom' : SCENARIO_LABELS[A.sc]}</span>
          </div>
          <div className="pb space-y-2">
            {SLIDERS.map((s) => (
              <div key={s.key} className="grid grid-cols-[155px_1fr_48px] gap-2 items-center">
                <label htmlFor={`slider-${s.key}`} className="text-xs text-[#ecece9]">
                  {s.label}
                </label>
                <input
                  id={`slider-${s.key}`}
                  type="range"
                  min={s.min}
                  max={s.max}
                  step={s.step}
                  value={A[s.key]}
                  onChange={(e) =>
                    onUpdateAssumptions({
                      [s.key]: Number(e.target.value),
                      sc: 'custom',
                    })
                  }
                  className="w-full accent-white"
                />
                <span className="num text-right text-xs text-[#ecece9]">{A[s.key]}%</span>
              </div>
            ))}
          </div>
        </div>

        <div className="panel col-span-12 lg:col-span-8">
          <div className="ph">
            Revenue by scenario
            <span>{sym} {company.unitLabel}</span>
          </div>
          <div className="pb">
            <MultiLineChart
              labels={[`${latestYr}A`, ...fcYears]}
              zeroBase
              series={[
                ...scenarioRuns.map((run, idx) => ({
                  name: SCENARIO_LABELS[run.sc],
                  color: [CHART_PALETTE[4], CHART_PALETTE[0], CHART_PALETTE[1]][idx],
                  values: [revLatest, ...run.forecast.map((x) => x.rev)],
                  dashed: run.sc !== A.sc,
                })),
                {
                  name: 'EBITDA (current)',
                  color: CHART_PALETTE[3],
                  values: [ebitdaLatest, ...forecast.map((x) => x.ebitda)],
                },
              ]}
              ariaLabel="Five-year revenue projection across conservative, base, and optimistic scenarios"
            />
          </div>
        </div>

        <div className="panel col-span-12">
          <div className="ph">
            Projected cash flows
            <span>{sym} {company.unitLabel} · highlighted cells indicate assumption drivers</span>
          </div>
          <div className="overflow-x-auto">
            <table className="fs-table num">
              <thead>
                <tr>
                  <th>Line item</th>
                  <th>{latestYr}A</th>
                  {fcYears.map((y) => (
                    <th key={y}>{y}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {cashFlowRows.map((row) => (
                  <tr key={row.label} className={row.bold ? 'b' : ''}>
                    <td>{row.label}</td>
                    <td>
                      {row.isInputPct
                        ? formatPercent(row.actual)
                        : formatNumber(row.actual, company.currency)}
                    </td>
                    {forecast.map((yr) => (
                      <td key={yr.y} className={row.isInputPct ? 'inp' : ''}>
                        {row.isInputPct
                          ? formatPercent(row.getVal(yr))
                          : formatNumber(row.getVal(yr), company.currency)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel col-span-12">
          <div className="ph">Scenario summary</div>
          <div className="overflow-x-auto">
            <table className="fs-table num">
              <thead>
                <tr>
                  <th>Scenario</th>
                  <th>{lastFcYr} revenue</th>
                  <th>{lastFcYr} EBITDA</th>
                  <th>Revenue CAGR</th>
                  <th>Value / share ({sym})</th>
                </tr>
              </thead>
              <tbody>
                {scenarioRuns.map((run) => {
                  const last = run.forecast[4];
                  const cagr = (Math.pow(last.rev / revLatest, 0.2) - 1) * 100;
                  return (
                    <tr key={run.sc} className={A.sc === run.sc ? 'b' : ''}>
                      <td>{SCENARIO_LABELS[run.sc]}</td>
                      <td>{formatNumber(last.rev, company.currency)}</td>
                      <td>{formatNumber(last.ebitda, company.currency)}</td>
                      <td>{formatPercent(cagr)}</td>
                      <td>{formatNumber(run.dcf.px, company.currency)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
