export type PreviewMarket = 'IN' | 'US';
export type PreviewTimeframe = '1D' | '1M' | '1Y' | '5Y';

export interface PreviewSecurity {
  ticker: string;
  name: string;
  exchange: string;
  market: PreviewMarket;
  currencySymbol: string;
  currencyCode: 'INR' | 'USD';
  unitLabel: string;
  price: number;
  changePct: number;
  baseRevenue: number;
  ebitdaMarginPct: number;
  netDebt: number;
  shares: number;
  defaultGrowth: number;
  defaultWacc: number;
  terminalGrowth: number;
  taxRate: number;
  reinvestmentPct: number;
  sourceDoc: string;
  statements: Array<{
    label: string;
    fy22: number;
    fy23: number;
    fy24: number;
    citation: string;
    bold?: boolean;
  }>;
  seriesByTimeframe: Record<PreviewTimeframe, Array<{ label: string; value: number }>>;
}

export const PREVIEW_SECURITIES: PreviewSecurity[] = [
  {
    ticker: 'RELIANCE.NS',
    name: 'Reliance Industries Ltd',
    exchange: 'NSE · Ind AS',
    market: 'IN',
    currencySymbol: '₹',
    currencyCode: 'INR',
    unitLabel: 'cr',
    price: 1294.5,
    changePct: 1.42,
    baseRevenue: 901064,
    ebitdaMarginPct: 18.2,
    netDebt: 116281,
    shares: 1353.2,
    defaultGrowth: 11.0,
    defaultWacc: 10.6,
    terminalGrowth: 5.5,
    taxRate: 25.2,
    reinvestmentPct: 5.8,
    sourceDoc: 'Consolidated Annual Report FY24 (Simulated Preview)',
    statements: [
      { label: 'Revenue from operations', fy22: 699962, fy23: 877835, fy24: 901064, citation: 'FY24 Annual Report, p.276 — Consolidated P&L', bold: true },
      { label: 'EBITDA', fy22: 110460, fy23: 142162, fy24: 162233, citation: 'FY24 Annual Report, p.276 — Operating Summary', bold: true },
      { label: 'EBIT', fy22: 80671, fy23: 101857, fy24: 111401, citation: 'FY24 Annual Report, p.276 — Less Depreciation' },
      { label: 'Profit after tax', fy22: 67845, fy23: 73670, fy24: 79020, citation: 'FY24 Annual Report, p.276 — PAT Consolidated', bold: true },
      { label: 'Cash from operations', fy22: 110654, fy23: 115032, fy24: 158788, citation: 'FY24 Annual Report, p.280 — Cash Flow Statement' },
      { label: 'Free cash flow', fy22: 45210, fy23: 48620, fy24: 73490, citation: 'Derived: CFO less Capex (Note 2, p.281)' },
    ],
    seriesByTimeframe: {
      '1D': [
        { label: '09:30', value: 1276.4 }, { label: '10:30', value: 1281.0 }, { label: '11:30', value: 1279.8 },
        { label: '12:30', value: 1286.5 }, { label: '13:30', value: 1289.2 }, { label: '14:30', value: 1291.7 },
        { label: '15:30', value: 1294.5 },
      ],
      '1M': [
        { label: 'W1', value: 1242.0 }, { label: 'W2', value: 1258.6 }, { label: 'W3', value: 1249.4 },
        { label: 'W4', value: 1271.2 }, { label: 'W5', value: 1283.9 }, { label: 'Now', value: 1294.5 },
      ],
      '1Y': [
        { label: 'Q1', value: 1148.0 }, { label: 'Q2', value: 1192.4 }, { label: 'Q3', value: 1234.8 },
        { label: 'Q4', value: 1218.5 }, { label: 'YTD', value: 1265.2 }, { label: 'Now', value: 1294.5 },
      ],
      '5Y': [
        { label: 'FY20', value: 760.0 }, { label: 'FY21', value: 998.0 }, { label: 'FY22', value: 1164.0 },
        { label: 'FY23', value: 1185.0 }, { label: 'FY24', value: 1294.5 },
      ],
    },
  },
  {
    ticker: 'TCS.NS',
    name: 'Tata Consultancy Services Ltd',
    exchange: 'NSE · Ind AS',
    market: 'IN',
    currencySymbol: '₹',
    currencyCode: 'INR',
    unitLabel: 'cr',
    price: 4118.2,
    changePct: 0.88,
    baseRevenue: 240893,
    ebitdaMarginPct: 26.8,
    netDebt: -38940,
    shares: 361.8,
    defaultGrowth: 10.5,
    defaultWacc: 10.2,
    terminalGrowth: 6.5,
    taxRate: 25.4,
    reinvestmentPct: 1.8,
    sourceDoc: 'Consolidated Annual Report FY24 (Simulated Preview)',
    statements: [
      { label: 'Revenue from operations', fy22: 191754, fy23: 225458, fy24: 240893, citation: 'FY24 Annual Report, p.182 — Consolidated P&L', bold: true },
      { label: 'EBITDA', fy22: 53057, fy23: 59259, fy24: 64296, citation: 'FY24 Annual Report, p.182 — Operating Margin', bold: true },
      { label: 'EBIT', fy22: 48453, fy23: 54237, fy24: 59311, citation: 'FY24 Annual Report, p.182 — EBIT Schedule' },
      { label: 'Profit after tax', fy22: 38449, fy23: 42303, fy24: 46099, citation: 'FY24 Annual Report, p.182 — Net Profit', bold: true },
      { label: 'Cash from operations', fy22: 39949, fy23: 41965, fy24: 44338, citation: 'FY24 Annual Report, p.186 — Cash Flows' },
      { label: 'Free cash flow', fy22: 36954, fy23: 38865, fy24: 41688, citation: 'Derived: CFO less Capex (Note 14, p.214)' },
    ],
    seriesByTimeframe: {
      '1D': [
        { label: '09:30', value: 4082.0 }, { label: '10:30', value: 4091.5 }, { label: '11:30', value: 4089.0 },
        { label: '12:30', value: 4102.3 }, { label: '13:30', value: 4110.8 }, { label: '14:30', value: 4109.2 },
        { label: '15:30', value: 4118.2 },
      ],
      '1M': [
        { label: 'W1', value: 3984.0 }, { label: 'W2', value: 4012.5 }, { label: 'W3', value: 4035.8 },
        { label: 'W4', value: 4061.0 }, { label: 'W5', value: 4090.4 }, { label: 'Now', value: 4118.2 },
      ],
      '1Y': [
        { label: 'Q1', value: 3620.0 }, { label: 'Q2', value: 3788.0 }, { label: 'Q3', value: 3915.0 },
        { label: 'Q4', value: 3892.0 }, { label: 'YTD', value: 4045.0 }, { label: 'Now', value: 4118.2 },
      ],
      '5Y': [
        { label: 'FY20', value: 2150.0 }, { label: 'FY21', value: 3177.0 }, { label: 'FY22', value: 3560.0 },
        { label: 'FY23', value: 3824.0 }, { label: 'FY24', value: 4118.2 },
      ],
    },
  },
  {
    ticker: 'AAPL',
    name: 'Apple Inc.',
    exchange: 'NASDAQ · US GAAP',
    market: 'US',
    currencySymbol: '$',
    currencyCode: 'USD',
    unitLabel: 'M',
    price: 229.4,
    changePct: 1.15,
    baseRevenue: 391035,
    ebitdaMarginPct: 34.4,
    netDebt: 49100,
    shares: 15204,
    defaultGrowth: 9.0,
    defaultWacc: 8.2,
    terminalGrowth: 4.2,
    taxRate: 16.5,
    reinvestmentPct: 2.0,
    sourceDoc: 'SEC Form 10-K FY24 (Simulated Preview)',
    statements: [
      { label: 'Total net sales', fy22: 394328, fy23: 383285, fy24: 391035, citation: 'FY24 10-K, Item 8, p.29 — Operations', bold: true },
      { label: 'EBITDA', fy22: 130541, fy23: 125820, fy24: 134661, citation: 'FY24 10-K, Item 8, p.29 — Op Income + D&A', bold: true },
      { label: 'Operating income (EBIT)', fy22: 119437, fy23: 114301, fy24: 123216, citation: 'FY24 10-K, Item 8, p.29 — Operating Income' },
      { label: 'Net income', fy22: 99803, fy23: 96995, fy24: 93736, citation: 'FY24 10-K, Item 8, p.29 — Bottom Line', bold: true },
      { label: 'Operating cash flow', fy22: 122151, fy23: 110543, fy24: 118254, citation: 'FY24 10-K, Item 8, p.33 — Cash Flows' },
      { label: 'Free cash flow', fy22: 111443, fy23: 99584, fy24: 108807, citation: 'Derived: CFO less Payments for PPE (p.33)' },
    ],
    seriesByTimeframe: {
      '1D': [
        { label: '09:30', value: 226.8 }, { label: '10:30', value: 227.4 }, { label: '11:30', value: 227.1 },
        { label: '12:30', value: 228.0 }, { label: '13:30', value: 228.6 }, { label: '14:30', value: 228.9 },
        { label: '15:30', value: 229.4 },
      ],
      '1M': [
        { label: 'W1', value: 221.3 }, { label: 'W2', value: 223.8 }, { label: 'W3', value: 224.2 },
        { label: 'W4', value: 226.1 }, { label: 'W5', value: 228.0 }, { label: 'Now', value: 229.4 },
      ],
      '1Y': [
        { label: 'Q1', value: 185.6 }, { label: 'Q2', value: 196.2 }, { label: 'Q3', value: 214.4 },
        { label: 'Q4', value: 221.8 }, { label: 'YTD', value: 225.0 }, { label: 'Now', value: 229.4 },
      ],
      '5Y': [
        { label: 'FY20', value: 115.8 }, { label: 'FY21', value: 146.9 }, { label: 'FY22', value: 151.2 },
        { label: 'FY23', value: 178.4 }, { label: 'FY24', value: 229.4 },
      ],
    },
  },
  {
    ticker: 'NVDA',
    name: 'NVIDIA Corporation',
    exchange: 'NASDAQ · US GAAP',
    market: 'US',
    currencySymbol: '$',
    currencyCode: 'USD',
    unitLabel: 'M',
    price: 138.6,
    changePct: 2.34,
    baseRevenue: 113269,
    ebitdaMarginPct: 62.5,
    netDebt: -28400,
    shares: 24530,
    defaultGrowth: 24.0,
    defaultWacc: 9.8,
    terminalGrowth: 5.5,
    taxRate: 15.0,
    reinvestmentPct: 3.0,
    sourceDoc: 'SEC Form 10-K / Q3 Update (Simulated Preview)',
    statements: [
      { label: 'Total revenue', fy22: 26914, fy23: 26974, fy24: 60922, citation: 'FY24 10-K, Item 8, p.51 — Operations', bold: true },
      { label: 'EBITDA', fy22: 11215, fy23: 5768, fy24: 34480, citation: 'FY24 10-K, Item 8, p.51 — Op Income + D&A', bold: true },
      { label: 'Operating income (EBIT)', fy22: 10041, fy23: 4224, fy24: 32972, citation: 'FY24 10-K, Item 8, p.51 — Operating Income' },
      { label: 'Net income', fy22: 9752, fy23: 4368, fy24: 29760, citation: 'FY24 10-K, Item 8, p.51 — Bottom Line', bold: true },
      { label: 'Operating cash flow', fy22: 9108, fy23: 5641, fy24: 28090, citation: 'FY24 10-K, Item 8, p.55 — Cash Flows' },
      { label: 'Free cash flow', fy22: 8132, fy23: 3808, fy24: 27021, citation: 'Derived: CFO less Capex (p.55)' },
    ],
    seriesByTimeframe: {
      '1D': [
        { label: '09:30', value: 135.4 }, { label: '10:30', value: 136.2 }, { label: '11:30', value: 135.9 },
        { label: '12:30', value: 137.1 }, { label: '13:30', value: 137.8 }, { label: '14:30', value: 138.1 },
        { label: '15:30', value: 138.6 },
      ],
      '1M': [
        { label: 'W1', value: 128.4 }, { label: 'W2', value: 131.0 }, { label: 'W3', value: 130.2 },
        { label: 'W4', value: 134.5 }, { label: 'W5', value: 136.9 }, { label: 'Now', value: 138.6 },
      ],
      '1Y': [
        { label: 'Q1', value: 79.5 }, { label: 'Q2', value: 103.8 }, { label: 'Q3', value: 118.6 },
        { label: 'Q4', value: 129.4 }, { label: 'YTD', value: 134.2 }, { label: 'Now', value: 138.6 },
      ],
      '5Y': [
        { label: 'FY20', value: 13.0 }, { label: 'FY21', value: 21.2 }, { label: 'FY22', value: 26.8 },
        { label: 'FY23', value: 49.5 }, { label: 'FY24', value: 138.6 },
      ],
    },
  },
];

