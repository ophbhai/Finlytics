import {
  buildForecast,
  computeDcf,
  computeMarketMultiples,
  evaluateRiskFlags,
  formatMultiple,
  formatNumber,
  formatPercent,
  getCurrencySymbol,
  getForecastYears,
  getShortUnitLabel,
  getValue,
} from './engine.ts';
import {
  HISTORICAL_YEARS,
  type CompanyProfile,
  type FinancialInputs,
  type ScenarioKey,
} from './types.ts';

export const MANDATORY_OUTLOOK_DISCLAIMER =
  'Disclaimer: This AI-generated forecast and outlook is strictly for educational and informational purposes based on historical filings and model assumptions. It does not constitute personalised financial, investment, or SEBI/SEC-registered advisory advice. Investors should conduct independent due diligence or consult a certified financial advisor before making investment decisions.';

export type SnapshotRange = '1D' | '1M' | '1Y';

export interface MarketSnapshotData {
  ticker: string;
  currency: string;
  range: SnapshotRange;
  price: number;
  previousClose: number;
  changeAbs: number;
  changePct: number;
  high52w: number;
  low52w: number;
  sparkline: number[];
  isLiveFeed: boolean;
  asOf: string;
}

export interface BeneishMScoreResult {
  mScore: number | null;
  available: boolean;
  interpretation: 'Low manipulation risk' | 'Elevated manipulation watch' | 'Insufficient prior-year data';
  components: Array<{
    code: string;
    label: string;
    value: number | null;
    note: string;
  }>;
}

export interface AltmanZScoreResult {
  zScore: number | null;
  zone: 'Safe Zone (>2.99)' | 'Grey Zone (1.81–2.99)' | 'Distress Watch (<1.81)' | 'Unavailable';
  components: Array<{
    code: string;
    label: string;
    weight: number;
    value: number | null;
  }>;
}

export interface CommonSizeRow {
  id: string;
  label: string;
  isBold?: boolean;
  pctByYear: number[];
  yoyChangeBps: number | null;
}

export interface OutlookScenarioRow {
  scenario: ScenarioKey;
  label: string;
  horizonYears: string[];
  revGrowthPct: number;
  ebitdaMarginYr3Pct: number;
  yr1Rev: number;
  yr2Rev: number;
  yr3Rev: number;
  yr3Ebitda: number;
  yr3Fcf: number;
  impliedPricePerShare: number;
  upsidePct: number;
}

export type EducationalStance =
  | 'Favourable Fundamentals'
  | 'Balanced / Watch Closely'
  | 'Cautious — Monitor Risks';

export interface InvestorOutlookResult {
  companyName: string;
  ticker: string;
  stance: EducationalStance;
  score: number;
  thesisHeadline: string;
  pros: string[];
  risks: string[];
  suitabilityTag: string;
  suitabilityDescription: string;
  scenarios: OutlookScenarioRow[];
  disclaimer: string;
}

function safeDiv(num: number, den: number): number | null {
  if (!Number.isFinite(num) || !Number.isFinite(den) || Math.abs(den) < 1e-9) return null;
  const res = num / den;
  return Number.isFinite(res) ? res : null;
}

