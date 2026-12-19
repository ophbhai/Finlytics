import * as XLSX from 'xlsx';
import {
  MANDATORY_OUTLOOK_DISCLAIMER,
  buildInvestorOutlook,
  computeAltmanZScore,
  computeBeneishMScore,
} from './analytics.ts';
import {
  SCENARIO_LABELS,
  SCENARIO_PRESETS,
  STATEMENT_SCHEMA,
  buildForecast,
  computeDcf,
  formatMultiple,
  formatNumber,
  formatPercent,
  getCurrencySymbol,
  getForecastYears,
  getSeries,
  getShortUnitLabel,
  getValue,
} from './engine.ts';
import {
  HISTORICAL_YEARS,
  type Assumptions,
  type CompanyProfile,
  type FinancialInputs,
  type InputSeriesKey,
  type ScenarioKey,
} from './types.ts';

function excelColLetter(yearIdx: number): string {
  let num = yearIdx + 2; // 0 -> column B (2)
  let col = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    num = Math.floor((num - 1) / 26);
  }
  return col;
}

export const POWER_BI_DAX_GUIDE = `# Power BI setup guide

1. Open **Power BI Desktop** -> **Get data** -> **Excel workbook** -> select \`Finlytics_PowerBI.xlsx\`.
2. Load all three tables: \`Dim_Year\`, \`Fact_Financials\`, and \`Fact_Forecast\`.
3. In **Model view**, relate \`Dim_Year[Year]\` to \`Fact_Financials[Year]\` and \`Fact_Forecast[Year]\` (One-to-Many).
4. Mark \`Dim_Year[Date]\` as the Date table, then create these DAX measures:

\`\`\`dax
Revenue = CALCULATE(SUM(Fact_Financials[Value]), Fact_Financials[Item] = "Revenue from operations")
EBITDA = CALCULATE(SUM(Fact_Financials[Value]), Fact_Financials[Item] = "EBITDA")
EBITDA Margin = DIVIDE([EBITDA], [Revenue])
Revenue YoY = DIVIDE(
  [Revenue] - CALCULATE([Revenue], PREVIOUSYEAR(Dim_Year[Date])),
  CALCULATE([Revenue], PREVIOUSYEAR(Dim_Year[Date]))
)
Forecast Revenue = CALCULATE(SUM(Fact_Forecast[Value]), Fact_Forecast[Item] = "Revenue")
\`\`\`

5. Build report pages:
   - KPI cards for \`Revenue\`, \`EBITDA Margin\`, and \`Forecast Revenue\`
   - Combo chart combining \`Revenue\` and \`Forecast Revenue\` by \`Dim_Year[Year]\` with a \`Fact_Forecast[Scenario]\` slicer
   - Audit table showing \`Fact_Financials[Item]\`, \`Fact_Financials[Value]\`, and \`Fact_Financials[Source]\`
6. Refresh: host the workbook on OneDrive or SharePoint (or connect Power BI directly to your Finlytics PostgreSQL instance).
`;