export const TICKER_TAPE_ITEMS = [
  { ticker: 'RELIANCE.NS', price: '₹1,294.50', delta: '+1.42%', up: true, market: 'IN' as PreviewMarket },
  { ticker: 'TCS.NS', price: '₹4,118.20', delta: '+0.88%', up: true, market: 'IN' as PreviewMarket },
  { ticker: 'INFY.NS', price: '₹1,912.60', delta: '-0.34%', up: false, market: 'IN' as PreviewMarket },
  { ticker: 'HDFCBANK.NS', price: '₹1,784.10', delta: '+0.61%', up: true, market: 'IN' as PreviewMarket },
  { ticker: 'AAPL', price: '$229.40', delta: '+1.15%', up: true, market: 'US' as PreviewMarket },
  { ticker: 'NVDA', price: '$138.60', delta: '+2.34%', up: true, market: 'US' as PreviewMarket },
  { ticker: 'MSFT', price: '$442.85', delta: '+0.74%', up: true, market: 'US' as PreviewMarket },
  { ticker: 'GOOG', price: '$191.20', delta: '-0.18%', up: false, market: 'US' as PreviewMarket },
];

export interface CrossBorderPeerRow {
  ticker: string;
  company: string;
  market: PreviewMarket;
  revenueInrCr: number;
  evEbitda: number;
  peRatio: number;
  roePct: number;
}