export function computeBeneishMScore(
  inputs: FinancialInputs,
  yearIndex: number,
): BeneishMScoreResult {
  if (yearIndex < 1) {
    return {
      mScore: null,
      available: false,
      interpretation: 'Insufficient prior-year data',
      components: [],
    };
  }

  const revT = getValue(inputs, 'rev', yearIndex);
  const revT1 = getValue(inputs, 'rev', yearIndex - 1);
  if (!(revT > 0 && revT1 > 0)) {
    return {
      mScore: null,
      available: false,
      interpretation: 'Insufficient prior-year data',
      components: [],
    };
  }

  const recT = Math.max(0, getValue(inputs, 'rec', yearIndex));
  const recT1 = Math.max(0, getValue(inputs, 'rec', yearIndex - 1));
  const matT = Math.max(0, getValue(inputs, 'mat', yearIndex));
  const matT1 = Math.max(0, getValue(inputs, 'mat', yearIndex - 1));
  const sgaT = Math.max(0, getValue(inputs, 'emp', yearIndex) + getValue(inputs, 'oox', yearIndex));
  const sgaT1 = Math.max(0, getValue(inputs, 'emp', yearIndex - 1) + getValue(inputs, 'oox', yearIndex - 1));
  const ppeT = Math.max(0, getValue(inputs, 'ppe', yearIndex));
  const ppeT1 = Math.max(0, getValue(inputs, 'ppe', yearIndex - 1));
  const daT = Math.max(0, getValue(inputs, 'da', yearIndex));
  const daT1 = Math.max(0, getValue(inputs, 'da', yearIndex - 1));
  const invT = Math.max(0, getValue(inputs, 'inv', yearIndex));
  const invT1 = Math.max(0, getValue(inputs, 'inv', yearIndex - 1));
  const cashT = Math.max(0, getValue(inputs, 'cash', yearIndex));
  const cashT1 = Math.max(0, getValue(inputs, 'cash', yearIndex - 1));
  const taT = Math.max(1, getValue(inputs, 'ta', yearIndex));
  const taT1 = Math.max(1, getValue(inputs, 'ta', yearIndex - 1));
  const payT = Math.max(0, getValue(inputs, 'pay', yearIndex));
  const payT1 = Math.max(0, getValue(inputs, 'pay', yearIndex - 1));
  const debtT = Math.max(0, getValue(inputs, 'debt', yearIndex));
  const debtT1 = Math.max(0, getValue(inputs, 'debt', yearIndex - 1));
  const othlT = Math.max(0, getValue(inputs, 'othl', yearIndex));
  const othlT1 = Math.max(0, getValue(inputs, 'othl', yearIndex - 1));
  const patT = getValue(inputs, 'pat', yearIndex);
  const cfoT = getValue(inputs, 'cfo', yearIndex);

  const caT = invT + recT + cashT;
  const caT1 = invT1 + recT1 + cashT1;

  const dsri = recT1 > 0 && recT >= 0 ? (recT / revT) / (recT1 / revT1) : 1;
  const gmT = (revT - matT) / revT;
  const gmT1 = (revT1 - matT1) / revT1;
  const gmi = gmT > 0.01 ? gmT1 / gmT : 1;
  const nonCurrentOtherT = Math.max(0, 1 - (caT + ppeT) / taT);
  const nonCurrentOtherT1 = Math.max(0, 1 - (caT1 + ppeT1) / taT1);
  const aqi = nonCurrentOtherT1 > 0.005 ? nonCurrentOtherT / nonCurrentOtherT1 : 1;
  const sgi = revT / revT1;
  const depRateT = ppeT + daT > 0 ? daT / (ppeT + daT) : 0.08;
  const depRateT1 = ppeT1 + daT1 > 0 ? daT1 / (ppeT1 + daT1) : 0.08;
  const depi = depRateT > 0.005 ? depRateT1 / depRateT : 1;
  const sgai = sgaT1 > 0 && sgaT > 0 ? (sgaT / revT) / (sgaT1 / revT1) : 1;
  const lvT = (payT + debtT + othlT) / taT;
  const lvT1 = (payT1 + debtT1 + othlT1) / taT1;
  const lvgi = lvT1 > 0.01 ? lvT / lvT1 : 1;
  const tata = (patT - cfoT) / taT;

  const mScore =
    -4.84 +
    0.92 * dsri +
    0.528 * gmi +
    0.404 * aqi +
    0.892 * sgi +
    0.115 * depi -
    0.172 * sgai +
    4.679 * tata -
    0.327 * lvgi;

  const rounded = Number(mScore.toFixed(2));
  return {
    mScore: rounded,
    available: Number.isFinite(rounded),
    interpretation: rounded > -1.78 ? 'Elevated manipulation watch' : 'Low manipulation risk',
    components: [
      { code: 'DSRI', label: 'Days Sales in Receivables Index', value: Number(dsri.toFixed(2)), note: '>1.03 suggests receivables outpacing sales' },
      { code: 'GMI', label: 'Gross Margin Index', value: Number(gmi.toFixed(2)), note: '>1.04 signals gross margin deterioration' },
      { code: 'AQI', label: 'Asset Quality Index', value: Number(aqi.toFixed(2)), note: '>1.0 indicates rising intangible/other assets' },
      { code: 'SGI', label: 'Sales Growth Index', value: Number(sgi.toFixed(2)), note: 'YoY revenue expansion factor' },
      { code: 'DEPI', label: 'Depreciation Index', value: Number(depi.toFixed(2)), note: '>1.0 means slower depreciation rate' },
      { code: 'SGAI', label: 'SG&A Expense Index', value: Number(sgai.toFixed(2)), note: 'Overhead efficiency ratio vs revenue' },
      { code: 'LVGI', label: 'Leverage Index', value: Number(lvgi.toFixed(2)), note: '>1.0 indicates rising balance-sheet leverage' },
      { code: 'TATA', label: 'Total Accruals to Total Assets', value: Number(tata.toFixed(3)), note: 'Positive accruals vs operating cash flow' },
    ],
  };
}