export function buildExcelModelBytes(
  company: CompanyProfile,
  inputs: FinancialInputs,
  assumptions: Assumptions,
): Uint8Array {
  const wb = XLSX.utils.book_new();
  const histYears = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const fcYears = getForecastYears(histYears);
  const sym = getCurrencySymbol(company.currency);
  const lastIdx = histYears.length - 1;

  const rowOf: Record<string, number> = {};
  const rows: (string | number | XLSX.CellObject)[][] = [
    [`${company.name} (${company.currency} ${company.unitLabel})`, ...histYears, 'Source'],
  ];

  for (const row of STATEMENT_SCHEMA) {
    if (row.t === 'h') {
      rows.push([row.l]);
      continue;
    }
    if (!row.id) continue;
    rows.push([]);
    rowOf[row.id] = rows.length;
  }

  for (const row of STATEMENT_SCHEMA) {
    if (row.t === 'h' || !row.id) continue;
    const rowIdx = rowOf[row.id];
    if (row.e) {
      const cells: XLSX.CellObject[] = histYears.map((_, yearIdx) => {
        const colLetter = excelColLetter(yearIdx);
        return {
          t: 'n',
          v: getValue(inputs, row.id!, yearIdx),
          f: row.e!.replace(/[a-z_]+/g, (dep) => `${colLetter}${rowOf[dep]}`),
          z: row.m === 'p' ? '0.0%' : row.m === 'x' ? '0.00"x"' : '#,##0',
        };
      });
      rows[rowIdx - 1] = [row.l, ...cells, 'calculated'];
    } else {
      const series = inputs[row.id as InputSeriesKey];
      const src = company.sourcePages[row.id as InputSeriesKey] ?? row.s ?? '';
      rows[rowIdx - 1] = [row.l, ...series, src];
    }
  }

  const wsFin = XLSX.utils.aoa_to_sheet(rows);
  wsFin['!cols'] = [{ wch: 36 }, ...histYears.map(() => ({ wch: 12 })), { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, wsFin, 'Financials');

  const forecast = buildForecast(inputs, assumptions, lastIdx, histYears);
  const forecastRows: (string | number)[][] = [
    [`${company.currency} ${company.unitLabel}`, ...fcYears],
    ['Revenue', ...forecast.map((q) => Number(q.rev.toFixed(2)))],
    ['EBITDA', ...forecast.map((q) => Number(q.ebitda.toFixed(2)))],
    ['EBITDA margin %', ...forecast.map((q) => Number(q.mg.toFixed(2)))],
    ['D&A', ...forecast.map((q) => Number(q.da.toFixed(2)))],
    ['EBIT', ...forecast.map((q) => Number(q.ebit.toFixed(2)))],
    ['Tax', ...forecast.map((q) => Number(q.tax.toFixed(2)))],
    ['Capex', ...forecast.map((q) => Number(q.capex.toFixed(2)))],
    ['Δ working capital', ...forecast.map((q) => Number(q.dn.toFixed(2)))],
    ['Unlevered FCF', ...forecast.map((q) => Number(q.fcff.toFixed(2)))],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(forecastRows), 'Forecast');

  const assumptionRows = [
    ['Assumption', 'Value'],
    ['Scenario', assumptions.sc],
    ['Revenue growth %', assumptions.g],
    ['EBITDA margin yr5 %', assumptions.m],
    ['D&A % revenue', assumptions.da],
    ['Capex % revenue', assumptions.cx],
    ['NWC % Δ revenue', assumptions.nwc],
    ['Tax rate %', assumptions.tx],
    ['WACC %', assumptions.w],
    ['Terminal growth %', assumptions.tg],
    ['Exit EV/EBITDA multiple', assumptions.xm],
    [`Shares (${company.unitLabel})`, assumptions.sh],
    [`Current price ${sym}`, assumptions.px],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(assumptionRows), 'Assumptions');

  const dPerp = computeDcf(inputs, assumptions, { lastIndex: lastIdx, historicalYears: histYears });
  const dExit = computeDcf(inputs, assumptions, {
    exitMultiple: assumptions.xm,
    lastIndex: lastIdx,
    historicalYears: histYears,
  });
  const dcfRows = [
    ['DCF Bridge', 'Perpetuity Growth', 'Exit Multiple'],
    ['Sum PV of FCFF', Number(dPerp.pv.toFixed(2)), Number(dExit.pv.toFixed(2))],
    ['PV of Terminal Value', Number(dPerp.pvtv.toFixed(2)), Number(dExit.pvtv.toFixed(2))],
    ['Enterprise Value', Number(dPerp.ev.toFixed(2)), Number(dExit.ev.toFixed(2))],
    ['Net Debt', Number(dPerp.nd.toFixed(2)), Number(dExit.nd.toFixed(2))],
    ['Equity Value', Number(dPerp.eq.toFixed(2)), Number(dExit.eq.toFixed(2))],
    [`Implied Value / Share (${sym})`, Number(dPerp.px.toFixed(2)), Number(dExit.px.toFixed(2))],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(dcfRows), 'DCF');

  return new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array' }));
}

export function buildPowerBiWorkbookBytes(
  company: CompanyProfile,
  inputs: FinancialInputs,
  assumptions: Assumptions,
): Uint8Array {
  const histYears = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const fcYears = getForecastYears(histYears);
  const lastIdx = histYears.length - 1;
  const statementLabel: Record<string, string> = {
    is: 'Income statement',
    bs: 'Balance sheet',
    cf: 'Cash flow',
  };
  const factFinancials: Array<Record<string, string | number>> = [];
  for (const row of STATEMENT_SCHEMA) {
    if (row.t === 'h' || !row.tab || !row.id) continue;
    histYears.forEach((y, i) => {
      factFinancials.push({
        Company: company.name,
        Ticker: company.ticker,
        Currency: company.currency,
        Unit: company.unitLabel,
        Year: y,
        Statement: statementLabel[row.tab!],
        Item: row.l,
        Value: Number(getValue(inputs, row.id!, i).toFixed(2)),
        Source: row.e ? 'calculated' : company.sourcePages[row.id as InputSeriesKey] ?? row.s ?? '',
      });
    });
  }

  const factForecast: Array<Record<string, string | number>> = [];
  (['bear', 'base', 'bull'] as ScenarioKey[]).forEach((sc) => {
    const scAssumptions: Assumptions = { ...assumptions, ...SCENARIO_PRESETS[sc], sc };
    buildForecast(inputs, scAssumptions, lastIdx, histYears).forEach((q) => {
      factForecast.push(
        { Company: company.name, Scenario: SCENARIO_LABELS[sc], Year: q.y, Item: 'Revenue', Value: Number(q.rev.toFixed(2)) },
        { Company: company.name, Scenario: SCENARIO_LABELS[sc], Year: q.y, Item: 'EBITDA', Value: Number(q.ebitda.toFixed(2)) },
        { Company: company.name, Scenario: SCENARIO_LABELS[sc], Year: q.y, Item: 'FCFF', Value: Number(q.fcff.toFixed(2)) },
      );
    });
  });

  const fyMonthDay = company.currency === 'USD' ? '12-31' : '03-31';
  const dimYear = [...histYears, ...fcYears].map((y, idx) => ({
    Year: y,
    Date: `20${y.replace(/\D/g, '').slice(-2)}-${fyMonthDay}`,
    IsForecast: idx >= histYears.length,
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dimYear), 'Dim_Year');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(factFinancials), 'Fact_Financials');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(factForecast), 'Fact_Forecast');
  return new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array' }));
}

