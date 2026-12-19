import {
  FORECAST_YEARS,
  HISTORICAL_YEARS,
  type Assumptions,
  type CompanyProfile,
  type DcfResult,
  type FinancialInputs,
  type ForecastYear,
  type InputSeriesKey,
  type MarketMultiples,
  type RiskFlag,
  type ScenarioKey,
  type SeriesKey,
  type SourcePageMap,
  type StatementRowDef,
  type WaccBreakdown,
  type WaccInputs,
} from './types.ts';

export const STATEMENT_SCHEMA: StatementRowDef[] = [
  { t: 'h', l: 'Income statement', tab: 'is' },
  { id: 'rev', l: 'Revenue from operations', s: 'p.112', tab: 'is' },
  { id: 'mat', l: 'Raw materials & consumables', s: 'p.113', tab: 'is' },
  { id: 'emp', l: 'Employee benefits', s: 'p.113', tab: 'is' },
  { id: 'oox', l: 'Other operating expenses', s: 'p.113', tab: 'is' },
  { id: 'ebitda', l: 'EBITDA', e: 'rev-mat-emp-oox', b: 1, tab: 'is' },
  { id: 'ebitdam', l: 'EBITDA margin', e: 'ebitda/rev', m: 'p', tab: 'is' },
  { id: 'da', l: 'Depreciation & amortisation', s: 'p.113', tab: 'is' },
  { id: 'ebit', l: 'EBIT', e: 'ebitda-da', b: 1, tab: 'is' },
  { id: 'int', l: 'Finance costs', s: 'p.113', tab: 'is' },
  { id: 'pbt', l: 'Profit before tax', e: 'ebit-int', b: 1, tab: 'is' },
  { id: 'tax', l: 'Tax expense', s: 'p.114', tab: 'is' },
  { id: 'pat', l: 'Profit after tax', e: 'pbt-tax', b: 1, tab: 'is' },
  { id: 'patm', l: 'Net margin', e: 'pat/rev', m: 'p', tab: 'is' },

  { t: 'h', l: 'Assets', tab: 'bs' },
  { id: 'ppe', l: 'Property, plant & equipment', s: 'p.118', tab: 'bs' },
  { id: 'inv', l: 'Inventories', s: 'p.118', tab: 'bs' },
  { id: 'rec', l: 'Trade receivables', s: 'p.118', tab: 'bs' },
  { id: 'cash', l: 'Cash & equivalents', s: 'p.118', tab: 'bs' },
  { id: 'oth', l: 'Other assets', s: 'p.118', tab: 'bs' },
  { id: 'ta', l: 'Total assets', e: 'ppe+inv+rec+cash+oth', b: 1, tab: 'bs' },

  { t: 'h', l: 'Equity & liabilities', tab: 'bs' },
  { id: 'pay', l: 'Trade payables', s: 'p.119', tab: 'bs' },
  { id: 'debt', l: 'Total borrowings', s: 'p.119', tab: 'bs' },
  { id: 'othl', l: 'Other liabilities', s: 'p.119', tab: 'bs' },
  { id: 'equity', l: 'Total equity', s: 'p.119', tab: 'bs' },
  { id: 'tle', l: 'Total equity & liabilities', e: 'pay+debt+othl+equity', b: 1, tab: 'bs' },
  { id: 'chk', l: 'Balance check (should be 0)', e: 'ta-tle', tab: 'bs' },

  { t: 'h', l: 'Cash flow', tab: 'cf' },
  { id: 'cfo', l: 'Cash from operations', s: 'p.121', tab: 'cf' },
  { id: 'capex', l: 'Capital expenditure', s: 'p.131', tab: 'cf' },
  { id: 'fcf', l: 'Free cash flow', e: 'cfo-capex', b: 1, tab: 'cf' },
  { id: 'conv', l: 'FCF conversion of profit', e: 'fcf/pat', m: 'p', tab: 'cf' },

  { id: 'ebitm', l: 'EBIT margin', e: 'ebit/rev', m: 'p' },
  { id: 'roe', l: 'ROE', e: 'pat/equity', m: 'p' },
  { id: 'roce', l: 'ROCE', e: 'ebit/(equity+debt)', m: 'p' },
  { id: 'cr', l: 'Current ratio (proxy)', e: '(inv+rec+cash)/(pay+othl)', m: 'x' },
  { id: 'qr', l: 'Quick ratio (proxy)', e: '(rec+cash)/(pay+othl)', m: 'x' },
  { id: 'de', l: 'Debt / equity', e: 'debt/equity', m: 'x' },
  { id: 'ic', l: 'Interest coverage', e: 'ebit/int', m: 'x' },
  { id: 'nd', l: 'Net debt / EBITDA', e: '(debt-cash)/ebitda', m: 'x' },
  { id: 'at', l: 'Asset turnover', e: 'rev/ta', m: 'x' },
  { id: 'it', l: 'Inventory turnover', e: 'mat/inv', m: 'x' },
];