export function computeAltmanZScore(
  inputs: FinancialInputs,
  marketCap: number,
  yearIndex: number,
): AltmanZScoreResult {
  const ta = getValue(inputs, 'ta', yearIndex);
  const rev = getValue(inputs, 'rev', yearIndex);
  if (!(ta > 0 && rev > 0)) {
    return { zScore: null, zone: 'Unavailable', components: [] };
  }

  const ca =
    Math.max(0, getValue(inputs, 'inv', yearIndex)) +
    Math.max(0, getValue(inputs, 'rec', yearIndex)) +
    Math.max(0, getValue(inputs, 'cash', yearIndex));
  const clProxy =
    Math.max(0, getValue(inputs, 'pay', yearIndex)) +
    Math.max(0, getValue(inputs, 'othl', yearIndex)) * 0.5;
  const workingCapital = ca - clProxy;

  const equity = Math.max(0, getValue(inputs, 'equity', yearIndex));
  const ebit = getValue(inputs, 'ebit', yearIndex);
  const totalLiab =
    Math.max(0, getValue(inputs, 'pay', yearIndex)) +
    Math.max(0, getValue(inputs, 'debt', yearIndex)) +
    Math.max(0, getValue(inputs, 'othl', yearIndex));

  const x1 = safeDiv(workingCapital, ta) ?? 0;
  // Equity-proxy retained reserve cushion when separate retained earnings line is unavailable
  const x2 = safeDiv(equity * 0.65, ta) ?? 0;
  const x3 = safeDiv(ebit, ta) ?? 0;
  const x4 = safeDiv(marketCap > 0 ? marketCap : equity, Math.max(1, totalLiab)) ?? 0;
  const x5 = safeDiv(rev, ta) ?? 0;

  const z = 1.2 * x1 + 1.4 * x2 + 3.3 * x3 + 0.6 * x4 + 1.0 * x5;
  const rounded = Number(z.toFixed(2));
  const zone: AltmanZScoreResult['zone'] =
    rounded > 2.99
      ? 'Safe Zone (>2.99)'
      : rounded >= 1.81
        ? 'Grey Zone (1.81–2.99)'
        : 'Distress Watch (<1.81)';

  return {
    zScore: rounded,
    zone,
    components: [
      { code: 'X1', label: 'Working Capital / Total Assets', weight: 1.2, value: Number(x1.toFixed(3)) },
      { code: 'X2', label: 'Retained Reserves Proxy / Total Assets', weight: 1.4, value: Number(x2.toFixed(3)) },
      { code: 'X3', label: 'EBIT / Total Assets', weight: 3.3, value: Number(x3.toFixed(3)) },
      { code: 'X4', label: 'Market Equity / Total Liabilities', weight: 0.6, value: Number(x4.toFixed(3)) },
      { code: 'X5', label: 'Sales / Total Assets', weight: 1.0, value: Number(x5.toFixed(3)) },
    ],
  };
}

