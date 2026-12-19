import {
  SCENARIO_LABELS,
  buildForecast,
  computeDcf,
  formatNumber,
  formatPercent,
  getCurrencySymbol,
  getForecastYears,
  getSeries,
  getShortUnitLabel,
  getValue,
} from '../finance/engine.ts';
import {
  HISTORICAL_YEARS,
  type CompanyProfile,
  type ScenarioKey,
} from '../finance/types.ts';
import { CHART_PALETTE, ComboChart, StackedPercentChart } from './Charts.tsx';

interface PowerBiViewProps {
  company: CompanyProfile;
  onSelectScenario: (sc: ScenarioKey) => void;
  onDownloadDataset: () => void;
  onDownloadDax: () => void;
}

export function PowerBiView({
  company,
  onSelectScenario,
  onDownloadDataset,
  onDownloadDax,
}: PowerBiViewProps) {
  const inputs = company.inputs;
  const histYears = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const fcYears = getForecastYears(histYears);
  const n = histYears.length - 1;
  const latestYr = histYears[n] ?? 'FY24';
  const sym = getCurrencySymbol(company.currency);
  const unitShort = getShortUnitLabel(company.unitLabel);

  const rev = getSeries(inputs, 'rev', histYears.length);
  const ebitdamPct = getSeries(inputs, 'ebitdam', histYears.length).map((v) => v * 100);
  const pat = getValue(inputs, 'pat', n);
  const dcf = computeDcf(inputs, company.assumptions, { lastIndex: n, historicalYears: histYears });
  const forecast = buildForecast(inputs, company.assumptions, n, histYears);

  const kpis = [
    { label: 'Revenue', value: `${sym}${formatNumber(rev[n], company.currency)} ${unitShort}` },
    { label: 'EBITDA margin', value: formatPercent(ebitdamPct[n]) },
    { label: 'Net profit', value: `${sym}${formatNumber(pat, company.currency)} ${unitShort}` },
    { label: `Value / share ${sym}`, value: `${sym}${formatNumber(dcf.px, company.currency)}` },
  ];

  return (
    <div>
      <h2>Power BI</h2>
      <p className="mut mt-1">
        Interactive preview of the report layout supported by your star-schema dataset (Dim_Year, Fact_Financials, Fact_Forecast). Load the workbook in Power BI Desktop and paste the provided DAX measures.
      </p>

      <div className="flex flex-wrap gap-2 my-3">
        <button type="button" className="btn pri" onClick={onDownloadDataset}>
          Download dataset (.xlsx)
        </button>
        <button type="button" className="btn" onClick={onDownloadDax}>
          Setup and DAX (.md)
        </button>
        <a
          className="btn"
          href="https://app.powerbi.com"
          target="_blank"
          rel="noopener noreferrer"
        >
          Open Power BI
        </a>
      </div>

      <div className="panel pb bg-[#0b0b0d]">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {kpis.map((k) => (
            <div key={k.label} className="panel px-3 py-2.5">
              <div className="text-xs mut">{k.label}</div>
              <div className="text-[20px] font-semibold num text-[#ecece9] mt-0.5">{k.value}</div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 my-3">
          <span className="mut text-xs">Scenario slicer</span>
          {(['bear', 'base', 'bull'] as ScenarioKey[]).map((sc) => (
            <button
              key={sc}
              type="button"
              className={`btn ${company.assumptions.sc === sc ? 'act' : ''}`}
              onClick={() => onSelectScenario(sc)}
            >
              {SCENARIO_LABELS[sc]}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-12 gap-2.5">
          <div className="panel col-span-12 lg:col-span-8">
            <div className="ph">Revenue: actual and forecast</div>
            <div className="pb">
              <ComboChart
                labels={[...histYears, ...fcYears]}
                bars={[
                  {
                    name: 'Revenue',
                    color: CHART_PALETTE[0],
                    values: [...rev, ...forecast.map((x) => x.rev)],
                  },
                ]}
                line={{
                  name: 'EBITDA margin',
                  color: CHART_PALETTE[3],
                  values: [...ebitdamPct, ...forecast.map((x) => x.mg)],
                }}
                forecastStartIndex={histYears.length}
                ariaLabel="Power BI preview actual and forecast revenue"
              />
            </div>
          </div>

          <div className="panel col-span-12 lg:col-span-4">
            <div className="ph">Cost mix {latestYr}</div>
            <div className="pb">
              <StackedPercentChart
                labels={[latestYr]}
                series={[
                  { name: 'COGS / Materials', color: CHART_PALETTE[0], values: [(inputs.mat[n] / inputs.rev[n]) * 100] },
                  { name: 'Employee', color: CHART_PALETTE[1], values: [(inputs.emp[n] / inputs.rev[n]) * 100] },
                  { name: 'Other opex', color: CHART_PALETTE[2], values: [(inputs.oox[n] / inputs.rev[n]) * 100] },
                  { name: 'D&A', color: CHART_PALETTE[3], values: [(inputs.da[n] / inputs.rev[n]) * 100] },
                ]}
                ariaLabel={`Power BI preview ${latestYr} cost mix`}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