export const ROW_MAP: Record<string, StatementRowDef> = Object.fromEntries(
  STATEMENT_SCHEMA.filter((r): r is StatementRowDef & { id: SeriesKey } => Boolean(r.id)).map((r) => [
    r.id,
    r,
  ]),
);

export const SCENARIO_PRESETS: Record<ScenarioKey, { g: number; m: number }> = {
  bear: { g: 6, m: 17.5 },
  base: { g: 10, m: 20 },
  bull: { g: 14, m: 22 },
};

export const SCENARIO_LABELS: Record<ScenarioKey, string> = {
  bear: 'Conservative',
  base: 'Base',
  bull: 'Optimistic',
};

export const DEFAULT_ASSUMPTIONS: Assumptions = {
  sc: 'base',
  g: 10,
  m: 20,
  da: 4.5,
  cx: 5.5,
  nwc: 12,
  tx: 25,
  w: 12,
  tg: 5,
  xm: 12,
  px: 190,
  sh: 50,
};

export function evalFormula(expr: string, getVar: (id: string) => number): number {
  const tokens = expr.match(/[a-z_]+|\d*\.?\d+|[-+*/()]/g);
  if (!tokens) return NaN;
  let pos = 0;

  const parsePrimary = (): number => {
    const tok = tokens[pos++];
    if (!tok) return NaN;
    if (tok === '(') {
      const val = parseExpr();
      pos++; // consume ')'
      return val;
    }
    if (tok === '-') return -parsePrimary();
    if (/^[\d.]/.test(tok)) return Number(tok);
    return getVar(tok);
  };

  const parseTerm = (): number => {
    let val = parsePrimary();
    while (tokens[pos] === '*' || tokens[pos] === '/') {
      const op = tokens[pos++];
      const rhs = parsePrimary();
      val = op === '*' ? val * rhs : rhs === 0 || !Number.isFinite(rhs) ? NaN : val / rhs;
    }
    return val;
  };

  const parseExpr = (): number => {
    let val = parseTerm();
    while (tokens[pos] === '+' || tokens[pos] === '-') {
      const op = tokens[pos++];
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  };

  return parseExpr();
}

export function getValue(inputs: FinancialInputs, id: SeriesKey, yearIndex: number): number {
  const row = ROW_MAP[id];
  if (row?.e) {
    return evalFormula(row.e, (dep) => getValue(inputs, dep as SeriesKey, yearIndex));
  }
  const series = inputs[id as InputSeriesKey];
  if (!series) return NaN;
  return series[yearIndex] ?? NaN;
}

export function getSeries(
  inputs: FinancialInputs,
  id: SeriesKey,
  yearCount: number = HISTORICAL_YEARS.length,
): number[] {
  return Array.from({ length: yearCount }, (_, i) => getValue(inputs, id, i));
}

export function getCurrencySymbol(currency = 'INR'): string {
  const code = currency.toUpperCase();
  if (code === 'USD') return '$';
  if (code === 'EUR') return '€';
  if (code === 'GBP') return '£';
  return '₹';
}

export function getShortUnitLabel(unitLabel = 'crore'): string {
  if (unitLabel === 'crore') return 'cr';
  if (unitLabel === 'million') return 'M';
  return unitLabel;
}

export function getForecastYears(historicalYears: readonly string[] = HISTORICAL_YEARS): string[] {
  const last = historicalYears[historicalYears.length - 1] ?? 'FY24';
  const match = last.match(/(\d{2,4})/);
  if (!match) return [...FORECAST_YEARS];
  const raw = match[1];
  const num = Number(raw.length === 4 ? raw.slice(2) : raw);
  if (!Number.isFinite(num)) return [...FORECAST_YEARS];
  return Array.from({ length: 5 }, (_, i) => `FY${String((num + i + 1) % 100).padStart(2, '0')}`);
}

export function formatNumber(n: number, currency = 'INR'): string {
  if (!Number.isFinite(n)) return '—';
  const locale = currency.toUpperCase() === 'INR' ? 'en-IN' : 'en-US';
  return Math.round(n).toLocaleString(locale);
}

export function formatPercent(n: number): string {
  return Number.isFinite(n) ? `${n.toFixed(1)}%` : '—';
}

export function formatMultiple(n: number): string {
  return Number.isFinite(n) ? `${n.toFixed(2)}x` : '—';
}

export function formatCell(row: Pick<StatementRowDef, 'm'>, val: number, currency = 'INR'): string {
  if (!Number.isFinite(val)) return '—';
  if (row.m === 'p') return formatPercent(val * 100);
  if (row.m === 'x') return formatMultiple(val);
  return formatNumber(val, currency);
}

export function computeCellDisplay(
  inputs: FinancialInputs,
  id: SeriesKey,
  col: number | 'y' | 'g',
  lastIndex = HISTORICAL_YEARS.length - 1,
  currency = 'INR',
): string {
  const row = ROW_MAP[id];
  if (!row) return '–';
  if (col === 'y' || col === 'g') {
    if (row.m || id === 'chk') return '';
    const latest = getValue(inputs, id, lastIndex);
    const base = col === 'y' ? getValue(inputs, id, lastIndex - 1) : getValue(inputs, id, 0);
    if (!(latest > 0 && base > 0)) return '—';
    const rate = col === 'y' ? latest / base - 1 : Math.pow(latest / base, 1 / Math.max(1, lastIndex)) - 1;
    return formatPercent(rate * 100);
  }
  return formatCell(row, getValue(inputs, id, col), currency);
}

export function buildForecast(
  inputs: FinancialInputs,
  assumptions: Assumptions,
  lastIndex = HISTORICAL_YEARS.length - 1,
  historicalYears: readonly string[] = HISTORICAL_YEARS,
): ForecastYear[] {
  let rev = getValue(inputs, 'rev', lastIndex);
  const lastMarginPct = rev > 0 ? (getValue(inputs, 'ebitda', lastIndex) / rev) * 100 : assumptions.m;
  const fcYears = getForecastYears(historicalYears);
  const out: ForecastYear[] = [];

  for (let t = 1; t <= 5; t++) {
    const prevRev = rev;
    rev = prevRev * (1 + assumptions.g / 100);
    const mg = lastMarginPct + ((assumptions.m - lastMarginPct) * t) / 5;
    const ebitda = (rev * mg) / 100;
    const da = (rev * assumptions.da) / 100;
    const ebit = ebitda - da;
    const tax = (Math.max(0, ebit) * assumptions.tx) / 100;
    const capex = (rev * assumptions.cx) / 100;
    const dn = ((rev - prevRev) * assumptions.nwc) / 100;
    const fcff = ebit - tax + da - capex - dn;

    out.push({
      y: fcYears[t - 1],
      rev,
      ebitda,
      mg,
      da,
      ebit,
      tax,
      capex,
      dn,
      fcff,
    });
  }
  return out;
}

export function computeDcf(
  inputs: FinancialInputs,
  assumptions: Assumptions,
  opts?: {
    wacc?: number;
    terminalGrowth?: number;
    exitMultiple?: number;
    lastIndex?: number;
    historicalYears?: readonly string[];
  },
): DcfResult {
  const w = opts?.wacc ?? assumptions.w;
  const tg = opts?.terminalGrowth ?? assumptions.tg;
  const xm = opts?.exitMultiple;
  const lastIndex = opts?.lastIndex ?? HISTORICAL_YEARS.length - 1;

  const f = buildForecast(inputs, assumptions, lastIndex, opts?.historicalYears);
  let pv = 0;
  f.forEach((yr, idx) => {
    pv += yr.fcff / Math.pow(1 + w / 100, idx + 1);
  });

  const nd = getValue(inputs, 'debt', lastIndex) - getValue(inputs, 'cash', lastIndex);
  const tv = xm
    ? f[4].ebitda * xm
    : !Number.isFinite(w) || !Number.isFinite(tg) || w <= tg
      ? NaN
      : (f[4].fcff * (1 + tg / 100)) / ((w - tg) / 100);
  const disc5 = Math.pow(1 + w / 100, 5);
  const pvtv = Number.isFinite(tv) && disc5 > 0 ? tv / disc5 : NaN;
  const ev = Number.isFinite(pvtv) ? pv + pvtv : NaN;
  const eq = Number.isFinite(ev) && Number.isFinite(nd) ? ev - nd : NaN;
  const px = Number.isFinite(eq) && Number.isFinite(assumptions.sh) && assumptions.sh > 0 ? eq / assumptions.sh : NaN;

  return { f, pv, tv, pvtv, ev, nd, eq, px };
}

export interface ForecastChartData {
  forecast: ForecastYear[];
  dcf: DcfResult;
  pvFcffSeries: number[];
  reinvestmentAndTaxSeries: number[];
  scenarioRuns: Array<{
    sc: ScenarioKey;
    forecast: ForecastYear[];
    dcf: DcfResult;
  }>;
  terminalValid: boolean;
}

export function computeForecastChartData(
  inputs: FinancialInputs,
  assumptions: Assumptions,
  lastIndex = HISTORICAL_YEARS.length - 1,
  historicalYears: readonly string[] = HISTORICAL_YEARS,
): ForecastChartData {
  const forecast = buildForecast(inputs, assumptions, lastIndex, historicalYears);
  const dcf = computeDcf(inputs, assumptions, { lastIndex, historicalYears });
  const pvFcffSeries = forecast.map(
    (yr, idx) => yr.fcff / Math.pow(1 + assumptions.w / 100, idx + 1),
  );
  const reinvestmentAndTaxSeries = forecast.map((yr) => yr.capex + yr.dn + yr.tax);
  const scenarioKeys: ScenarioKey[] = ['bear', 'base', 'bull'];
  const scenarioRuns = scenarioKeys.map((sc) => {
    const scAssumptions: Assumptions = { ...assumptions, ...SCENARIO_PRESETS[sc], sc };
    return {
      sc,
      forecast: buildForecast(inputs, scAssumptions, lastIndex, historicalYears),
      dcf: computeDcf(inputs, scAssumptions, { lastIndex, historicalYears }),
    };
  });
  const terminalValid = Number.isFinite(dcf.tv) && Number.isFinite(dcf.pvtv);

  return {
    forecast,
    dcf,
    pvFcffSeries,
    reinvestmentAndTaxSeries,
    scenarioRuns,
    terminalValid,
  };
}

export function computeMarketMultiples(
  inputs: FinancialInputs,
  assumptions: Assumptions,
  lastIndex = HISTORICAL_YEARS.length - 1,
): MarketMultiples {
  const px = Number.isFinite(assumptions.px) ? assumptions.px : 0;
  const sh = Number.isFinite(assumptions.sh) ? assumptions.sh : 0;
  const marketCap = px > 0 && sh > 0 ? px * sh : 0;
  const debt = getValue(inputs, 'debt', lastIndex);
  const cash = getValue(inputs, 'cash', lastIndex);
  const netDebt = (Number.isFinite(debt) ? debt : 0) - (Number.isFinite(cash) ? cash : 0);
  const enterpriseValue = marketCap + netDebt;
  const pat = getValue(inputs, 'pat', lastIndex);
  const equity = getValue(inputs, 'equity', lastIndex);
  const ebitda = getValue(inputs, 'ebitda', lastIndex);

  return {
    marketCap,
    enterpriseValue,
    netDebt,
    peRatio: marketCap > 0 && pat > 0 ? marketCap / pat : NaN,
    pbRatio: marketCap > 0 && equity > 0 ? marketCap / equity : NaN,
    evToEbitda: enterpriseValue > 0 && ebitda > 0 ? enterpriseValue / ebitda : NaN,
  };
}

export function computeCapmWacc(waccInputs: WaccInputs): WaccBreakdown {
  const rf = Number.isFinite(waccInputs.riskFreeRatePct) ? waccInputs.riskFreeRatePct : 0;
  const beta = Number.isFinite(waccInputs.beta) ? waccInputs.beta : 1;
  const erp = Number.isFinite(waccInputs.equityRiskPremiumPct) ? waccInputs.equityRiskPremiumPct : 0;
  const kd = Number.isFinite(waccInputs.preTaxCostOfDebtPct) ? waccInputs.preTaxCostOfDebtPct : 0;
  const tax = Math.min(60, Math.max(0, Number.isFinite(waccInputs.taxRatePct) ? waccInputs.taxRatePct : 0));
  const mcap = Math.max(0, Number.isFinite(waccInputs.marketCap) ? waccInputs.marketCap : 0);
  const debt = Math.max(0, Number.isFinite(waccInputs.totalDebt) ? waccInputs.totalDebt : 0);

  const costOfEquityPct = rf + beta * erp;
  const afterTaxCostOfDebtPct = kd * (1 - tax / 100);
  const totalCap = mcap + debt;
  const equityWeight = totalCap > 0 ? mcap / totalCap : 1;
  const debtWeight = 1 - equityWeight;
  const waccPct = equityWeight * costOfEquityPct + debtWeight * afterTaxCostOfDebtPct;

  return {
    costOfEquityPct: Number(costOfEquityPct.toFixed(2)),
    afterTaxCostOfDebtPct: Number(afterTaxCostOfDebtPct.toFixed(2)),
    equityWeightPct: Number((equityWeight * 100).toFixed(1)),
    debtWeightPct: Number((debtWeight * 100).toFixed(1)),
    waccPct: Number(waccPct.toFixed(2)),
  };
}

export function computeEquityBetaFromCloses(stockCloses: number[], indexCloses: number[]): number | null {
  const pairs: Array<[number, number]> = [];
  const len = Math.min(stockCloses.length, indexCloses.length);
  for (let i = 0; i < len; i++) {
    const s = stockCloses[i];
    const m = indexCloses[i];
    if (typeof s === 'number' && Number.isFinite(s) && s > 0 && typeof m === 'number' && Number.isFinite(m) && m > 0) {
      pairs.push([s, m]);
    }
  }
  if (pairs.length < 12) return null;

  const stockRets: number[] = [];
  const indexRets: number[] = [];
  for (let i = 1; i < pairs.length; i++) {
    stockRets.push(pairs[i][0] / pairs[i - 1][0] - 1);
    indexRets.push(pairs[i][1] / pairs[i - 1][1] - 1);
  }

  const n = stockRets.length;
  const meanS = stockRets.reduce((a, b) => a + b, 0) / n;
  const meanM = indexRets.reduce((a, b) => a + b, 0) / n;

  let cov = 0;
  let varM = 0;
  for (let i = 0; i < n; i++) {
    const ds = stockRets[i] - meanS;
    const dm = indexRets[i] - meanM;
    cov += ds * dm;
    varM += dm * dm;
  }
  if (varM <= 1e-12) return null;
  const rawBeta = cov / varM;
  if (!Number.isFinite(rawBeta)) return null;
  return Number(Math.min(3, Math.max(0.2, rawBeta)).toFixed(2));
}

export function deriveDefaultWaccInputs(company: CompanyProfile): WaccInputs {
  const n = Math.max(0, (company.years?.length || HISTORICAL_YEARS.length) - 1);
  const isUS = (company.currency || 'INR').toUpperCase() === 'USD';
  const totalDebt = Math.max(0, getValue(company.inputs, 'debt', n) || 0);
  const intExp = Math.max(0, getValue(company.inputs, 'int', n) || 0);
  const impliedKd = totalDebt > 0 && intExp > 0 ? Math.min(16, Math.max(3.5, (intExp / totalDebt) * 100)) : isUS ? 5.2 : 8.5;
  const marketCap = Math.max(0, (company.assumptions.px || 0) * (company.assumptions.sh || 0));

  return {
    riskFreeRatePct: company.marketMetrics?.riskFreeRatePct ?? (isUS ? 4.3 : 6.8),
    beta: company.marketMetrics?.beta ?? 1.0,
    equityRiskPremiumPct: company.marketMetrics?.equityRiskPremiumPct ?? (isUS ? 4.6 : 5.8),
    preTaxCostOfDebtPct: company.marketMetrics?.preTaxCostOfDebtPct ?? Number(impliedKd.toFixed(2)),
    taxRatePct: company.assumptions.tx,
    marketCap,
    totalDebt,
  };
}

/**
 * Converts reported company amounts between INR crore (10^7 INR) and USD million (10^6 USD).
 * When 1 USD = usdInrRate INR, 1 USD million = (usdInrRate / 10) INR crore.
 */
export function convertReportedAmount(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  usdInrRate = 86,
): number {
  if (!Number.isFinite(amount)) return amount;
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) return amount;
  const fx = Number.isFinite(usdInrRate) && usdInrRate > 0 ? usdInrRate : 86;
  if (from === 'USD' && to === 'INR') return amount * (fx / 10);
  if (from === 'INR' && to === 'USD') return amount * (10 / fx);
  return amount;
}