export function computeCommonSizeStatements(
  inputs: FinancialInputs,
  yearCount: number,
): { incomeStatement: CommonSizeRow[]; balanceSheet: CommonSizeRow[] } {
  const isSpec: Array<{ id: keyof FinancialInputs | 'ebitda' | 'ebit' | 'pbt' | 'pat'; label: string; isBold?: boolean }> = [
    { id: 'rev', label: 'Revenue from operations', isBold: true },
    { id: 'mat', label: 'COGS / Raw materials' },
    { id: 'emp', label: 'Employee benefits' },
    { id: 'oox', label: 'Other operating expenses' },
    { id: 'ebitda', label: 'EBITDA', isBold: true },
    { id: 'da', label: 'Depreciation & amortisation' },
    { id: 'ebit', label: 'EBIT', isBold: true },
    { id: 'int', label: 'Finance costs' },
    { id: 'pbt', label: 'Profit before tax' },
    { id: 'tax', label: 'Tax expense' },
    { id: 'pat', label: 'Profit after tax (PAT)', isBold: true },
  ];

  const bsSpec: Array<{ id: keyof FinancialInputs | 'ta' | 'tle'; label: string; isBold?: boolean }> = [
    { id: 'ppe', label: 'Property, plant & equipment' },
    { id: 'inv', label: 'Inventories' },
    { id: 'rec', label: 'Trade receivables' },
    { id: 'cash', label: 'Cash & equivalents' },
    { id: 'oth', label: 'Other assets' },
    { id: 'ta', label: 'Total assets', isBold: true },
    { id: 'pay', label: 'Trade payables' },
    { id: 'debt', label: 'Total borrowings' },
    { id: 'othl', label: 'Other liabilities' },
    { id: 'equity', label: 'Total equity', isBold: true },
  ];

  const buildRows = (
    spec: Array<{ id: string; label: string; isBold?: boolean }>,
    denomKey: 'rev' | 'ta',
  ): CommonSizeRow[] =>
    spec.map((item) => {
      const pctByYear = Array.from({ length: yearCount }, (_, idx) => {
        const denom = getValue(inputs, denomKey, idx);
        const val = getValue(inputs, item.id as never, idx);
        if (!(denom > 0) || !Number.isFinite(val)) return NaN;
        return (val / denom) * 100;
      });
      const last = pctByYear[pctByYear.length - 1];
      const prev = pctByYear.length >= 2 ? pctByYear[pctByYear.length - 2] : NaN;
      const yoyChangeBps =
        Number.isFinite(last) && Number.isFinite(prev) ? Math.round((last - prev) * 100) : null;
      return {
        id: item.id,
        label: item.label,
        isBold: item.isBold,
        pctByYear,
        yoyChangeBps,
      };
    });

  return {
    incomeStatement: buildRows(isSpec, 'rev'),
    balanceSheet: buildRows(bsSpec, 'ta'),
  };
}

export function buildFallbackSnapshot(
  company: CompanyProfile,
  range: SnapshotRange,
): MarketSnapshotData {
  const n = Math.max(0, (company.years?.length || HISTORICAL_YEARS.length) - 1);
  const basePx = company.assumptions.px > 0 ? company.assumptions.px : 100;
  const revCurr = getValue(company.inputs, 'rev', n);
  const revPrev = getValue(company.inputs, 'rev', Math.max(0, n - 1));
  const revGrowth = revPrev > 0 ? revCurr / revPrev - 1 : 0.08;
  const patCurr = getValue(company.inputs, 'pat', n);
  const patPrev = getValue(company.inputs, 'pat', Math.max(0, n - 1));
  const patGrowth = patPrev > 0 ? patCurr / patPrev - 1 : 0.06;

  // Deterministic seed based on ticker characters
  const seed = company.ticker
    .split('')
    .reduce((acc, ch, i) => acc + ch.charCodeAt(0) * (i + 3), 0);

  const count = range === '1D' ? 24 : range === '1M' ? 22 : 30;
  const drift =
    range === '1Y'
      ? Math.max(-0.22, Math.min(0.32, revGrowth * 0.55 + patGrowth * 0.45))
      : range === '1M'
        ? ((seed % 11) - 4) * 0.008
        : ((seed % 7) - 3) * 0.003;

  const startPx = basePx / (1 + drift);
  const sparkline: number[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    const wave =
      Math.sin((i + seed) * 0.65) * 0.015 + Math.cos((i + seed) * 0.35) * 0.01;
    const val = i === count - 1 ? basePx : startPx * (1 + drift * t + wave * (1 - t * 0.5));
    sparkline.push(Number(Math.max(0.1, val).toFixed(2)));
  }

  const prevClose =
    range === '1D'
      ? Number((basePx / (1 + (((seed % 9) - 3.5) * 0.0035))).toFixed(2))
      : sparkline[0] ?? basePx;

  const changeAbs = Number((basePx - prevClose).toFixed(2));
  const changePct = prevClose > 0 ? Number(((changeAbs / prevClose) * 100).toFixed(2)) : 0;

  const spanSpread = Math.max(0.14, Math.abs(drift) * 0.8 + 0.12);
  const high52w = Number((basePx * (1 + spanSpread * 0.55)).toFixed(2));
  const low52w = Number((basePx * (1 - spanSpread * 0.65)).toFixed(2));

  return {
    ticker: company.ticker,
    currency: company.currency,
    range,
    price: Number(basePx.toFixed(2)),
    previousClose: prevClose,
    changeAbs,
    changePct,
    high52w,
    low52w,
    sparkline,
    isLiveFeed: false,
    asOf: 'Model / Filing Snapshot',
  };
}

