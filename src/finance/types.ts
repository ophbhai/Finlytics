export const HISTORICAL_YEARS = ['FY20', 'FY21', 'FY22', 'FY23', 'FY24'] as const;
export const FORECAST_YEARS = ['FY25', 'FY26', 'FY27', 'FY28', 'FY29'] as const;

export type StatementTab = 'is' | 'bs' | 'cf';
export type ScenarioKey = 'bear' | 'base' | 'bull';
export type FormatMode = 'currency' | 'p' | 'x';

export type InputSeriesKey =
  | 'rev'
  | 'mat'
  | 'emp'
  | 'oox'
  | 'da'
  | 'int'
  | 'tax'
  | 'ppe'
  | 'inv'
  | 'rec'
  | 'cash'
  | 'oth'
  | 'pay'
  | 'debt'
  | 'othl'
  | 'equity'
  | 'cfo'
  | 'capex';

export type CalculatedSeriesKey =
  | 'ebitda'
  | 'ebitdam'
  | 'ebit'
  | 'pbt'
  | 'pat'
  | 'patm'
  | 'ta'
  | 'tle'
  | 'chk'
  | 'fcf'
  | 'conv'
  | 'ebitm'
  | 'roe'
  | 'roce'
  | 'cr'
  | 'qr'
  | 'de'
  | 'ic'
  | 'nd'
  | 'at'
  | 'it';

export type SeriesKey = InputSeriesKey | CalculatedSeriesKey;

export type FinancialInputs = Record<InputSeriesKey, number[]>;
export type SourcePageMap = Partial<Record<InputSeriesKey, string>>;

export interface StatementRowDef {
  t?: 'h';
  id?: SeriesKey;
  l: string;
  s?: string;
  e?: string;
  b?: 1;
  m?: 'p' | 'x';
  tab?: StatementTab;
}

export interface Assumptions {
  sc: ScenarioKey | 'custom';
  g: number;
  m: number;
  da: number;
  cx: number;
  nwc: number;
  tx: number;
  w: number;
  tg: number;
  xm: number;
  px: number;
  sh: number;
}

export interface ForecastYear {
  y: string;
  rev: number;
  ebitda: number;
  mg: number;
  da: number;
  ebit: number;
  tax: number;
  capex: number;
  dn: number;
  fcff: number;
}

export interface DcfResult {
  f: ForecastYear[];
  pv: number;
  tv: number;
  pvtv: number;
  ev: number;
  nd: number;
  eq: number;
  px: number;
}

export interface RiskFlag {
  severity: 'hi' | 'me' | 'up' | '';
  area: string;
  finding: string;
  evidence: string;
  source: string;
}

export interface WebSourceLink {
  title: string;
  url: string;
}

export interface MarketMetrics {
  beta?: number;
  riskFreeRatePct?: number;
  equityRiskPremiumPct?: number;
  preTaxCostOfDebtPct?: number;
  usdInrRate?: number;
  lastUpdatedAt?: string;
}

export interface MarketMultiples {
  marketCap: number;
  enterpriseValue: number;
  netDebt: number;
  peRatio: number;
  pbRatio: number;
  evToEbitda: number;
}

export interface WaccInputs {
  riskFreeRatePct: number;
  beta: number;
  equityRiskPremiumPct: number;
  preTaxCostOfDebtPct: number;
  taxRatePct: number;
  marketCap: number;
  totalDebt: number;
}

export interface WaccBreakdown {
  costOfEquityPct: number;
  afterTaxCostOfDebtPct: number;
  equityWeightPct: number;
  debtWeightPct: number;
  waccPct: number;
}

export interface CompanyProfile {
  id: string;
  dbId?: number;
  name: string;
  ticker: string;
  isin: string;
  sector: string;
  market?: 'IN' | 'US';
  exchange?: string;
  accountingStandard: string;
  reportingBasis: string;
  currency: string;
  unitLabel: string;
  fiscalYearEnd: string;
  isIllustrativeDemo: boolean;
  years: string[];
  inputs: FinancialInputs;
  sourcePages: SourcePageMap;
  sourceUrls?: WebSourceLink[];
  marketMetrics?: MarketMetrics;
  assumptions: Assumptions;
  filings: {
    fiscalYear: string;
    docType: string;
    sourceFileName: string;
    sourceUrl?: string;
    totalPages: number;
    auditorSummary: string;
    validationStatus: string;
  }[];
}