export function convertPerSharePrice(
  price: number,
  fromCurrency: string,
  toCurrency: string,
  usdInrRate = 86,
): number {
  if (!Number.isFinite(price)) return price;
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) return price;
  const fx = Number.isFinite(usdInrRate) && usdInrRate > 0 ? usdInrRate : 86;
  if (from === 'USD' && to === 'INR') return price * fx;
  if (from === 'INR' && to === 'USD') return price / fx;
  return price;
}

export function evaluateRiskFlags(
  inputs: FinancialInputs,
  sourcePages: SourcePageMap,
  lastIndex = HISTORICAL_YEARS.length - 1,
  opts?: { currency?: string; unitLabel?: string; latestYear?: string },
): RiskFlag[] {
  const currency = opts?.currency ?? 'INR';
  const unitShort = getShortUnitLabel(opts?.unitLabel ?? 'crore');
  const latestYear = opts?.latestYear ?? 'FY24';

  const flags: RiskFlag[] = [];
  const cfo = getValue(inputs, 'cfo', lastIndex);
  const pat = getValue(inputs, 'pat', lastIndex);
  const mCurr = getValue(inputs, 'ebitdam', lastIndex) * 100;
  const mPrev = getValue(inputs, 'ebitdam', lastIndex - 1) * 100;
  const recGrowth = getValue(inputs, 'rec', lastIndex) / getValue(inputs, 'rec', lastIndex - 1);
  const revGrowth = getValue(inputs, 'rev', lastIndex) / getValue(inputs, 'rev', lastIndex - 1);
  const recGap = recGrowth - revGrowth;
  const de = getValue(inputs, 'de', lastIndex);
  const ic = getValue(inputs, 'ic', lastIndex);
  const capex = getValue(inputs, 'capex', lastIndex);
  const chk = getValue(inputs, 'chk', lastIndex);

  if (cfo < 0) {
    flags.push({
      severity: 'hi',
      area: 'Cash flow',
      finding: `Operating cash flow is negative in ${latestYear}.`,
      evidence: `${formatNumber(cfo, currency)} ${unitShort}`,
      source: sourcePages.cfo ?? 'p.121',
    });
  }
  if (cfo < pat * 0.8) {
    flags.push({
      severity: 'me',
      area: 'Earnings quality',
      finding: 'Operating cash flow is below 80% of net profit.',
      evidence: `CFO ${formatNumber(cfo, currency)} vs PAT ${formatNumber(pat, currency)}`,
      source: `${sourcePages.tax ?? 'p.114'}, ${sourcePages.cfo ?? 'p.121'}`,
    });
  }
  if (de > 1) {
    flags.push({
      severity: 'hi',
      area: 'Leverage',
      finding: 'Debt exceeds equity.',
      evidence: `D/E ${formatMultiple(de)}`,
      source: sourcePages.debt ?? 'p.119',
    });
  }
  if (ic < 3) {
    flags.push({
      severity: ic < 1.5 ? 'hi' : 'me',
      area: 'Coverage',
      finding: 'Interest cover is thin.',
      evidence: `EBIT/interest ${formatMultiple(ic)}`,
      source: sourcePages.int ?? 'p.113',
    });
  }
  if (mCurr < mPrev - 1) {
    flags.push({
      severity: 'me',
      area: 'Margins',
      finding: 'EBITDA margin fell more than 1 point.',
      evidence: `${formatPercent(mPrev)} to ${formatPercent(mCurr)}`,
      source: sourcePages.mat ?? 'p.113',
    });
  }
  if (capex > cfo) {
    flags.push({
      severity: 'me',
      area: 'Capex',
      finding: 'Capex exceeds operating cash flow.',
      evidence: `${formatNumber(capex, currency)} vs ${formatNumber(cfo, currency)}`,
      source: sourcePages.capex ?? 'p.131',
    });
  }
  if (recGap > 0.05) {
    flags.push({
      severity: 'me',
      area: 'Working capital',
      finding: 'Receivables grew more than 5 points faster than revenue.',
      evidence: `+${formatPercent(recGap * 100)} gap`,
      source: sourcePages.rec ?? 'p.118',
    });
  }
  if (Math.abs(chk) > 0.5) {
    flags.push({
      severity: 'hi',
      area: 'Data integrity',
      finding: 'Balance sheet does not balance — verify mapped other assets/liabilities.',
      evidence: `Difference ${formatNumber(chk, currency)} ${unitShort}`,
      source: `${sourcePages.ppe ?? 'p.118'}`,
    });
  }

  if (flags.length === 0) {
    flags.push({
      severity: 'up',
      area: 'Summary',
      finding: 'No rule-based flags on current figures.',
      evidence: 'All quantitative checks nominal',
      source: 'Model checks',
    });
  }

  const disclosureChecks = [
    'Auditor’s report and qualifications',
    'Contingent liabilities',
    'Related-party transactions',
    'Pending litigation',
  ];
  for (const item of disclosureChecks) {
    flags.push({
      severity: '',
      area: 'Disclosure',
      finding: `${item}: pending review from parsed notes to accounts.`,
      evidence: 'Awaiting qualitative note extraction',
      source: 'Notes to accounts',
    });
  }

  return flags;
}