export function buildInvestorOutlook(company: CompanyProfile): InvestorOutlookResult {
  const histYears = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const n = histYears.length - 1;
  const fcYears = getForecastYears(histYears).slice(0, 3);
  const sym = getCurrencySymbol(company.currency);
  const unitShort = getShortUnitLabel(company.unitLabel);

  const revCurr = getValue(company.inputs, 'rev', n);
  const revFirst = getValue(company.inputs, 'rev', 0);
  const span = Math.max(1, n);
  const histRevCagr =
    revCurr > 0 && revFirst > 0 ? (Math.pow(revCurr / revFirst, 1 / span) - 1) * 100 : company.assumptions.g;

  const ebitdamN = getValue(company.inputs, 'ebitdam', n) * 100;
  const roeN = getValue(company.inputs, 'roe', n) * 100;
  const roceN = getValue(company.inputs, 'roce', n) * 100;
  const deN = getValue(company.inputs, 'de', n);
  const ndN = getValue(company.inputs, 'nd', n);
  const icN = getValue(company.inputs, 'ic', n);
  const fcfN = getValue(company.inputs, 'fcf', n);
  const patN = getValue(company.inputs, 'pat', n);
  const convN = patN > 0 ? (fcfN / patN) * 100 : 0;

  const multiples = computeMarketMultiples(company.inputs, company.assumptions, n);
  const curPx = Math.max(0.01, company.assumptions.px);

  const scenarioConfigs: Array<{
    sc: ScenarioKey;
    label: string;
    gDelta: number;
    mDelta: number;
  }> = [
    { sc: 'bear', label: 'Bear Case (1–3Y)', gDelta: -4, mDelta: -2.5 },
    { sc: 'base', label: 'Base Case (1–3Y)', gDelta: 0, mDelta: 0 },
    { sc: 'bull', label: 'Bull Case (1–3Y)', gDelta: +4, mDelta: +2.5 },
  ];

  const scenarios: OutlookScenarioRow[] = scenarioConfigs.map((cfg) => {
    const scAssumptions = {
      ...company.assumptions,
      sc: cfg.sc,
      g: Number(Math.max(0, company.assumptions.g + cfg.gDelta).toFixed(1)),
      m: Number(Math.min(70, Math.max(4, company.assumptions.m + cfg.mDelta)).toFixed(1)),
    };
    const f = buildForecast(company.inputs, scAssumptions, n, histYears);
    const dcf = computeDcf(company.inputs, scAssumptions, { lastIndex: n, historicalYears: histYears });
    const impliedPx = Number.isFinite(dcf.px) && dcf.px > 0 ? dcf.px : curPx;
    const upsidePct = ((impliedPx - curPx) / curPx) * 100;
    return {
      scenario: cfg.sc,
      label: cfg.label,
      horizonYears: fcYears,
      revGrowthPct: scAssumptions.g,
      ebitdaMarginYr3Pct: f[2]?.mg ?? scAssumptions.m,
      yr1Rev: f[0]?.rev ?? revCurr,
      yr2Rev: f[1]?.rev ?? revCurr,
      yr3Rev: f[2]?.rev ?? revCurr,
      yr3Ebitda: f[2]?.ebitda ?? 0,
      yr3Fcf: f[2]?.fcff ?? 0,
      impliedPricePerShare: impliedPx,
      upsidePct,
    };
  });

  const baseUpside = scenarios[1]?.upsidePct ?? 0;

  let score = 50;
  if (histRevCagr >= 10) score += 12;
  else if (histRevCagr >= 5) score += 6;
  else if (histRevCagr < 2) score -= 8;

  if (roceN >= 16 || roeN >= 15) score += 14;
  else if (roceN >= 10) score += 6;
  else if (roceN < 7) score -= 10;

  if (deN <= 0.4) score += 10;
  else if (deN > 1.2) score -= 14;

  if (convN >= 75) score += 10;
  else if (convN < 35) score -= 10;

  if (baseUpside >= 12) score += 8;
  else if (baseUpside < -15) score -= 8;

  const clampedScore = Math.max(10, Math.min(95, Math.round(score)));
  const stance: EducationalStance =
    clampedScore >= 66
      ? 'Favourable Fundamentals'
      : clampedScore >= 45
        ? 'Balanced / Watch Closely'
        : 'Cautious — Monitor Risks';

  const pros: string[] = [];
  if (histRevCagr >= 6) {
    pros.push(
      `Sustained top-line expansion: ${histYears.length}-year historical revenue CAGR of ${formatPercent(histRevCagr)} reaching ${sym}${formatNumber(revCurr, company.currency)} ${unitShort}.`,
    );
  }
  if (roceN >= 12 || roeN >= 12) {
    pros.push(
      `Capital efficiency: ${histYears[n]} ROCE of ${formatPercent(roceN)} and ROE of ${formatPercent(roeN)} indicate disciplined capital allocation.`,
    );
  }
  if (convN >= 65) {
    pros.push(
      `Healthy cash conversion: Free cash flow (${sym}${formatNumber(fcfN, company.currency)} ${unitShort}) converted ${formatPercent(convN)} of net profit.`,
    );
  }
  if (deN <= 0.6 && icN >= 4) {
    pros.push(
      `Conservative balance sheet: Debt/equity at ${formatMultiple(deN)} with ${formatMultiple(icN)} interest cover provides strategic flexibility.`,
    );
  }
  if (ebitdamN >= 18) {
    pros.push(
      `Operating profitability cushion: Latest EBITDA margin of ${formatPercent(ebitdamN)} supports reinvestment capacity.`,
    );
  }
  if (pros.length < 3) {
    pros.push(
      `Base forecast projects 3-year revenue scaling toward ${sym}${formatNumber(scenarios[1].yr3Rev, company.currency)} ${unitShort} at ${formatPercent(scenarios[1].ebitdaMarginYr3Pct)} EBITDA margin.`,
    );
  }
  if (pros.length < 3) {
    pros.push(
      `Multi-year operating history spans ${histYears.length} reporting periods (${histYears[0]}–${histYears[n]}) under ${company.accountingStandard}.`,
    );
  }
  if (pros.length < 3) {
    pros.push(
      `Consistent EBITDA base of ${sym}${formatNumber(getValue(company.inputs, 'ebitda', n), company.currency)} ${unitShort} provides internal accrual funding.`,
    );
  }

  const riskFlags = evaluateRiskFlags(company.inputs, company.sourcePages, n, {
    currency: company.currency,
    unitLabel: company.unitLabel,
    latestYear: histYears[n],
  }).filter((f) => f.severity === 'hi' || f.severity === 'me');

  const risks: string[] = riskFlags.slice(0, 3).map((r) => `${r.area}: ${r.finding} (${r.evidence}).`);
  if (Number.isFinite(multiples.peRatio) && multiples.peRatio > 38) {
    risks.push(
      `Valuation sensitivity: Trading at ${multiples.peRatio.toFixed(1)}x trailing P/E leaves narrow margin for earnings misses.`,
    );
  }
  if (ndN > 2) {
    risks.push(`Leverage watch: Net debt / EBITDA of ${formatMultiple(ndN)} may constrain near-term M&A or buybacks.`);
  }
  if (risks.length < 3) {
    risks.push(
      `Assumption sensitivity: DCF value (${sym}${formatNumber(scenarios[1].impliedPricePerShare, company.currency)}/sh) depends materially on maintaining ${company.assumptions.w}% WACC and ${company.assumptions.tg}% terminal growth.`,
    );
  }
  if (risks.length < 3) {
    risks.push(
      `Qualitative disclosures: Auditor notes, contingent liabilities, and segment cyclicality should be cross-checked in primary annual filings.`,
    );
  }
  if (risks.length < 3) {
    risks.push(
      `Working capital & margin discipline: Monitor receivables velocity and input-cost inflation across upcoming quarterly results.`,
    );
  }

  let suitabilityTag = 'Core Compounder Watchlist';
  let suitabilityDescription =
    'Exhibits balanced capital efficiency, manageable leverage, and consistent cash generation suited for long-term fundamental study.';
  if (deN > 1 || convN < 40) {
    suitabilityTag = 'Turnaround / Balance-Sheet Monitor';
    suitabilityDescription =
      'Higher leverage or lower cash conversion warrants closer tracking of working capital discipline and debt reduction milestones.';
  } else if (histRevCagr >= 14 && (Number.isFinite(multiples.peRatio) ? multiples.peRatio > 30 : true)) {
    suitabilityTag = 'High-Expectation Growth Profile';
    suitabilityDescription =
      'Strong historical growth paired with premium expectations; valuation sensitivity to WACC and margin trajectory is elevated.';
  } else if (baseUpside > 15 && roceN >= 11) {
    suitabilityTag = 'Value / Re-Rating Candidate';
    suitabilityDescription =
      'Fundamental DCF output exceeds spot snapshot price under base assumptions; verify catalyst visibility and peer multiples.';
  }

  const thesisHeadline = `${company.name} shows ${
    stance === 'Favourable Fundamentals'
      ? 'resilient operating margins and capital discipline'
      : stance === 'Balanced / Watch Closely'
        ? 'balanced growth alongside selective margin or valuation sensitivities'
        : 'elevated leverage or cash-conversion pressures requiring close diligence'
  } across its ${histYears.length}-year filing history.`;

  return {
    companyName: company.name,
    ticker: company.ticker,
    stance,
    score: clampedScore,
    thesisHeadline,
    pros: pros.slice(0, 5),
    risks: risks.slice(0, 5),
    suitabilityTag,
    suitabilityDescription,
    scenarios,
    disclaimer: MANDATORY_OUTLOOK_DISCLAIMER,
  };
}

