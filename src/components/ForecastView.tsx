import { useMemo } from 'react';
import {
  DEFAULT_ASSUMPTIONS,
  SCENARIO_LABELS,
  SCENARIO_PRESETS,
  computeForecastChartData,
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
} from '../finance/types.ts';
import { CHART_PALETTE, MultiLineChart, SignedBarChart } from './Charts.tsx';
import { ScenarioControlBar } from './ScenarioControlBar.tsx';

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
  const histYears = useMemo(
    () => (company.years.length ? company.years : [...HISTORICAL_YEARS]),
    [company.years],
  );
  const fcYears = useMemo(() => getForecastYears(histYears), [histYears]);
  const n = histYears.length - 1;
  const latestYr = histYears[n] ?? 'FY24';
  const lastFcYr = fcYears[fcYears.length - 1] ?? 'FY29';
  const sym = getCurrencySymbol(company.currency);

  const {
    forecast,
    dcf,
    pvFcffSeries,
    reinvestmentAndTaxSeries,
    scenarioRuns,
    terminalValid,
  } = useMemo(
    () => computeForecastChartData(inputs, A, n, histYears),
    [inputs, A, n, histYears],
  );

  const revLatest = getValue(inputs, 'rev', n);
  const revPrev = getValue(inputs, 'rev', Math.max(0, n - 1));
  const ebitdaLatest = getValue(inputs, 'ebitda', n);
  const prevRevGrowth = revPrev > 0 && Number.isFinite(revLatest) ? (revLatest / revPrev - 1) * 100 : NaN;
  const ebitdaMarginLatest = getValue(inputs, 'ebitdam', n) * 100;
  const lastForecast = forecast[forecast.length - 1];
  const activeCagr =
    lastForecast && revLatest > 0 ? (Math.pow(lastForecast.rev / revLatest, 0.2) - 1) * 100 : NaN;

  const cashFlowRows: Array<{
    label: string;
    actual: number;
    getVal: (f: (typeof forecast)[number], idx: number) => number;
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
    { label: 'PV of Unlevered FCF', actual: NaN, getVal: (_x, idx) => pvFcffSeries[idx] ?? NaN },
  ];

  const handleResetAssumptions = () => {
    onUpdateAssumptions({
      sc: 'base',
      g: DEFAULT_ASSUMPTIONS.g,
      m: DEFAULT_ASSUMPTIONS.m,
      da: DEFAULT_ASSUMPTIONS.da,
      cx: DEFAULT_ASSUMPTIONS.cx,
      nwc: DEFAULT_ASSUMPTIONS.nwc,
      tx: DEFAULT_ASSUMPTIONS.tx,
      w: DEFAULT_ASSUMPTIONS.w,
      tg: DEFAULT_ASSUMPTIONS.tg,
    });
  };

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
      <div className="mt-2.5">
        <ScenarioControlBar company={company} onUpdateAssumptions={onUpdateAssumptions} />
      </div>
      <div className="grid grid-cols-12 gap-2.5 mt-2.5 items-start">
        <div className="col-span-12 lg:col-span-5 space-y-2.5">
          <div className="panel">
            <div className="ph">
              <span>Assumptions</span>
              <span className="inline-flex items-center gap-2">
                <span>{A.sc === 'custom' ? 'Custom' : SCENARIO_LABELS[A.sc]}</span>
                {A.sc === 'custom' && (
                  <button
                    type="button"
                    onClick={handleResetAssumptions}
                    className="btn text-[11px] py-0.5 px-1.5"
                    title="Reset drivers to Base case"
                  >
                    Reset
                  </button>
                )}
              </span>
            </div>
            <div className="pb space-y-2">
              {SLIDERS.map((s) => (
                <div key={s.key} className="grid grid-cols-[148px_1fr_44px] gap-2 items-center">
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

          <div className="panel" data-testid="forecast-live-snapshot">
            <div className="ph">
              <span>Active model output</span>
              <span>{sym} {company.unitLabel}</span>
            </div>
            <div className="pb space-y-1.5 text-xs">
              <div className="flex justify-between py-1 border-b border-[#17171b]">
                <span className="text-[#8a8a95]">{lastFcYr} revenue ({formatPercent(activeCagr)} CAGR)</span>
                <span className="num text-[#ecece9]">{formatNumber(lastForecast?.rev ?? NaN, company.currency)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#17171b]">
                <span className="text-[#8a8a95]">{lastFcYr} EBIT</span>
                <span className="num text-[#ecece9]">{formatNumber(lastForecast?.ebit ?? NaN, company.currency)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#17171b]">
                <span className="text-[#8a8a95]">{lastFcYr} unlevered FCF</span>
                <span className="num text-[#ecece9]">{formatNumber(lastForecast?.fcff ?? NaN, company.currency)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#17171b]">
                <span className="text-[#8a8a95]">PV of 5Y FCFF (WACC {A.w}%)</span>
                <span className="num text-[#ecece9]">{formatNumber(dcf.pv, company.currency)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#17171b]">
                <span className="text-[#8a8a95]">PV of terminal value (g {A.tg}%)</span>
                <span className="num text-[#ecece9]">
                  {terminalValid ? formatNumber(dcf.pvtv, company.currency) : 'WACC ≤ g'}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#17171b]">
                <span className="text-[#8a8a95]">Enterprise value</span>
                <span className="num text-[#ecece9]">
                  {terminalValid ? formatNumber(dcf.ev, company.currency) : '–'}
                </span>
              </div>
              <div className="flex justify-between pt-1 font-medium">
                <span className="text-white">Implied value / share</span>
                <span className="num text-white" data-testid="forecast-implied-px">
                  {terminalValid ? `${sym}${formatNumber(dcf.px, company.currency)}` : '–'}
                </span>
              </div>
              {!terminalValid && (
                <p className="text-[11px] text-[#a1a1aa] pt-1">
                  Increase WACC above terminal growth ({A.tg}%) to calculate terminal value.
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="col-span-12 lg:col-span-7 space-y-2.5">
          <div className="panel" data-testid="chart-revenue-scenarios">
            <div className="ph">
              <span>Revenue & EBITDA projection (active vs. scenarios)</span>
              <span>{sym} {company.unitLabel} · Growth & margin</span>
            </div>
            <div className="pb">
              <MultiLineChart
                labels={[`${latestYr}A`, ...fcYears]}
                zeroBase
                formatValue={(val) => formatNumber(val, company.currency)}
                series={[
                  {
                    name: A.sc === 'custom' ? 'Revenue (Custom)' : 'Revenue (Active)',
                    color: '#ffffff',
                    values: [revLatest, ...forecast.map((x) => x.rev)],
                  },
                  {
                    name: 'EBITDA (Active)',
                    color: CHART_PALETTE[1],
                    values: [ebitdaLatest, ...forecast.map((x) => x.ebitda)],
                  },
                  ...scenarioRuns.map((run, idx) => ({
                    name: `${SCENARIO_LABELS[run.sc]} rev`,
                    color: [CHART_PALETTE[4], CHART_PALETTE[0], CHART_PALETTE[2]][idx],
                    values: [revLatest, ...run.forecast.map((x) => x.rev)],
                    dashed: true,
                  })),
                ]}
                ariaLabel="Five-year active revenue and EBITDA projection against scenario benchmarks"
              />
            </div>
          </div>

          <div className="panel" data-testid="chart-fcff-drivers">
            <div className="ph">
              <span>Operating cash flow & reinvestment drivers</span>
              <span>{sym} {company.unitLabel} · D&A, Capex, ΔWC, Tax & WACC</span>
            </div>
            <div className="pb">
              <MultiLineChart
                labels={fcYears}
                formatValue={(val) => formatNumber(val, company.currency)}
                series={[
                  {
                    name: 'EBIT',
                    color: CHART_PALETTE[0],
                    values: forecast.map((x) => x.ebit),
                  },
                  {
                    name: 'Unlevered FCF',
                    color: '#ffffff',
                    values: forecast.map((x) => x.fcff),
                  },
                  {
                    name: `PV of FCF (${A.w}% WACC)`,
                    color: CHART_PALETTE[1],
                    values: pvFcffSeries,
                  },
                  {
                    name: 'Capex + ΔWC + Tax',
                    color: CHART_PALETTE[4],
                    values: reinvestmentAndTaxSeries,
                    dashed: true,
                  },
                ]}
                ariaLabel="Projected EBIT, Unlevered FCF, discounted PV of FCF, and reinvestment outflows"
              />
            </div>
          </div>

          <div className="panel" data-testid="chart-dcf-bridge">
            <div className="ph">
              <span>DCF valuation output</span>
              <span>{sym} {company.unitLabel} · WACC ({A.w}%) & terminal growth ({A.tg}%)</span>
            </div>
            <div className="pb">
              {!terminalValid && (
                <div className="mb-2 px-2.5 py-1.5 rounded-[5px] border border-[#2c2c34] bg-[#111114] text-xs text-[#c7c7cf]">
                  WACC ({A.w}%) must exceed terminal growth ({A.tg}%) to compute terminal value. Showing 5-year PV of FCFF only.
                </div>
              )}
              <SignedBarChart
                currency={company.currency}
                bars={[
                  {
                    label: 'PV (5Y FCFF)',
                    value: dcf.pv,
                    color: CHART_PALETTE[1],
                    subLabel: `Discounted at ${A.w}% WACC`,
                  },
                  {
                    label: 'PV (Term. Val)',
                    value: dcf.pvtv,
                    color: CHART_PALETTE[0],
                    subLabel: terminalValid ? `${A.tg}% terminal growth` : 'Requires WACC > terminal growth',
                  },
                  {
                    label: 'Enterprise Val',
                    value: dcf.ev,
                    color: '#ffffff',
                    subLabel: 'PV(FCFF) + PV(TV)',
                  },
                  {
                    label: 'Equity Val',
                    value: dcf.eq,
                    color: CHART_PALETTE[2],
                    subLabel: `EV less net debt (${sym}${formatNumber(dcf.nd, company.currency)})`,
                  },
                ]}
                ariaLabel="DCF Enterprise Value and Equity Value bridge driven by WACC and terminal growth"
              />
            </div>
          </div>
        </div>

        <div className="panel col-span-12">
          <div className="ph">
            <span>Projected cash flows</span>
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
                    {forecast.map((yr, idx) => (
                      <td key={yr.y} className={row.isInputPct ? 'inp' : ''}>
                        {row.isInputPct
                          ? formatPercent(row.getVal(yr, idx))
                          : formatNumber(row.getVal(yr, idx), company.currency)}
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
                {A.sc === 'custom' && lastForecast && (
                  <tr className="b">
                    <td>Custom (Active)</td>
                    <td>{formatNumber(lastForecast.rev, company.currency)}</td>
                    <td>{formatNumber(lastForecast.ebitda, company.currency)}</td>
                    <td>{formatPercent(activeCagr)}</td>
                    <td>{terminalValid ? formatNumber(dcf.px, company.currency) : 'WACC ≤ g'}</td>
                  </tr>
                )}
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