export function buildLocalCopilotAnswer(
  question: string,
  companyName: string,
  inputs: FinancialInputs,
  sourcePages: SourcePageMap,
  assumptions: Assumptions,
  meta?: { years?: readonly string[]; currency?: string; unitLabel?: string },
): string {
  const years = meta?.years ?? HISTORICAL_YEARS;
  const currency = meta?.currency ?? 'INR';
  const sym = getCurrencySymbol(currency);
  const unitShort = getShortUnitLabel(meta?.unitLabel ?? 'crore');
  const q = question.toLowerCase();
  const n = years.length - 1;
  const firstYr = years[0] ?? 'FY20';
  const prevYr = years[Math.max(0, n - 1)] ?? 'FY23';
  const lastYr = years[n] ?? 'FY24';
  const rev0 = inputs.rev[0];
  const revN = inputs.rev[n];
  const m0 = getValue(inputs, 'ebitdam', 0) * 100;
  const mN = getValue(inputs, 'ebitdam', n) * 100;
  const patN = getValue(inputs, 'pat', n);
  const patPrev = getValue(inputs, 'pat', n - 1);
  const debtN = inputs.debt[n];
  const cashN = inputs.cash[n];
  const deN = getValue(inputs, 'de', n);
  const ndN = getValue(inputs, 'nd', n);
  const icN = getValue(inputs, 'ic', n);
  const cfoN = inputs.cfo[n];
  const fcfN = getValue(inputs, 'fcf', n);
  const dcfBase = computeDcf(inputs, assumptions, { lastIndex: n, historicalYears: years });

  if (q.includes('debt') || q.includes('leverage') || q.includes('borrow')) {
    return [
      `FACT (${sourcePages.debt ?? 'p.119'}): ${companyName} ${lastYr} total borrowings stand at ${sym}${formatNumber(debtN, currency)} ${unitShort} against cash & equivalents of ${sym}${formatNumber(cashN, currency)} ${unitShort} (net debt ${sym}${formatNumber(debtN - cashN, currency)} ${unitShort}).`,
      `FACT (${sourcePages.int ?? 'p.113'}, ${sourcePages.debt ?? 'p.119'}): Debt/equity is ${formatMultiple(deN)}, net debt/EBITDA is ${formatMultiple(ndN)}, and interest coverage is ${formatMultiple(icN)}.`,
      `INTERPRETATION: Leverage is ${deN > 1 ? 'elevated' : 'moderate'} with ${icN > 3 ? 'comfortable' : 'tight'} interest coverage, shaping balance-sheet headroom for organic capex.`,
    ].join('\n');
  }

  if (q.includes('risk') || q.includes('flag') || q.includes('auditor')) {
    const flags = evaluateRiskFlags(inputs, sourcePages, n, {
      currency,
      unitLabel: meta?.unitLabel,
      latestYear: lastYr,
    }).filter((f) => f.severity !== '');
    const active = flags
      .map((f) => `FACT (${f.source || 'statements'}): [${f.area}] ${f.finding} (${f.evidence}).`)
      .join('\n');
    return [
      active,
      `FACT (Notes to accounts): Auditor qualifications, contingent liabilities, related-party transactions, and pending litigation require parsed disclosure text before sign-off.`,
      `INTERPRETATION: Quantitative balance-sheet and cash-conversion checks are reviewed automatically; verify primary annual report or 10-K filings to clear qualitative disclosure checks.`,
    ].join('\n');
  }

  if (q.includes('margin') || q.includes('profit') || q.includes('ebitda') || q.includes('cost')) {
    return [
      `FACT (${sourcePages.rev ?? 'p.112'}–${sourcePages.mat ?? 'p.113'}): EBITDA margin moved from ${formatPercent(m0)} in ${firstYr} to ${formatPercent(mN)} in ${lastYr}; ${lastYr} PAT was ${sym}${formatNumber(patN, currency)} ${unitShort} vs ${sym}${formatNumber(patPrev, currency)} ${unitShort} in ${prevYr}.`,
      `FACT (${sourcePages.mat ?? 'p.113'}): Cost of goods/materials represent ${formatPercent((inputs.mat[n] / revN) * 100)} of ${lastYr} revenue, employee benefits ${formatPercent((inputs.emp[n] / revN) * 100)}, and other opex ${formatPercent((inputs.oox[n] / revN) * 100)}.`,
      `INTERPRETATION: Cost structure mix and fixed-overhead leverage explain the ${mN >= m0 ? 'expansion' : 'compression'} in EBITDA margin through ${lastYr}.`,
    ].join('\n');
  }

  if (q.includes('cash') || q.includes('fcf') || q.includes('capex')) {
    return [
      `FACT (${sourcePages.cfo ?? 'p.121'}, ${sourcePages.capex ?? 'p.131'}): ${lastYr} cash from operations was ${sym}${formatNumber(cfoN, currency)} ${unitShort} and capex was ${sym}${formatNumber(inputs.capex[n], currency)} ${unitShort}, yielding free cash flow of ${sym}${formatNumber(fcfN, currency)} ${unitShort} (${formatPercent((fcfN / patN) * 100)} of PAT).`,
      `INTERPRETATION: Positive FCF conversion indicates earnings are backed by cash generation after maintenance and growth capex.`,
    ].join('\n');
  }

  return [
    `FACT (${sourcePages.rev ?? 'p.112'}–${sourcePages.mat ?? 'p.113'}): ${companyName} revenue moved from ${sym}${formatNumber(rev0, currency)} ${unitShort} (${firstYr}) to ${sym}${formatNumber(revN, currency)} ${unitShort} (${lastYr}); EBITDA margin shifted from ${formatPercent(m0)} to ${formatPercent(mN)} and ${lastYr} PAT reached ${sym}${formatNumber(patN, currency)} ${unitShort}.`,
    `FACT (${sourcePages.debt ?? 'p.119'}): Borrowings are ${sym}${formatNumber(debtN, currency)} ${unitShort} (D/E ${formatMultiple(deN)}) and DCF perpetuity implied value is ${sym}${formatNumber(dcfBase.px, currency)}/share at ${assumptions.w}% WACC.`,
    `INTERPRETATION: Deterministic summary computed from the active statement model. Ask about margins, debt, cash flow, or risks for deeper breakdowns.`,
  ].join('\n');
}