export function buildCsvSummary(
  inputs: FinancialInputs,
  assumptions: Assumptions,
  historicalYears: readonly string[] = HISTORICAL_YEARS,
): string {
  const lastIdx = historicalYears.length - 1;
  const f = buildForecast(inputs, assumptions, lastIdx, historicalYears);
  const fcYears = getForecastYears(historicalYears);
  const aoa = [
    ['Item', ...historicalYears, ...fcYears],
    ['Revenue', ...getSeries(inputs, 'rev', historicalYears.length), ...f.map((q) => Number(q.rev.toFixed(2)))],
    ['EBITDA', ...getSeries(inputs, 'ebitda', historicalYears.length), ...f.map((q) => Number(q.ebitda.toFixed(2)))],
    ['EBIT', ...getSeries(inputs, 'ebit', historicalYears.length), ...f.map((q) => Number(q.ebit.toFixed(2)))],
    ['Net profit', ...getSeries(inputs, 'pat', historicalYears.length)],
    ['Free cash flow', ...getSeries(inputs, 'fcf', historicalYears.length), ...f.map((q) => Number(q.fcff.toFixed(2)))],
  ];
  return XLSX.utils.sheet_to_csv(XLSX.utils.aoa_to_sheet(aoa));
}

export function buildExecutiveSummaryMarkdown(
  company: CompanyProfile,
  inputs: FinancialInputs,
  assumptions: Assumptions,
): string {
  const histYears = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const n = histYears.length - 1;
  const latestYr = histYears[n] ?? 'FY24';
  const sym = getCurrencySymbol(company.currency);
  const unitShort = getShortUnitLabel(company.unitLabel);

  const revCurr = getValue(inputs, 'rev', n);
  const revPrev = getValue(inputs, 'rev', n - 1);
  const revGrowth = (revCurr / revPrev - 1) * 100;
  const patCurr = getValue(inputs, 'pat', n);
  const ebitdaMargin = getValue(inputs, 'ebitdam', n) * 100;
  const ndEbitda = getValue(inputs, 'nd', n);
  const dcf = computeDcf(inputs, assumptions, { lastIndex: n, historicalYears: histYears });

  const provenance = company.isIllustrativeDemo
    ? 'Illustrative demo dataset'
    : company.sourceUrls?.length
      ? `Live web search (${company.sourceUrls.map((s) => s.url).join(', ')})`
      : 'Uploaded company filings';

  return `# ${company.name} (${company.ticker}): Executive Summary

- **Reporting Basis**: ${company.accountingStandard} · ${company.reportingBasis} · ${company.currency} ${company.unitLabel} (FY end ${company.fiscalYearEnd})
- **Data Provenance**: ${provenance}

## ${histYears.length}-Year Historical Snapshot (${latestYr})
- **Revenue**: ${sym}${formatNumber(revCurr, company.currency)} ${unitShort} (${formatPercent(revGrowth)} YoY)
- **EBITDA Margin**: ${formatPercent(ebitdaMargin)}
- **Net Profit (PAT)**: ${sym}${formatNumber(patCurr, company.currency)} ${unitShort}
- **Net Debt / EBITDA**: ${formatMultiple(ndEbitda)}

## Valuation (${assumptions.sc} case · WACC ${assumptions.w}% · Terminal growth ${assumptions.tg}%)
- **Enterprise Value**: ${sym}${formatNumber(dcf.ev, company.currency)} ${unitShort}
- **Equity Value**: ${sym}${formatNumber(dcf.eq, company.currency)} ${unitShort}
- **Implied Value / Share**: ${sym}${formatNumber(dcf.px, company.currency)} vs ${sym}${formatNumber(assumptions.px, company.currency)} current

---
${MANDATORY_OUTLOOK_DISCLAIMER}
`;
}