export const CROSS_BORDER_PEERS: CrossBorderPeerRow[] = [
  { ticker: 'TCS.NS', company: 'Tata Consultancy Services', market: 'IN', revenueInrCr: 240893, evEbitda: 22.8, peRatio: 32.1, roePct: 51.4 },
  { ticker: 'INFY.NS', company: 'Infosys Limited', market: 'IN', revenueInrCr: 153670, evEbitda: 19.6, peRatio: 29.4, roePct: 31.8 },
  { ticker: 'MSFT', company: 'Microsoft Corporation', market: 'US', revenueInrCr: 2108032, evEbitda: 24.5, peRatio: 35.8, roePct: 36.2 },
  { ticker: 'AAPL', company: 'Apple Inc.', market: 'US', revenueInrCr: 3362901, evEbitda: 26.2, peRatio: 34.4, roePct: 147.2 },
];

export interface PreviewDcfResult {
  enterpriseValue: number;
  equityValue: number;
  impliedPrice: number;
  upsidePct: number;
  pvExplicit: number;
  pvTerminal: number;
  projectedFcffs: number[];
}

export function computePreviewDcf(
  security: PreviewSecurity,
  growthPct: number,
  waccPct: number,
): PreviewDcfResult {
  const safeWacc = Math.max(waccPct, security.terminalGrowth + 1.0) / 100;
  const g = growthPct / 100;
  const tg = security.terminalGrowth / 100;
  const margin = security.ebitdaMarginPct / 100;
  const tax = security.taxRate / 100;
  const reinvest = security.reinvestmentPct / 100;

  let rev = security.baseRevenue;
  let pvExplicit = 0;
  const projectedFcffs: number[] = [];

  for (let yr = 1; yr <= 5; yr++) {
    rev = rev * (1 + g);
    const ebitda = rev * margin;
    const nopat = ebitda * (1 - tax);
    const fcff = Math.max(0, nopat - rev * reinvest);
    projectedFcffs.push(fcff);
    pvExplicit += fcff / Math.pow(1 + safeWacc, yr);
  }

  const lastFcff = projectedFcffs[projectedFcffs.length - 1] ?? 0;
  const terminalValue = (lastFcff * (1 + tg)) / Math.max(0.01, safeWacc - tg);
  const pvTerminal = terminalValue / Math.pow(1 + safeWacc, 5);
  const enterpriseValue = pvExplicit + pvTerminal;
  const equityValue = Math.max(0, enterpriseValue - security.netDebt);
  const impliedPrice = security.shares > 0 ? equityValue / security.shares : 0;
  const upsidePct = security.price > 0 ? ((impliedPrice - security.price) / security.price) * 100 : 0;

  return {
    enterpriseValue,
    equityValue,
    impliedPrice,
    upsidePct,
    pvExplicit,
    pvTerminal,
    projectedFcffs,
  };
}

export function formatConvertedRevenue(
  revenueInrCr: number,
  targetCurrency: 'INR' | 'USD',
  usdInrRate: number,
): string {
  const safeRate = Math.max(40, usdInrRate);
  if (targetCurrency === 'INR') {
    return `₹${Math.round(revenueInrCr).toLocaleString('en-IN')} cr`;
  }
  const usdMillions = (revenueInrCr * 10) / safeRate;
  if (usdMillions >= 1000) {
    return `$${(usdMillions / 1000).toFixed(1)}B`;
  }
  return `$${Math.round(usdMillions).toLocaleString('en-US')}M`;
}