export interface GlossaryEntry {
  term: string;
  category: 'Accounting' | 'Ratios' | 'Valuation' | 'US GAAP vs Ind AS';
  definition: string;
}

export const FINANCIAL_GLOSSARY: GlossaryEntry[] = [
  {
    term: 'Ind AS vs US GAAP (Lease & ROU Accounting)',
    category: 'US GAAP vs Ind AS',
    definition:
      'Both Ind AS 116 and ASC 842 capitalize operating leases on the Balance Sheet, though income statement classification (interest + depreciation vs straight-line lease expense) differs slightly.',
  },
  {
    term: 'FY Fiscal Calendar (India Apr–Mar vs US Jan–Dec)',
    category: 'US GAAP vs Ind AS',
    definition:
      'Indian listed entities follow April–March fiscal years (FY25 ends 31 Mar 2025), whereas most US SEC filers follow calendar or 52-week fiscal years (e.g., Apple ends Sep, Microsoft ends Jun).',
  },
  {
    term: 'INR Crore vs USD Million Conversion',
    category: 'Accounting',
    definition:
      '1 INR crore equals 10 million INR. When converting at USD/INR = 86.0, 1 USD million equals 8.60 INR crore.',
  },
  {
    term: 'Beneish M-Score',
    category: 'Ratios',
    definition:
      'Eight-factor probabilistic earnings-quality screen combining receivables growth, gross margin shifts, accruals (TATA), and leverage. Values above -1.78 warrant deeper audit review.',
  },
  {
    term: 'Altman Z-Score',
    category: 'Ratios',
    definition:
      'Five-ratio solvency composite weighting working capital, reserves, EBIT return on assets, equity/liabilities, and asset turnover. Scores above 2.99 indicate low balance-sheet distress.',
  },
  {
    term: 'Unlevered Free Cash Flow (FCFF)',
    category: 'Valuation',
    definition:
      'Cash flow available to all debt and equity providers: EBIT × (1 − Tax) + D&A − Capex − Δ Working Capital.',
  },
  {
    term: 'ROCE (Return on Capital Employed)',
    category: 'Ratios',
    definition:
      'Measures pre-tax operating return generated on total invested capital: EBIT / (Total Equity + Total Borrowings).',
  },
  {
    term: 'WACC (Weighted Average Cost of Capital)',
    category: 'Valuation',
    definition:
      'Blended hurdle rate weighting CAPM Cost of Equity (Rf + Beta × ERP) and after-tax Cost of Debt by market capitalization and debt.',
  },
];