export function buildInvestorOutlookMarkdown(
  company: CompanyProfile,
  aiThesisNarrative?: string | null,
): string {
  const outlook = buildInvestorOutlook(company);
  const sym = getCurrencySymbol(company.currency);
  const unitShort = getShortUnitLabel(company.unitLabel);

  const lines: string[] = [
    `# ${company.name} (${company.ticker}) — AI Forecast & Investor Outlook`,
    '',
    `- **Educational Stance**: ${outlook.stance} (Composite score: ${outlook.score}/100)`,
    `- **Suitability Profile**: ${outlook.suitabilityTag} — ${outlook.suitabilityDescription}`,
    `- **Accounting Basis**: ${company.accountingStandard} · ${company.currency} ${company.unitLabel}`,
    '',
    `## Investment Thesis Overview`,
    aiThesisNarrative?.trim() || outlook.thesisHeadline,
    '',
    `## Key Drivers & Strengths`,
    ...outlook.pros.map((p) => `- ${p}`),
    '',
    `## Key Risks & Sensitivities`,
    ...outlook.risks.map((r) => `- ${r}`),
    '',
    `## 1–3 Year Scenario Projections (${sym} ${unitShort})`,
    ...outlook.scenarios.map(
      (s) =>
        `- **${s.label}**: Growth ${formatPercent(s.revGrowthPct)} · Yr3 EBITDA Margin ${formatPercent(s.ebitdaMarginYr3Pct)} · Yr3 FCF ${sym}${formatNumber(s.yr3Fcf, company.currency)} ${unitShort} · Implied DCF ${sym}${formatNumber(s.impliedPricePerShare, company.currency)}/sh`,
    ),
    '',
    '---',
    outlook.disclaimer,
    '',
  ];
  return lines.join('\n');
}

export function buildRatioTrackerWorkbookBytes(company: CompanyProfile): Uint8Array {
  const histYears = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const n = histYears.length - 1;
  const wb = XLSX.utils.book_new();
  const ratioKeys: Array<[string, string, (v: number) => number]> = [
    ['EBITDA Margin %', 'ebitdam', (v) => Number((v * 100).toFixed(2))],
    ['EBIT Margin %', 'ebitm', (v) => Number((v * 100).toFixed(2))],
    ['Net Margin %', 'patm', (v) => Number((v * 100).toFixed(2))],
    ['ROE %', 'roe', (v) => Number((v * 100).toFixed(2))],
    ['ROCE %', 'roce', (v) => Number((v * 100).toFixed(2))],
    ['Current Ratio (x)', 'cr', (v) => Number(v.toFixed(2))],
    ['Quick Ratio (x)', 'qr', (v) => Number(v.toFixed(2))],
    ['Debt / Equity (x)', 'de', (v) => Number(v.toFixed(2))],
    ['Interest Coverage (x)', 'ic', (v) => Number(v.toFixed(2))],
    ['Net Debt / EBITDA (x)', 'nd', (v) => Number(v.toFixed(2))],
    ['Asset Turnover (x)', 'at', (v) => Number(v.toFixed(2))],
  ];

  const rows: (string | number)[][] = [['Metric', ...histYears]];
  for (const [label, key, fmt] of ratioKeys) {
    rows.push([
      label,
      ...histYears.map((_, i) => {
        const val = getValue(company.inputs, key as never, i);
        return Number.isFinite(val) ? fmt(val) : 0;
      }),
    ]);
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Ratios_KPIs');

  const mScore = computeBeneishMScore(company.inputs, n);
  const zScore = computeAltmanZScore(company.inputs, company.assumptions.px * company.assumptions.sh, n);
  const qualityRows: (string | number)[][] = [
    ['Forensic / Solvency Screen', 'Value', 'Interpretation / Threshold'],
    ['Beneish M-Score', mScore.mScore ?? 'N/A', mScore.interpretation],
    ['Altman Z-Score', zScore.zScore ?? 'N/A', zScore.zone],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(qualityRows), 'Quality_Screens');
  return new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array' }));
}

export function triggerBrowserDownload(filename: string, data: Uint8Array | string, mime: string) {
  const blob =
    typeof data === 'string'
      ? new Blob([data], { type: mime })
      : new Blob([new Uint8Array(data)], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
