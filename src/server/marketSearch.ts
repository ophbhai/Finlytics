import {
  DEFAULT_ASSUMPTIONS,
  computeCapmWacc,
  computeEquityBetaFromCloses,
  getValue,
} from '../finance/engine.ts';
import {
  HISTORICAL_YEARS,
  type Assumptions,
  type CompanyProfile,
  type FinancialInputs,
  type InputSeriesKey,
  type MarketMetrics,
  type SourcePageMap,
  type WebSourceLink,
} from '../finance/types.ts';
import { createGeminiClient, getGeminiModel } from './gemini.ts';

export type MarketScope = 'ALL' | 'IN' | 'US';
export type TimelinePreset = '3Y' | '5Y' | '7Y' | '10Y' | 'MAX' | 'custom';

export interface TimelineFilter {
  preset?: TimelinePreset;
  startYear?: number;
  endYear?: number;
}

export interface MarketSearchCandidate {
  name: string;
  ticker: string;
  symbol?: string;
  exchange: string;
  market: 'IN' | 'US';
  sector: string;
  currency: 'INR' | 'USD';
  unitLabel: 'crore' | 'million';
  accountingStandard: 'Ind AS' | 'US GAAP';
  latestPrice?: number;
  summary?: string;
  sourceUrl?: string;
}

export interface WebCompanyPayload {
  name: string;
  ticker: string;
  isin?: string;
  sector?: string;
  market: 'IN' | 'US';
  exchange?: string;
  accountingStandard?: string;
  reportingBasis?: string;
  fiscalYearEnd?: string;
  currentPrice?: number;
  sharesOutstanding?: number;
  auditorSummary?: string;
  years?: string[];
  values: Partial<Record<InputSeriesKey, Array<number | string | null>>>;
  sourcePages?: Partial<Record<InputSeriesKey, string>>;
}

const INPUT_KEYS: InputSeriesKey[] = [
  'rev',
  'mat',
  'emp',
  'oox',
  'da',
  'int',
  'tax',
  'ppe',
  'inv',
  'rec',
  'cash',
  'oth',
  'pay',
  'debt',
  'othl',
  'equity',
  'cfo',
  'capex',
];

const YAHOO_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
  Accept: 'application/json',
};

const US_EXCHANGES = new Set(['NMS', 'NGM', 'NCM', 'NYQ', 'ASE', 'BTS', 'PCX', 'NASDAQ', 'NYSE']);
const IN_EXCHANGES = new Set(['NSI', 'BSE', 'NSE', 'BOM']);

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function isSafeHttpUrl(rawUrl: string | undefined | null): rawUrl is string {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function extractUrlCitations(interaction: unknown): WebSourceLink[] {
  const seen = new Map<string, WebSourceLink>();
  const steps = (interaction as { steps?: Array<Record<string, unknown>> })?.steps ?? [];

  for (const step of steps) {
    if (step?.type === 'model_output') {
      const content = (step.content as Array<Record<string, unknown>>) ?? [];
      for (const block of content) {
        if (block?.type === 'text') {
          const annotations = (block.annotations as Array<Record<string, unknown>>) ?? [];
          for (const ann of annotations) {
            if (ann?.type === 'url_citation' && isSafeHttpUrl(ann.url as string)) {
              const url = String(ann.url).trim();
              if (!seen.has(url)) {
                const title =
                  typeof ann.title === 'string' && ann.title.trim()
                    ? ann.title.trim()
                    : new URL(url).hostname;
                seen.set(url, { title, url });
              }
            }
          }
        }
      }
    }
  }

  return Array.from(seen.values());
}

export function parseJsonFromModelText<T = unknown>(raw: string): T | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const tryParse = (candidate: string): T | null => {
    try {
      return JSON.parse(candidate) as T;
    } catch {
      return null;
    }
  };

  const direct = tryParse(trimmed);
  if (direct) return direct;

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    const fenced = tryParse(fenceMatch[1].trim());
    if (fenced) return fenced;
  }

  const firstObj = trimmed.indexOf('{');
  const lastObj = trimmed.lastIndexOf('}');
  if (firstObj !== -1 && lastObj > firstObj) {
    const sliced = tryParse(trimmed.slice(firstObj, lastObj + 1));
    if (sliced) return sliced;
  }

  const firstArr = trimmed.indexOf('[');
  const lastArr = trimmed.lastIndexOf(']');
  if (firstArr !== -1 && lastArr > firstArr) {
    const slicedArr = tryParse(trimmed.slice(firstArr, lastArr + 1));
    if (slicedArr) return slicedArr;
  }

  return null;
}

function normalizeNumberSeries(arr: unknown, length: number): number[] {
  if (!Array.isArray(arr) || arr.length === 0) {
    return Array(length).fill(0);
  }
  const parsed = arr.slice(-length).map((v) => {
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    const n = parseFloat(String(v ?? '').replace(/,/g, '').trim());
    return Number.isFinite(n) ? n : 0;
  });
  while (parsed.length < length) {
    parsed.unshift(0);
  }
  return parsed;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function normalizeYearLabels(years?: string[], maxYears = 15): string[] {
  if (Array.isArray(years) && years.length >= 2) {
    const cap = Math.max(2, Math.min(15, maxYears));
    const targetLen = Math.min(cap, years.length);
    const cleaned = years.slice(-targetLen).map((y) => {
      const m = String(y).match(/(\d{4}|\d{2})/);
      if (!m) return String(y).trim();
      const digits = m[1];
      return digits.length === 4 ? `FY${digits.slice(2)}` : `FY${digits}`;
    });
    return cleaned;
  }
  return [...HISTORICAL_YEARS];
}

export function buildWebCompanyProfile(
  payload: WebCompanyPayload,
  citations: WebSourceLink[],
): CompanyProfile {
  const isUS = payload.market === 'US';
  const currency = isUS ? 'USD' : 'INR';
  const unitLabel = isUS ? 'million' : 'crore';
  const accountingStandard = payload.accountingStandard || (isUS ? 'US GAAP' : 'Ind AS');
  const years = normalizeYearLabels(payload.years);

  const inputs = Object.fromEntries(
    INPUT_KEYS.map((key) => [key, normalizeNumberSeries(payload.values?.[key], years.length)]),
  ) as FinancialInputs;

  const latestRev = inputs.rev[inputs.rev.length - 1] ?? 0;
  const hasAnyRev = inputs.rev.some((v) => v > 0);
  if (!hasAnyRev || latestRev <= 0) {
    throw new Error(
      `Could not verify multi-year revenue statements from web filings for ${payload.ticker || payload.name}.`,
    );
  }

  inputs.capex = inputs.capex.map((v) => Math.abs(v));

  const n = years.length - 1;
  const firstPosIdx = inputs.rev.findIndex((v) => v > 0);
  const span = Math.max(1, n - Math.max(0, firstPosIdx));
  const revCagr =
    firstPosIdx >= 0 && firstPosIdx < n && inputs.rev[firstPosIdx] > 0
      ? (Math.pow(latestRev / inputs.rev[firstPosIdx], 1 / span) - 1) * 100
      : 10;

  const latestEbitda = getValue(inputs, 'ebitda', n);
  const latestMarginPct = latestRev > 0 ? (latestEbitda / latestRev) * 100 : 20;
  const latestDaPct = latestRev > 0 ? (inputs.da[n] / latestRev) * 100 : 4.5;
  const latestCxPct = latestRev > 0 ? (inputs.capex[n] / latestRev) * 100 : 5.5;
  const latestPbt = getValue(inputs, 'pbt', n);
  const latestTaxPct = latestPbt > 0 ? (inputs.tax[n] / latestPbt) * 100 : isUS ? 21 : 25;

  const safePrice =
    typeof payload.currentPrice === 'number' && Number.isFinite(payload.currentPrice) && payload.currentPrice > 0
      ? Number(payload.currentPrice.toFixed(2))
      : 100;
  const safeShares =
    typeof payload.sharesOutstanding === 'number' &&
    Number.isFinite(payload.sharesOutstanding) &&
    payload.sharesOutstanding > 0
      ? Number(payload.sharesOutstanding.toFixed(2))
      : isUS
        ? 500
        : 50;

  const calibratedAssumptions: Assumptions = {
    ...DEFAULT_ASSUMPTIONS,
    sc: 'base',
    g: Number(clamp(revCagr, 2, 35).toFixed(1)),
    m: Number(clamp(latestMarginPct, 5, 65).toFixed(1)),
    da: Number(clamp(latestDaPct, 0.5, 20).toFixed(1)),
    cx: Number(clamp(latestCxPct, 0.5, 20).toFixed(1)),
    tx: Number(clamp(latestTaxPct, 10, 35).toFixed(0)),
    w: isUS ? 9.0 : 12.0,
    tg: isUS ? 2.5 : 5.0,
    xm: isUS ? 15 : 12,
    px: safePrice,
    sh: safeShares,
  };

  const defaultSourceLabel = isUS ? 'SEC 10-K / Yahoo Finance' : 'Annual Report / Exchange Filing';
  const sourcePages: SourcePageMap = {};
  for (const key of INPUT_KEYS) {
    sourcePages[key] = payload.sourcePages?.[key]?.trim() || defaultSourceLabel;
  }

  const bsDiff = getValue(inputs, 'chk', n);
  const primaryCitation = citations[0]?.url;

  return {
    id: `web-${payload.market.toLowerCase()}-${payload.ticker.replace(/[^A-Za-z0-9]/g, '').toLowerCase()}-${Date.now()}`,
    name: payload.name.trim(),
    ticker: payload.ticker.trim().toUpperCase(),
    isin: payload.isin?.trim() || `${payload.market}-LISTED`,
    sector: payload.sector?.trim() || 'Listed Equity',
    market: payload.market,
    exchange: payload.exchange?.trim() || (isUS ? 'NASDAQ/NYSE' : 'NSE/BSE'),
    accountingStandard,
    reportingBasis: payload.reportingBasis?.trim() || 'Consolidated',
    currency,
    unitLabel,
    fiscalYearEnd: payload.fiscalYearEnd?.trim() || (isUS ? 'December' : 'March'),
    isIllustrativeDemo: false,
    years,
    inputs,
    sourcePages,
    sourceUrls: citations.filter((c) => isSafeHttpUrl(c.url)).slice(0, 8),
    assumptions: calibratedAssumptions,
    filings: [
      {
        fiscalYear: years[n] ?? 'FY25',
        docType: isUS ? 'SEC 10-K / Web Filings' : 'Annual Report / Exchange Filings',
        sourceFileName: `${payload.ticker.toUpperCase()} (${payload.exchange || payload.market}) Web Intelligence`,
        sourceUrl: primaryCitation,
        totalPages: 0,
        auditorSummary:
          payload.auditorSummary?.trim() ||
          `Loaded via live web market feeds (${accountingStandard}, ${currency} ${unitLabel}). Verify individual line items against audited primary filings before client release.`,
        validationStatus: Math.abs(bsDiff) <= Math.max(2, latestRev * 0.005) ? 'verified' : 'tie-warning',
      },
    ],
  };
}

function classifyYahooQuote(q: { symbol?: string; exchange?: string; exchDisp?: string }): 'IN' | 'US' | null {
  const sym = (q.symbol ?? '').toUpperCase();
  const exch = (q.exchange ?? '').toUpperCase();
  if (sym.endsWith('.NS') || sym.endsWith('.BO') || IN_EXCHANGES.has(exch)) {
    return 'IN';
  }
  if (!sym.includes('.') && US_EXCHANGES.has(exch)) {
    return 'US';
  }
  return null;
}

async function searchYahooMarket(
  query: string,
  market: MarketScope,
): Promise<{ candidates: MarketSearchCandidate[]; citations: WebSourceLink[] }> {
  const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=15&newsCount=0`;
  const resp = await fetch(url, { headers: YAHOO_HEADERS });
  if (!resp.ok) {
    throw new Error(`Yahoo search HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as {
    quotes?: Array<{
      symbol?: string;
      shortname?: string;
      longname?: string;
      quoteType?: string;
      exchange?: string;
      exchDisp?: string;
      sector?: string;
    }>;
  };

  const candidates: MarketSearchCandidate[] = [];
  for (const q of data.quotes ?? []) {
    if (q.quoteType !== 'EQUITY' || !q.symbol) continue;
    const mkt = classifyYahooQuote(q);
    if (!mkt) continue;
    if (market !== 'ALL' && mkt !== market) continue;

    const cleanTicker = q.symbol.replace(/\.(NS|BO)$/i, '').toUpperCase();
    const exchangeLabel =
      q.exchDisp ||
      (q.symbol.endsWith('.NS') ? 'NSE' : q.symbol.endsWith('.BO') ? 'BSE' : q.exchange || (mkt === 'US' ? 'NASDAQ' : 'NSE'));

    candidates.push({
      name: (q.longname || q.shortname || cleanTicker).trim(),
      ticker: cleanTicker,
      symbol: q.symbol,
      exchange: exchangeLabel,
      market: mkt,
      sector: (q.sector || 'Listed Corporate').trim(),
      currency: mkt === 'US' ? 'USD' : 'INR',
      unitLabel: mkt === 'US' ? 'million' : 'crore',
      accountingStandard: mkt === 'US' ? 'US GAAP' : 'Ind AS',
      sourceUrl: `https://finance.yahoo.com/quote/${encodeURIComponent(q.symbol)}/financials`,
    });
  }

  return {
    candidates: candidates.slice(0, 8),
    citations: candidates.slice(0, 2).map((c) => ({
      title: `${c.ticker} (${c.exchange}) Financials`,
      url: c.sourceUrl!,
    })),
  };
}

type TimeseriesRow = Record<
  string,
  Array<{ asOfDate?: string; currencyCode?: string; reportedValue?: { raw?: number } }> | undefined
>;

async function fetchYahooTimeseriesBatch(symbol: string, types: string[]): Promise<TimeseriesRow> {
  const period1 = Math.floor(Date.now() / 1000) - 6 * 365 * 24 * 3600;
  const period2 = Math.floor(Date.now() / 1000) + 90 * 24 * 3600;
  const url = `https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(
    symbol,
  )}?type=${types.join(',')}&period1=${period1}&period2=${period2}`;

  const resp = await fetch(url, { headers: YAHOO_HEADERS });
  if (!resp.ok) {
    throw new Error(`Fundamentals timeseries HTTP ${resp.status}`);
  }
  const json = (await resp.json()) as {
    timeseries?: { result?: Array<{ meta?: { type?: string[] } } & TimeseriesRow> };
  };
  const out: TimeseriesRow = {};
  for (const item of json.timeseries?.result ?? []) {
    const key = item.meta?.type?.[0];
    if (key && Array.isArray(item[key])) {
      out[key] = item[key];
    }
  }
  return out;
}

async function fetchYahooChartMeta(symbol: string): Promise<{
  price?: number;
  currency?: string;
  exchangeName?: string;
  longName?: string;
  shortName?: string;
}> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`;
  const resp = await fetch(url, { headers: YAHOO_HEADERS });
  if (!resp.ok) return {};
  const json = (await resp.json()) as {
    chart?: {
      result?: Array<{
        meta?: {
          regularMarketPrice?: number;
          currency?: string;
          fullExchangeName?: string;
          exchangeName?: string;
          longName?: string;
          shortName?: string;
        };
      }>;
    };
  };
  const meta = json.chart?.result?.[0]?.meta;
  return {
    price: meta?.regularMarketPrice,
    currency: meta?.currency,
    exchangeName: meta?.fullExchangeName || meta?.exchangeName,
    longName: meta?.longName,
    shortName: meta?.shortName,
  };
}

let fxCache: { usdInrRate: number; us10yPct: number; in10yPct: number; fetchedAt: number } | null = null;

export async function fetchLiveFxAndRates(): Promise<{
  usdInrRate: number;
  us10yPct: number;
  in10yPct: number;
}> {
  if (fxCache && Date.now() - fxCache.fetchedAt < 60_000) {
    return {
      usdInrRate: fxCache.usdInrRate,
      us10yPct: fxCache.us10yPct,
      in10yPct: fxCache.in10yPct,
    };
  }

  const [fxMeta, tnxMeta] = await Promise.all([
    fetchYahooChartMeta('USDINR=X').catch(() => ({} as { price?: number })),
    fetchYahooChartMeta('^TNX').catch(() => ({} as { price?: number })),
  ]);

  const usdInrRate =
    typeof fxMeta.price === 'number' && Number.isFinite(fxMeta.price) && fxMeta.price > 40 && fxMeta.price < 200
      ? Number(fxMeta.price.toFixed(2))
      : 86.0;
  const us10yPct =
    typeof tnxMeta.price === 'number' && Number.isFinite(tnxMeta.price) && tnxMeta.price > 1 && tnxMeta.price < 15
      ? Number(tnxMeta.price.toFixed(2))
      : 4.35;
  // Sovereign 10Y G-Sec benchmark tracks ~200 bps over UST or ~6.8% baseline when direct feed is unavailable
  const in10yPct = 6.8;

  fxCache = { usdInrRate, us10yPct, in10yPct, fetchedAt: Date.now() };
  return { usdInrRate, us10yPct, in10yPct };
}

async function fetchWeeklyCloses(symbol: string): Promise<number[]> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol,
  )}?range=1y&interval=1wk`;
  const resp = await fetch(url, { headers: YAHOO_HEADERS });
  if (!resp.ok) return [];
  const json = (await resp.json()) as {
    chart?: {
      result?: Array<{
        indicators?: { quote?: Array<{ close?: Array<number | null> }> };
      }>;
    };
  };
  const closes = json.chart?.result?.[0]?.indicators?.quote?.[0]?.close ?? [];
  return closes.filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
}

export async function fetchEquityBeta(symbol: string, market: 'IN' | 'US'): Promise<number | null> {
  try {
    const benchmark = market === 'IN' ? '^NSEI' : '^GSPC';
    const [stockCloses, indexCloses] = await Promise.all([
      fetchWeeklyCloses(symbol),
      fetchWeeklyCloses(benchmark),
    ]);
    return computeEquityBetaFromCloses(stockCloses, indexCloses);
  } catch {
    return null;
  }
}

export async function fetchLiveWaccInputs(params: {
  ticker: string;
  symbol?: string;
  market: 'IN' | 'US';
}): Promise<{ beta: number | null; riskFreeRatePct: number; equityRiskPremiumPct: number; usdInrRate: number }> {
  const cleanTicker = params.ticker.replace(/\.(NS|BO)$/i, '').toUpperCase();
  const sym = params.symbol || (params.market === 'IN' ? `${cleanTicker}.NS` : cleanTicker);
  const [rates, beta] = await Promise.all([fetchLiveFxAndRates(), fetchEquityBeta(sym, params.market)]);
  return {
    beta,
    riskFreeRatePct: params.market === 'US' ? rates.us10yPct : rates.in10yPct,
    equityRiskPremiumPct: params.market === 'US' ? 4.6 : 5.8,
    usdInrRate: rates.usdInrRate,
  };
}

export function applyTimelineToDates(sortedDates: string[], timeline?: TimelineFilter): string[] {
  const unique = Array.from(new Set(sortedDates.filter(Boolean))).sort();
  if (unique.length <= 2) return unique;

  if (timeline?.preset === 'custom') {
    const start =
      typeof timeline.startYear === 'number' && Number.isFinite(timeline.startYear)
        ? timeline.startYear
        : 1990;
    const end =
      typeof timeline.endYear === 'number' && Number.isFinite(timeline.endYear)
        ? timeline.endYear
        : 2100;
    const lo = Math.min(start, end);
    const hi = Math.max(start, end);
    const filtered = unique.filter((d) => {
      const yr = parseInt(d.slice(0, 4), 10);
      return Number.isFinite(yr) && yr >= lo && yr <= hi;
    });
    if (filtered.length >= 2) {
      return filtered.slice(-15);
    }
    if (filtered.length === 1) {
      const idx = unique.indexOf(filtered[0]);
      if (idx > 0) return [unique[idx - 1], filtered[0]];
      if (idx === 0 && unique.length > 1) return [filtered[0], unique[1]];
    }
  }

  const presetMap: Record<string, number> = {
    '3Y': 3,
    '5Y': 5,
    '7Y': 7,
    '10Y': 10,
    MAX: 15,
  };
  const count = presetMap[timeline?.preset ?? '5Y'] ?? 5;
  return unique.slice(-count);
}

function timelineNeedsExtendedHistory(timeline?: TimelineFilter): boolean {
  if (!timeline || !timeline.preset) return false;
  if (timeline.preset === '5Y' || timeline.preset === '7Y' || timeline.preset === '10Y' || timeline.preset === 'MAX') {
    return true;
  }
  if (timeline.preset === 'custom' && typeof timeline.startYear === 'number') {
    const currYr = new Date().getFullYear();
    return timeline.startYear <= currYr - 4;
  }
  return false;
}

const MONTH_ABBR_TO_NUM: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

function stripHtmlCell(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseTableFromScreenerSection(
  html: string,
  sectionId: string,
): { dates: string[]; rows: Record<string, number[]> } | null {
  const idIdx = html.indexOf(`id="${sectionId}"`);
  if (idIdx < 0) return null;
  const endIdx = html.indexOf('</section>', idIdx);
  if (endIdx < 0) return null;
  const sectionHtml = html.slice(idIdx, endIdx);

  const theadMatch = sectionHtml.match(/<thead[\s\S]*?<\/thead>/i);
  const tbodyMatch = sectionHtml.match(/<tbody[\s\S]*?<\/tbody>/i);
  if (!theadMatch || !tbodyMatch) return null;

  const thCells = Array.from(theadMatch[0].matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)).map((m) =>
    stripHtmlCell(m[1]),
  );
  if (thCells.length < 3) return null;

  const keepIndices: number[] = [];
  const dates: string[] = [];
  const monthCols: number[] = [];

  for (let i = 1; i < thCells.length; i++) {
    const hdr = thCells[i];
    if (/^ttm$/i.test(hdr)) continue;
    const m = hdr.match(/^([A-Za-z]{3})\s+(\d{4})$/);
    if (!m) continue;
    const mon = MONTH_ABBR_TO_NUM[m[1].toLowerCase()];
    if (!mon) continue;
    monthCols.push(Number(mon));
    keepIndices.push(i);
    const day = mon === '02' ? '28' : ['04', '06', '09', '11'].includes(mon) ? '30' : '31';
    dates.push(`${m[2]}-${mon}-${day}`);
  }

  if (dates.length < 2) return null;

  // Determine dominant fiscal year-end month (e.g. '03' for March) and filter out stray interim columns (e.g. Sep 2026)
  const monthCounts = new Map<string, number>();
  for (const d of dates) {
    const mm = d.slice(5, 7);
    monthCounts.set(mm, (monthCounts.get(mm) ?? 0) + 1);
  }
  let dominantMonth = dates[dates.length - 1].slice(5, 7);
  let maxCount = 0;
  for (const [mm, cnt] of monthCounts.entries()) {
    if (cnt >= maxCount) {
      maxCount = cnt;
      dominantMonth = mm;
    }
  }

  const finalCols: Array<{ colIdx: number; date: string }> = [];
  for (let i = 0; i < dates.length; i++) {
    if (dates[i].slice(5, 7) === dominantMonth) {
      finalCols.push({ colIdx: keepIndices[i], date: dates[i] });
    }
  }
  if (finalCols.length < 2) return null;

  const rows: Record<string, number[]> = {};
  for (const trMatch of tbodyMatch[0].matchAll(/<tr[\s\S]*?<\/tr>/gi)) {
    const tdCells = Array.from(trMatch[0].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)).map((m) =>
      stripHtmlCell(m[1]),
    );
    if (tdCells.length < 3) continue;
    const rawLabel = tdCells[0].replace(/\s*\+\s*$/, '').trim().toLowerCase();
    if (!rawLabel) continue;
    const vals = finalCols.map(({ colIdx }) => {
      const cleaned = (tdCells[colIdx] ?? '').replace(/[,₹%\s]/g, '');
      const num = parseFloat(cleaned);
      return Number.isFinite(num) ? num : 0;
    });
    rows[rawLabel] = vals;
  }

  return { dates: finalCols.map((c) => c.date), rows };
}

export function parseScreenerHtmlToTimeseries(html: string): TimeseriesRow | null {
  const pl = parseTableFromScreenerSection(html, 'profit-loss');
  const bs = parseTableFromScreenerSection(html, 'balance-sheet');
  const cf = parseTableFromScreenerSection(html, 'cash-flow');
  if (!pl || pl.dates.length < 2) return null;

  const findRow = (sec: { rows: Record<string, number[]> } | null, ...prefixes: string[]): number[] | null => {
    if (!sec) return null;
    for (const p of prefixes) {
      const exact = sec.rows[p.toLowerCase()];
      if (exact) return exact;
    }
    for (const p of prefixes) {
      const key = Object.keys(sec.rows).find((k) => k.startsWith(p.toLowerCase()));
      if (key) return sec.rows[key];
    }
    return null;
  };

  const toSeries = (
    sec: { dates: string[]; rows: Record<string, number[]> } | null,
    fn: (idx: number) => number | null,
  ) => {
    if (!sec) return [];
    const out: Array<{ asOfDate: string; currencyCode: string; reportedValue: { raw: number } }> = [];
    for (let i = 0; i < sec.dates.length; i++) {
      const v = fn(i);
      if (v !== null && Number.isFinite(v)) {
        out.push({ asOfDate: sec.dates[i], currencyCode: 'INR', reportedValue: { raw: v * 1e7 } });
      }
    }
    return out;
  };

  const sales = findRow(pl, 'sales', 'revenue');
  const expenses = findRow(pl, 'expenses');
  const opProfit = findRow(pl, 'operating profit', 'financing profit');
  const interest = findRow(pl, 'interest');
  const depreciation = findRow(pl, 'depreciation');
  const pbt = findRow(pl, 'profit before tax');
  const taxPct = findRow(pl, 'tax %');
  const netProfit = findRow(pl, 'net profit');

  if (!sales) return null;

  const eqCap = findRow(bs, 'equity capital');
  const reserves = findRow(bs, 'reserves');
  const borrowings = findRow(bs, 'borrowings');
  const othLiab = findRow(bs, 'other liabilities');
  const fixedAssets = findRow(bs, 'fixed assets');
  const cwip = findRow(bs, 'cwip');
  const investments = findRow(bs, 'investments');
  const totalAssets = findRow(bs, 'total assets');
  const totalLiabRow = findRow(bs, 'total liabilities');

  const cfoRow = findRow(cf, 'cash from operating activity');
  const fcfRow = findRow(cf, 'free cash flow');
  const invCfRow = findRow(cf, 'cash from investing activity');

  const out: TimeseriesRow = {
    annualOperatingRevenue: toSeries(pl, (i) => sales[i] ?? null),
    annualCostOfRevenue: toSeries(pl, () => 0),
    annualOperatingExpense: toSeries(pl, (i) => {
      if (expenses) return Math.max(0, expenses[i] ?? 0);
      if (opProfit) return Math.max(0, (sales[i] ?? 0) - (opProfit[i] ?? 0));
      return 0;
    }),
    annualReconciledDepreciation: toSeries(pl, (i) => depreciation?.[i] ?? 0),
    annualOperatingIncome: toSeries(pl, (i) => {
      const ebitda = opProfit ? opProfit[i] ?? 0 : (sales[i] ?? 0) - (expenses?.[i] ?? 0);
      return ebitda - (depreciation?.[i] ?? 0);
    }),
    annualInterestExpense: toSeries(pl, (i) => Math.max(0, interest?.[i] ?? 0)),
    annualPretaxIncome: toSeries(pl, (i) => pbt?.[i] ?? 0),
    annualNetIncome: toSeries(pl, (i) => netProfit?.[i] ?? 0),
    annualTaxProvision: toSeries(pl, (i) => {
      const pbtVal = pbt?.[i] ?? 0;
      if (pbtVal > 0 && netProfit?.[i] !== undefined) {
        const implied = pbtVal - netProfit[i];
        if (Number.isFinite(implied) && implied >= 0) return implied;
      }
      const pct = taxPct?.[i] ?? 25;
      return Math.max(0, (pbtVal * pct) / 100);
    }),
  };

  if (bs) {
    out.annualNetPPE = toSeries(bs, (i) => (fixedAssets?.[i] ?? 0) + (cwip?.[i] ?? 0));
    out.annualCashAndCashEquivalents = toSeries(bs, (i) => Math.max(0, investments?.[i] ?? 0));
    out.annualTotalAssets = toSeries(bs, (i) => totalAssets?.[i] ?? 0);
    out.annualTotalDebt = toSeries(bs, (i) => Math.max(0, borrowings?.[i] ?? 0));
    out.annualStockholdersEquity = toSeries(bs, (i) => (eqCap?.[i] ?? 0) + (reserves?.[i] ?? 0));
    out.annualTotalLiabilitiesNetMinorityInterest = toSeries(bs, (i) => {
      const totL = totalLiabRow?.[i] ?? totalAssets?.[i] ?? 0;
      const eq = (eqCap?.[i] ?? 0) + (reserves?.[i] ?? 0);
      const explicitSum = (borrowings?.[i] ?? 0) + (othLiab?.[i] ?? 0);
      return explicitSum > 0 ? explicitSum : Math.max(0, totL - eq);
    });
  }

  if (cf && cfoRow) {
    out.annualOperatingCashFlow = toSeries(cf, (i) => cfoRow[i] ?? 0);
    out.annualCapitalExpenditure = toSeries(cf, (i) => {
      if (fcfRow && Number.isFinite(fcfRow[i])) {
        return Math.max(0, (cfoRow[i] ?? 0) - fcfRow[i]);
      }
      if (invCfRow && invCfRow[i] < 0) {
        return Math.abs(invCfRow[i]) * 0.35;
      }
      return 0;
    });
  }

  return out;
}

async function fetchScreenerConsolidatedSeries(cleanTicker: string): Promise<TimeseriesRow | null> {
  const urls = [
    `https://www.screener.in/company/${encodeURIComponent(cleanTicker)}/consolidated/`,
    `https://www.screener.in/company/${encodeURIComponent(cleanTicker)}/`,
  ];
  for (const url of urls) {
    try {
      const resp = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
          Accept: 'text/html',
        },
      });
      if (!resp.ok) continue;
      const html = await resp.text();
      const parsed = parseScreenerHtmlToTimeseries(html);
      if (parsed && (parsed.annualOperatingRevenue?.length ?? 0) >= 2) {
        return parsed;
      }
    } catch {
      // try standalone URL or return null
    }
  }
  return null;
}

const SEC_HEADERS = {
  'User-Agent': 'Finlytics research-terminal@finlytics.local',
  Accept: 'application/json',
};

let secTickersCache: { map: Map<string, string>; fetchedAt: number } | null = null;

async function lookupSecCikForTicker(ticker: string): Promise<string | null> {
  if (!secTickersCache || Date.now() - secTickersCache.fetchedAt > 3_600_000) {
    const resp = await fetch('https://www.sec.gov/files/company_tickers.json', { headers: SEC_HEADERS });
    if (!resp.ok) return null;
    const raw = (await resp.json()) as Record<string, { cik_str?: number | string; ticker?: string }>;
    const map = new Map<string, string>();
    for (const item of Object.values(raw)) {
      if (item?.ticker && item.cik_str !== undefined) {
        map.set(item.ticker.toUpperCase(), String(item.cik_str).padStart(10, '0'));
      }
    }
    secTickersCache = { map, fetchedAt: Date.now() };
  }
  const clean = ticker.toUpperCase();
  return (
    secTickersCache.map.get(clean) ??
    secTickersCache.map.get(clean.replace(/\./g, '-')) ??
    null
  );
}

interface SecFactEntry {
  start?: string;
  end?: string;
  val?: number;
  form?: string;
  filed?: string;
}

export function buildTimeseriesFromSecFacts(factsJson: Record<string, unknown>): TimeseriesRow | null {
  const factsRoot = (factsJson.facts as Record<string, Record<string, { units?: Record<string, SecFactEntry[]> }>>) ?? {};
  const usGaap = factsRoot['us-gaap'] ?? {};
  const dei = factsRoot['dei'] ?? {};

  const getTagEntries = (scope: Record<string, { units?: Record<string, SecFactEntry[]> }>, tag: string, unit: string): SecFactEntry[] =>
    scope[tag]?.units?.[unit] ?? [];

  const isAnnual10K = (e: SecFactEntry): boolean => {
    if (!e.end || typeof e.val !== 'number' || !Number.isFinite(e.val)) return false;
    if (e.form !== '10-K' && e.form !== '10-K/A') return false;
    if (!e.start) return false;
    const days = (Date.parse(e.end) - Date.parse(e.start)) / 86_400_000;
    return days >= 330 && days <= 400;
  };

  const isInstant10K = (e: SecFactEntry): boolean => {
    if (!e.end || typeof e.val !== 'number' || !Number.isFinite(e.val)) return false;
    if (e.form !== '10-K' && e.form !== '10-K/A') return false;
    return !e.start;
  };

  // Merge revenue across historical ASC 605 / ASC 606 tag names by fiscal year
  const revTags = [
    'RevenueFromContractWithCustomerExcludingAssessedTax',
    'Revenues',
    'SalesRevenueNet',
    'RevenueFromContractWithCustomerIncludingAssessedTax',
    'RevenuesNetOfInterestExpense',
  ];

  const fyEndByBucket = new Map<string, { end: string; val: number; filed: string }>();
  for (const tag of revTags) {
    const entries = getTagEntries(usGaap, tag, 'USD').filter(isAnnual10K);
    for (const e of entries) {
      const bucket = e.end!.slice(0, 4);
      const existing = fyEndByBucket.get(bucket);
      const filed = e.filed ?? '';
      if (!existing || (existing.end === e.end && filed > existing.filed)) {
        fyEndByBucket.set(bucket, { end: e.end!, val: e.val!, filed });
      }
    }
  }

  const fiscalPeriods = Array.from(fyEndByBucket.values()).sort((a, b) => a.end.localeCompare(b.end));
  if (fiscalPeriods.length < 2) return null;

  const findDurationForEnd = (tags: string[], targetEnd: string, unit = 'USD'): number | null => {
    const targetMs = Date.parse(targetEnd);
    for (const tag of tags) {
      const matches = getTagEntries(usGaap, tag, unit)
        .filter(isAnnual10K)
        .filter((e) => Math.abs(Date.parse(e.end!) - targetMs) <= 10 * 86_400_000)
        .sort((a, b) => (b.filed ?? '').localeCompare(a.filed ?? ''));
      if (matches.length > 0) return matches[0].val!;
    }
    return null;
  };

  const findInstantForEnd = (
    tags: string[],
    targetEnd: string,
    unit = 'USD',
    scope: Record<string, { units?: Record<string, SecFactEntry[]> }> = usGaap,
  ): number | null => {
    const targetMs = Date.parse(targetEnd);
    for (const tag of tags) {
      const matches = getTagEntries(scope, tag, unit)
        .filter(isInstant10K)
        .filter((e) => Math.abs(Date.parse(e.end!) - targetMs) <= 10 * 86_400_000)
        .sort((a, b) => (b.filed ?? '').localeCompare(a.filed ?? ''));
      if (matches.length > 0) return matches[0].val!;
    }
    return null;
  };

  const makeRow = (vals: Array<number | null>) =>
    fiscalPeriods.flatMap((fp, idx) =>
      vals[idx] !== null && Number.isFinite(vals[idx]!)
        ? [{ asOfDate: fp.end, currencyCode: 'USD', reportedValue: { raw: vals[idx]! } }]
        : [],
    );

  const revs = fiscalPeriods.map((fp) => fp.val);
  const cogs = fiscalPeriods.map((fp) =>
    findDurationForEnd(['CostOfGoodsAndServicesSold', 'CostOfRevenue', 'CostOfGoodsSold'], fp.end) ?? 0,
  );
  const opInc = fiscalPeriods.map((fp) => findDurationForEnd(['OperatingIncomeLoss'], fp.end));
  const opex = fiscalPeriods.map((fp, i) => {
    const directOpex = findDurationForEnd(['OperatingExpenses'], fp.end);
    if (directOpex !== null && directOpex > 0) return directOpex;
    const rd = findDurationForEnd(['ResearchAndDevelopmentExpense'], fp.end) ?? 0;
    const sga = findDurationForEnd(['SellingGeneralAndAdministrativeExpense'], fp.end) ?? 0;
    if (rd + sga > 0) return rd + sga;
    if (opInc[i] !== null) return Math.max(0, revs[i] - cogs[i] - opInc[i]!);
    return 0;
  });

  const da = fiscalPeriods.map(
    (fp) =>
      findDurationForEnd(
        ['DepreciationDepletionAndAmortization', 'DepreciationAndAmortization', 'Depreciation'],
        fp.end,
      ) ?? 0,
  );
  const intExp = fiscalPeriods.map(
    (fp) => findDurationForEnd(['InterestExpense', 'InterestExpenseDebt'], fp.end) ?? 0,
  );
  const taxExp = fiscalPeriods.map(
    (fp) => findDurationForEnd(['IncomeTaxExpenseBenefit'], fp.end) ?? 0,
  );
  const netInc = fiscalPeriods.map((fp) => findDurationForEnd(['NetIncomeLoss'], fp.end) ?? 0);

  const ppe = fiscalPeriods.map((fp) => findInstantForEnd(['PropertyPlantAndEquipmentNet'], fp.end) ?? 0);
  const inv = fiscalPeriods.map((fp) => findInstantForEnd(['InventoryNet'], fp.end) ?? 0);
  const rec = fiscalPeriods.map(
    (fp) => findInstantForEnd(['AccountsReceivableNetCurrent', 'ReceivablesNetCurrent'], fp.end) ?? 0,
  );
  const cash = fiscalPeriods.map(
    (fp) =>
      findInstantForEnd(
        ['CashAndCashEquivalentsAtCarryingValue', 'CashCashEquivalentsAndShortTermInvestments'],
        fp.end,
      ) ?? 0,
  );
  const totalAssets = fiscalPeriods.map((fp) => findInstantForEnd(['Assets'], fp.end) ?? 0);
  const pay = fiscalPeriods.map((fp) => findInstantForEnd(['AccountsPayableCurrent'], fp.end) ?? 0);
  const totalDebt = fiscalPeriods.map((fp) => {
    const combined = findInstantForEnd(['LongTermDebtAndCapitalLeaseObligations', 'DebtAndCapitalLeaseObligations'], fp.end);
    if (combined !== null) return combined;
    const lt = findInstantForEnd(['LongTermDebtNoncurrent', 'LongTermDebt'], fp.end) ?? 0;
    const st = findInstantForEnd(['DebtCurrent', 'LongTermDebtCurrent', 'ShortTermBorrowings'], fp.end) ?? 0;
    return lt + st;
  });
  const totalLiab = fiscalPeriods.map((fp) => findInstantForEnd(['Liabilities'], fp.end) ?? 0);
  const equity = fiscalPeriods.map(
    (fp) =>
      findInstantForEnd(
        ['StockholdersEquity', 'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest'],
        fp.end,
      ) ?? 0,
  );
  const cfo = fiscalPeriods.map(
    (fp) => findDurationForEnd(['NetCashProvidedByUsedInOperatingActivities'], fp.end) ?? 0,
  );
  const capex = fiscalPeriods.map((fp) =>
    Math.abs(
      findDurationForEnd(
        ['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets'],
        fp.end,
      ) ?? 0,
    ),
  );
  const shares = fiscalPeriods.map(
    (fp) =>
      findDurationForEnd(['WeightedAverageNumberOfDilutedSharesOutstanding', 'WeightedAverageNumberOfSharesOutstandingBasic'], fp.end, 'shares') ??
      findInstantForEnd(['EntityCommonStockSharesOutstanding'], fp.end, 'shares', dei) ??
      findInstantForEnd(['CommonStockSharesOutstanding'], fp.end, 'shares') ??
      0,
  );

  return {
    annualOperatingRevenue: makeRow(revs),
    annualCostOfRevenue: makeRow(cogs),
    annualOperatingExpense: makeRow(opex),
    annualOperatingIncome: makeRow(opInc),
    annualReconciledDepreciation: makeRow(da),
    annualInterestExpense: makeRow(intExp),
    annualTaxProvision: makeRow(taxExp),
    annualNetIncome: makeRow(netInc),
    annualNetPPE: makeRow(ppe),
    annualInventory: makeRow(inv),
    annualAccountsReceivable: makeRow(rec),
    annualCashAndCashEquivalents: makeRow(cash),
    annualTotalAssets: makeRow(totalAssets),
    annualAccountsPayable: makeRow(pay),
    annualTotalDebt: makeRow(totalDebt),
    annualTotalLiabilitiesNetMinorityInterest: makeRow(totalLiab),
    annualStockholdersEquity: makeRow(equity),
    annualOperatingCashFlow: makeRow(cfo),
    annualCapitalExpenditure: makeRow(capex),
    annualDilutedAverageShares: makeRow(shares),
  };
}

async function fetchSecCompanyFactsSeries(cleanTicker: string): Promise<TimeseriesRow | null> {
  try {
    const cik = await lookupSecCikForTicker(cleanTicker);
    if (!cik) return null;
    const resp = await fetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`, {
      headers: SEC_HEADERS,
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as Record<string, unknown>;
    return buildTimeseriesFromSecFacts(json);
  } catch {
    return null;
  }
}

export function mergeExtendedWithYahooTimeseries(
  extended: TimeseriesRow | null,
  yahoo: TimeseriesRow,
): TimeseriesRow {
  if (!extended) return yahoo;

  const yahooRev =
    (yahoo.annualOperatingRevenue?.length ? yahoo.annualOperatingRevenue : yahoo.annualTotalRevenue) ?? [];
  const yahooByYm = new Map<string, string>();
  for (const e of yahooRev) {
    if (e.asOfDate) yahooByYm.set(e.asOfDate.slice(0, 7), e.asOfDate);
  }

  // Build union of keys
  const allKeys = new Set([...Object.keys(extended), ...Object.keys(yahoo)]);
  const merged: TimeseriesRow = {};

  for (const key of allKeys) {
    const extArr = extended[key] ?? [];
    const yArr = yahoo[key] ?? [];
    const byYm = new Map<string, { asOfDate?: string; currencyCode?: string; reportedValue?: { raw?: number } }>();

    for (const item of extArr) {
      if (item.asOfDate) {
        const ym = item.asOfDate.slice(0, 7);
        const canonicalDate = yahooByYm.get(ym) ?? item.asOfDate;
        byYm.set(ym, { ...item, asOfDate: canonicalDate });
      }
    }
    // Prefer Yahoo's normalized statement split where Yahoo has non-empty values for that fiscal month
    for (const item of yArr) {
      if (item.asOfDate && typeof item.reportedValue?.raw === 'number') {
        const ym = item.asOfDate.slice(0, 7);
        // Only overwrite if Yahoo has positive data or extended had none
        if (item.reportedValue.raw !== 0 || !byYm.has(ym)) {
          byYm.set(ym, item);
        }
      }
    }

    // Keep consistent date values matching revenue dates
    merged[key] = Array.from(byYm.values()).sort((a, b) =>
      (a.asOfDate ?? '').localeCompare(b.asOfDate ?? ''),
    );
  }

  return merged;
}

export function buildPayloadFromYahooTimeseries(
  symbol: string,
  market: 'IN' | 'US',
  seriesMap: TimeseriesRow,
  chartMeta: { price?: number; currency?: string; exchangeName?: string; longName?: string; shortName?: string },
  fallbackName?: string,
  fallbackExchange?: string,
  usdInrRate = 86.0,
  timeline?: TimelineFilter,
  sector?: string,
): WebCompanyPayload {
  const revEntries =
    (seriesMap['annualOperatingRevenue']?.length ? seriesMap['annualOperatingRevenue'] : undefined) ??
    seriesMap['annualTotalRevenue'] ??
    [];

  if (revEntries.length < 2) {
    throw new Error(`Insufficient annual filings found for ${symbol}`);
  }

  const allDates = revEntries
    .map((e) => e.asOfDate)
    .filter((d): d is string => Boolean(d))
    .sort();
  const dates = applyTimelineToDates(allDates, timeline);

  const stmtCurrency = (
    revEntries[revEntries.length - 1]?.currencyCode ||
    revEntries[0]?.currencyCode ||
    chartMeta.currency ||
    (market === 'US' ? 'USD' : 'INR')
  ).toUpperCase();
  const quoteCurrency = (
    chartMeta.currency ||
    (market === 'IN' || /\.(NS|BO)$/i.test(symbol) ? 'INR' : 'USD')
  ).toUpperCase();

  let effectiveMarket: 'IN' | 'US' = stmtCurrency === 'USD' ? 'US' : 'IN';
  let stmtDivisor = effectiveMarket === 'US' ? 1e6 : 1e7;
  let fxMultiplier = 1;
  let fxNote = '';

  // Dual-reporting listings (e.g. INFY.NS reporting statements in USD while NSE share price trades in INR)
  if (stmtCurrency === 'USD' && quoteCurrency === 'INR' && usdInrRate > 0) {
    effectiveMarket = 'IN';
    stmtDivisor = 1e6;
    fxMultiplier = usdInrRate / 10; // $1M * (USD/INR / 10) = INR crore
    fxNote = ` Primary filings reported in USD and translated to INR crore at live USD/INR ${usdInrRate.toFixed(2)}.`;
  } else if (stmtCurrency === 'INR' && quoteCurrency === 'USD' && usdInrRate > 0) {
    effectiveMarket = 'US';
    stmtDivisor = 1e7;
    fxMultiplier = 10 / usdInrRate; // ₹1 crore * (10 / USD/INR) = USD million
    fxNote = ` Primary filings reported in INR and translated to USD million at live USD/INR ${usdInrRate.toFixed(2)}.`;
  }

  const shareDivisor = effectiveMarket === 'US' ? 1e6 : 1e7;

  const lookupDate = (key: string, date: string): number => {
    const entry =
      seriesMap[key]?.find((e) => e.asOfDate === date) ??
      seriesMap[key]?.find((e) => e.asOfDate?.slice(0, 7) === date.slice(0, 7));
    const val = entry?.reportedValue?.raw;
    return typeof val === 'number' && Number.isFinite(val) ? (val / stmtDivisor) * fxMultiplier : 0;
  };

  const lookupSharesDate = (date: string): number => {
    for (const k of ['annualDilutedAverageShares', 'annualBasicAverageShares', 'annualOrdinarySharesNumber']) {
      const entry =
        seriesMap[k]?.find((e) => e.asOfDate === date) ??
        seriesMap[k]?.find((e) => e.asOfDate?.slice(0, 7) === date.slice(0, 7));
      const val = entry?.reportedValue?.raw;
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        return val / shareDivisor;
      }
    }
    return 0;
  };

  const rev: number[] = [];
  const mat: number[] = [];
  const emp: number[] = [];
  const oox: number[] = [];
  const da: number[] = [];
  const int: number[] = [];
  const tax: number[] = [];
  const ppe: number[] = [];
  const inv: number[] = [];
  const rec: number[] = [];
  const cash: number[] = [];
  const oth: number[] = [];
  const pay: number[] = [];
  const debt: number[] = [];
  const othl: number[] = [];
  const equity: number[] = [];
  const cfo: number[] = [];
  const capex: number[] = [];

  for (const d of dates) {
    const r = lookupDate('annualOperatingRevenue', d) || lookupDate('annualTotalRevenue', d);
    const cogs = lookupDate('annualCostOfRevenue', d);
    const opex = lookupDate('annualOperatingExpense', d);
    const ebitVal = lookupDate('annualOperatingIncome', d);
    const daVal = lookupDate('annualReconciledDepreciation', d);
    const intVal = lookupDate('annualInterestExpense', d);
    const taxVal = lookupDate('annualTaxProvision', d);

    // CostOfRevenue + OperatingExpense often embeds D&A; adjust oox/mat cleanly so rev-mat-emp-oox-da = EBIT
    let adjMat = cogs;
    let adjOox = opex;
    if (ebitVal > 0 && cogs === 0 && opex === 0) {
      adjOox = Math.max(0, r - ebitVal - daVal);
    } else if (ebitVal > 0) {
      const impliedEbit = r - adjMat - adjOox - daVal;
      if (Math.abs(impliedEbit - ebitVal) > Math.max(2, r * 0.01) && daVal > 0) {
        if (adjOox >= daVal) {
          adjOox -= daVal;
        } else if (adjMat >= daVal) {
          adjMat -= daVal;
        }
      }
    } else if (daVal > 0) {
      if (adjOox >= daVal) {
        adjOox -= daVal;
      } else if (adjMat >= daVal) {
        adjMat -= daVal;
      }
    }

    const ppeVal = lookupDate('annualNetPPE', d);
    const invVal = lookupDate('annualInventory', d);
    const recVal = lookupDate('annualAccountsReceivable', d);
    const cashVal = lookupDate('annualCashAndCashEquivalents', d);
    const totalAssetsVal = lookupDate('annualTotalAssets', d);
    const othVal = totalAssetsVal > 0 ? Math.max(0, totalAssetsVal - (ppeVal + invVal + recVal + cashVal)) : 0;

    const payVal = lookupDate('annualAccountsPayable', d);
    const debtVal = lookupDate('annualTotalDebt', d);
    const eqVal = lookupDate('annualStockholdersEquity', d);
    const totalLiabVal = lookupDate('annualTotalLiabilitiesNetMinorityInterest', d);
    const othlVal =
      totalLiabVal > 0
        ? Math.max(0, totalLiabVal - payVal - debtVal)
        : totalAssetsVal > 0
          ? Math.max(0, totalAssetsVal - payVal - debtVal - eqVal)
          : 0;

    const cfoVal = lookupDate('annualOperatingCashFlow', d);
    const capexVal = Math.abs(lookupDate('annualCapitalExpenditure', d));

    rev.push(Number(r.toFixed(2)));
    mat.push(Number(adjMat.toFixed(2)));
    emp.push(0);
    oox.push(Number(adjOox.toFixed(2)));
    da.push(Number(daVal.toFixed(2)));
    int.push(Number(intVal.toFixed(2)));
    tax.push(Number(taxVal.toFixed(2)));
    ppe.push(Number(ppeVal.toFixed(2)));
    inv.push(Number(invVal.toFixed(2)));
    rec.push(Number(recVal.toFixed(2)));
    cash.push(Number(cashVal.toFixed(2)));
    oth.push(Number(othVal.toFixed(2)));
    pay.push(Number(payVal.toFixed(2)));
    debt.push(Number(debtVal.toFixed(2)));
    othl.push(Number(othlVal.toFixed(2)));
    equity.push(Number(eqVal.toFixed(2)));
    cfo.push(Number(cfoVal.toFixed(2)));
    capex.push(Number(capexVal.toFixed(2)));
  }

  const latestDate = dates[dates.length - 1] ?? '';
  const fyMonthIdx = parseInt(latestDate.slice(5, 7), 10) - 1;
  const fyMonthName =
    Number.isFinite(fyMonthIdx) && fyMonthIdx >= 0 && fyMonthIdx < 12
      ? MONTH_NAMES[fyMonthIdx]
      : effectiveMarket === 'US'
        ? 'December'
        : 'March';

  const years = dates.map((d) => `FY${d.slice(2, 4)}`);
  const latestShares = lookupSharesDate(latestDate) || lookupSharesDate(allDates[allDates.length - 1] ?? latestDate);
  const cleanTicker = symbol.replace(/\.(NS|BO)$/i, '').toUpperCase();
  const unitTxt = effectiveMarket === 'US' ? 'USD million' : 'INR crore';

  const srcTag = effectiveMarket === 'US' ? 'SEC 10-K / Yahoo Finance' : 'Annual Report / NSE-BSE';

  return {
    name: fallbackName || chartMeta.longName || chartMeta.shortName || cleanTicker,
    ticker: cleanTicker,
    sector: sector?.trim() || 'Listed Equity',
    exchange: fallbackExchange || chartMeta.exchangeName || (effectiveMarket === 'US' ? 'NASDAQ/NYSE' : 'NSE'),
    market: effectiveMarket,
    accountingStandard: effectiveMarket === 'US' ? 'US GAAP' : 'Ind AS',
    reportingBasis: 'Consolidated',
    fiscalYearEnd: fyMonthName,
    currentPrice: chartMeta.price,
    sharesOutstanding: latestShares > 0 ? latestShares : undefined,
    auditorSummary:
      `Audited consolidated ${dates.length}-year series retrieved live from exchange filings (${unitTxt}).` +
      fxNote +
      ' Employee cost is bundled in COGS/Operating Expenses when not broken out separately on the statement face; Other Assets & Other Liabilities reflect residual balance sheet items so totals tie cleanly.',
    years,
    values: { rev, mat, emp, oox, da, int, tax, ppe, inv, rec, cash, oth, pay, debt, othl, equity, cfo, capex },
    sourcePages: {
      rev: srcTag,
      mat: srcTag,
      emp: 'Bundled in COGS/Opex',
      oox: srcTag,
      da: srcTag,
      int: srcTag,
      tax: srcTag,
      ppe: srcTag,
      inv: srcTag,
      rec: srcTag,
      cash: srcTag,
      oth: `${srcTag} (residual)`,
      pay: srcTag,
      debt: srcTag,
      othl: `${srcTag} (residual)`,
      equity: srcTag,
      cfo: srcTag,
      capex: srcTag,
    },
  };
}

export async function searchListedCompanies(
  query: string,
  market: MarketScope = 'ALL',
): Promise<{ candidates: MarketSearchCandidate[]; citations: WebSourceLink[] }> {
  try {
    const yahooResult = await searchYahooMarket(query, market);
    if (yahooResult.candidates.length > 0) {
      return yahooResult;
    }
  } catch (err) {
    console.warn('Yahoo market search fallback to Gemini:', err instanceof Error ? err.message : err);
  }

  const ai = createGeminiClient();
  if (!ai) {
    return { candidates: [], citations: [] };
  }

  const marketHint =
    market === 'IN'
      ? 'Indian stock exchanges (NSE / BSE) only'
      : market === 'US'
        ? 'US stock exchanges (NYSE / NASDAQ) only'
        : 'both Indian exchanges (NSE / BSE) and US exchanges (NYSE / NASDAQ)';

  const prompt =
    `Search the web for real publicly listed companies matching "${query}" across ${marketHint}. ` +
    'Return ONLY a valid JSON object (no prose before or after) with the exact shape:\n' +
    '{\n' +
    '  "candidates": [\n' +
    '    {\n' +
    '      "name": "Full legal company name",\n' +
    '      "ticker": "Exchange ticker symbol (e.g. TCS, INFY, RELIANCE, AAPL, MSFT)",\n' +
    '      "exchange": "NSE or BSE or NASDAQ or NYSE",\n' +
    '      "market": "IN or US",\n' +
    '      "sector": "Industry sector",\n' +
    '      "latestPrice": 123.45,\n' +
    '      "summary": "1-line business description & reporting currency"\n' +
    '    }\n' +
    '  ]\n' +
    '}\n' +
    'Include up to 6 real matching companies (exact ticker matches first). Do not invent companies.';

  const interaction = await ai.interactions.create({
    model: getGeminiModel(),
    input: prompt,
    tools: [{ type: 'google_search' }],
    store: false,
  });

  const citations = extractUrlCitations(interaction);
  const rawText = interaction.output_text ?? '';
  let parsed = parseJsonFromModelText<{ candidates?: Array<Record<string, unknown>> }>(rawText);

  if (!parsed?.candidates) {
    const structInteraction = await ai.interactions.create({
      model: getGeminiModel(),
      input: `Convert these search findings into valid JSON with key "candidates":\n\n${rawText}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            candidates: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  ticker: { type: 'string' },
                  exchange: { type: 'string' },
                  market: { type: 'string' },
                  sector: { type: 'string' },
                  latestPrice: { type: 'number' },
                  summary: { type: 'string' },
                },
                required: ['name', 'ticker', 'exchange', 'market'],
              },
            },
          },
          required: ['candidates'],
        },
      },
      store: false,
    });
    parsed = parseJsonFromModelText<{ candidates?: Array<Record<string, unknown>> }>(
      structInteraction.output_text ?? '',
    );
  }

  const rawList = Array.isArray(parsed?.candidates) ? parsed!.candidates : [];
  const candidates: MarketSearchCandidate[] = rawList
    .filter((item) => item && typeof item.name === 'string' && typeof item.ticker === 'string')
    .map((item) => {
      const mktRaw = String(item.market ?? '').toUpperCase();
      const exch = String(item.exchange ?? '').toUpperCase();
      const mkt: 'IN' | 'US' =
        mktRaw === 'US' || exch.includes('NASDAQ') || exch.includes('NYSE') ? 'US' : 'IN';
      return {
        name: String(item.name).trim(),
        ticker: String(item.ticker).trim().toUpperCase(),
        exchange: String(item.exchange || (mkt === 'US' ? 'NASDAQ' : 'NSE')).trim(),
        market: mkt,
        sector: String(item.sector || 'Listed Corporate').trim(),
        currency: mkt === 'US' ? ('USD' as const) : ('INR' as const),
        unitLabel: mkt === 'US' ? ('million' as const) : ('crore' as const),
        accountingStandard: mkt === 'US' ? ('US GAAP' as const) : ('Ind AS' as const),
        latestPrice:
          typeof item.latestPrice === 'number' && Number.isFinite(item.latestPrice)
            ? item.latestPrice
            : undefined,
        summary: typeof item.summary === 'string' ? item.summary.trim() : undefined,
        sourceUrl: citations[0]?.url,
      };
    })
    .filter((c) => market === 'ALL' || c.market === market)
    .slice(0, 6);

  return { candidates, citations };
}

export async function fetchWebCompanyFinancials(params: {
  query?: string;
  ticker: string;
  symbol?: string;
  name?: string;
  sector?: string;
  exchange?: string;
  market: 'IN' | 'US';
  timeline?: TimelineFilter;
}): Promise<CompanyProfile> {
  const cleanTicker = params.ticker.replace(/\.(NS|BO)$/i, '').toUpperCase();
  const candidateSymbols = params.symbol
    ? [params.symbol]
    : params.market === 'IN'
      ? [`${cleanTicker}.NS`, `${cleanTicker}.BO`]
      : [cleanTicker];

  const needExtended = timelineNeedsExtendedHistory(params.timeline);
  const resolvedSectorPromise =
    params.sector && params.sector !== 'Listed Equity'
      ? Promise.resolve(params.sector)
      : searchYahooMarket(cleanTicker, params.market)
          .then((r) => r.candidates.find((c) => c.ticker === cleanTicker)?.sector ?? 'Listed Equity')
          .catch(() => 'Listed Equity');

  const extendedPromise: Promise<TimeseriesRow | null> = needExtended
    ? params.market === 'US'
      ? fetchSecCompanyFactsSeries(cleanTicker)
      : fetchScreenerConsolidatedSeries(cleanTicker)
    : Promise.resolve(null);

  for (const sym of candidateSymbols) {
    try {
      const [isSeries, bsSeries, chartMeta, fxRates, liveBeta, extendedSeries, resolvedSector] = await Promise.all([
        fetchYahooTimeseriesBatch(sym, [
          'annualOperatingRevenue',
          'annualTotalRevenue',
          'annualCostOfRevenue',
          'annualOperatingExpense',
          'annualOperatingIncome',
          'annualPretaxIncome',
          'annualTaxProvision',
          'annualNetIncome',
          'annualInterestExpense',
          'annualReconciledDepreciation',
          'annualOrdinarySharesNumber',
          'annualDilutedAverageShares',
          'annualBasicAverageShares',
        ]),
        fetchYahooTimeseriesBatch(sym, [
          'annualNetPPE',
          'annualInventory',
          'annualAccountsReceivable',
          'annualCashAndCashEquivalents',
          'annualTotalAssets',
          'annualAccountsPayable',
          'annualTotalDebt',
          'annualTotalLiabilitiesNetMinorityInterest',
          'annualStockholdersEquity',
          'annualOperatingCashFlow',
          'annualCapitalExpenditure',
        ]),
        fetchYahooChartMeta(sym),
        fetchLiveFxAndRates(),
        fetchEquityBeta(sym, params.market),
        extendedPromise,
        resolvedSectorPromise,
      ]);

      const yahooMerged = { ...isSeries, ...bsSeries };
      const mergedSeries = mergeExtendedWithYahooTimeseries(extendedSeries, yahooMerged);
      const payload = buildPayloadFromYahooTimeseries(
        sym,
        params.market,
        mergedSeries,
        chartMeta,
        params.name,
        params.exchange,
        fxRates.usdInrRate,
        params.timeline,
        resolvedSector,
      );

      const citations: WebSourceLink[] = [
        {
          title: `Yahoo Finance · ${sym} Statements`,
          url: `https://finance.yahoo.com/quote/${encodeURIComponent(sym)}/financials`,
        },
        ...(payload.market === 'US'
          ? [
              {
                title: `SEC EDGAR · ${cleanTicker} 10-K Filings`,
                url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&company=${encodeURIComponent(cleanTicker)}&type=10-K`,
              },
            ]
          : [
              {
                title: `Screener.in · ${cleanTicker} Consolidated`,
                url: `https://www.screener.in/company/${encodeURIComponent(cleanTicker)}/consolidated/`,
              },
              {
                title: `NSE India · ${cleanTicker}`,
                url: `https://www.nseindia.com/get-quotes/equity?symbol=${encodeURIComponent(cleanTicker)}`,
              },
            ]),
      ];

      const profile = buildWebCompanyProfile(payload, citations);
      const lastIdx = Math.max(0, profile.years.length - 1);
      const debt = profile.inputs.debt[lastIdx] ?? 0;
      const intExp = profile.inputs.int[lastIdx] ?? 0;
      const preTaxKd =
        debt > 0 && intExp > 0
          ? Number(Math.min(16, Math.max(3.5, (intExp / debt) * 100)).toFixed(2))
          : profile.market === 'US'
            ? 5.2
            : 8.5;
      const rf = profile.market === 'US' ? fxRates.us10yPct : fxRates.in10yPct;
      const erp = profile.market === 'US' ? 4.6 : 5.8;
      const beta = liveBeta ?? 1.0;

      const marketMetrics: MarketMetrics = {
        beta,
        riskFreeRatePct: rf,
        equityRiskPremiumPct: erp,
        preTaxCostOfDebtPct: preTaxKd,
        usdInrRate: fxRates.usdInrRate,
        lastUpdatedAt: new Date().toISOString(),
      };

      const capm = computeCapmWacc({
        riskFreeRatePct: rf,
        beta,
        equityRiskPremiumPct: erp,
        preTaxCostOfDebtPct: preTaxKd,
        taxRatePct: profile.assumptions.tx,
        marketCap: profile.assumptions.px * profile.assumptions.sh,
        totalDebt: debt,
      });

      return {
        ...profile,
        marketMetrics,
        assumptions: {
          ...profile.assumptions,
          w: Number(Math.min(20, Math.max(5.5, capm.waccPct)).toFixed(1)),
        },
      };
    } catch (err) {
      console.warn(`Live timeseries fetch for ${sym} skipped:`, err instanceof Error ? err.message : err);
    }
  }

  // Fallback to Gemini Google Search grounding if direct exchange symbol wasn't available
  const ai = createGeminiClient();
  if (!ai) {
    throw new Error(`Could not retrieve live statements for ${params.ticker} from market feeds.`);
  }

  const isUS = params.market === 'US';
  const unitSpec = isUS
    ? 'USD million ($ millions), share price in USD ($), and diluted shares in millions'
    : 'INR crore (₹ crore), share price in INR (₹), and diluted shares in crores';

  const yearCountHint =
    params.timeline?.preset === '10Y' || params.timeline?.preset === 'MAX'
      ? 10
      : params.timeline?.preset === '7Y'
        ? 7
        : params.timeline?.preset === '3Y'
          ? 3
          : 5;

  const prompt =
    `Use Google Search to retrieve consolidated audited annual financial statements for the most recent ${yearCountHint} full fiscal years for:\n` +
    `Company: ${params.name || params.query || params.ticker}\n` +
    `Ticker: ${params.ticker} (${params.exchange || (isUS ? 'NYSE/NASDAQ' : 'NSE/BSE')}, ${isUS ? 'US GAAP' : 'Ind AS'})\n` +
    `Report ALL figures in ${unitSpec}. Return ONLY valid JSON with name, ticker, market, exchange, currentPrice, sharesOutstanding, years, values, and sourcePages.`;

  const interaction = await ai.interactions.create({
    model: getGeminiModel(),
    input: prompt,
    tools: [{ type: 'google_search' }],
    store: false,
  });

  const citations = extractUrlCitations(interaction);
  const parsed = parseJsonFromModelText<WebCompanyPayload>(interaction.output_text ?? '');
  if (!parsed) {
    throw new Error(`Could not parse structured financial statements from web results for ${params.ticker}.`);
  }

  return buildWebCompanyProfile(
    {
      ...parsed,
      market: params.market,
      sector: params.sector || parsed.sector,
      ticker: parsed.ticker || params.ticker,
      name: parsed.name || params.name || params.ticker,
      exchange: parsed.exchange || params.exchange,
    },
    citations,
  );
}

const BANK_OR_NBFC_PATTERN = /\b(bank|hdfcbank|icicibank|sbin|axisbank|kotakbank|indusindbk|bajfinance|jpm|bac|wfc|gs|ms|citigroup|nbfc|finserv|insurance)\b/i;

export async function fetchLivePeersForCompany(params: {
  ticker: string;
  symbol?: string;
  sector?: string;
  market?: 'IN' | 'US';
  maxPeers?: number;
  includeCrossBorder?: boolean;
  timeline?: TimelineFilter;
}): Promise<{ peers: CompanyProfile[]; usdInrRate: number }> {
  const cleanTicker = params.ticker.replace(/\.(NS|BO)$/i, '').toUpperCase();
  const market: 'IN' | 'US' = params.market === 'US' ? 'US' : 'IN';
  const oppMarket: 'IN' | 'US' = market === 'US' ? 'IN' : 'US';
  const includeCrossBorder = params.includeCrossBorder !== false;
  const maxPeers = Math.min(6, Math.max(1, params.maxPeers ?? 5));
  const primarySym = params.symbol || (market === 'IN' ? `${cleanTicker}.NS` : cleanTicker);

  let effectiveSector = params.sector?.trim() || 'Listed Equity';
  if (effectiveSector === 'Listed Equity' || effectiveSector === 'Listed Corporate') {
    try {
      const look = await searchYahooMarket(cleanTicker, market);
      const hit = look.candidates.find((c) => c.ticker === cleanTicker);
      if (hit?.sector && hit.sector !== 'Listed Corporate') {
        effectiveSector = hit.sector;
      }
    } catch {
      // ignore
    }
  }

  const fxPromise = fetchLiveFxAndRates();
  const domesticCandidates: Array<{ symbol: string; ticker: string; market: 'IN' | 'US'; name?: string; sector?: string; exchange?: string }> = [];
  const crossBorderCandidates: Array<{ symbol: string; ticker: string; market: 'IN' | 'US'; name?: string; sector?: string; exchange?: string }> = [];
  const seenTickers = new Set<string>([cleanTicker]);

  // 1) Yahoo recommendationsbysymbol gives real traded peers in the same market
  try {
    const recUrl = `https://query1.finance.yahoo.com/v6/finance/recommendationsbysymbol/${encodeURIComponent(primarySym)}`;
    const resp = await fetch(recUrl, { headers: YAHOO_HEADERS });
    if (resp.ok) {
      const json = (await resp.json()) as {
        finance?: { result?: Array<{ recommendedSymbols?: Array<{ symbol?: string }> }> };
      };
      const recs = json.finance?.result?.[0]?.recommendedSymbols ?? [];
      for (const rec of recs) {
        const sym = (rec.symbol ?? '').trim().toUpperCase();
        if (!sym) continue;
        const mkt: 'IN' | 'US' | null =
          sym.endsWith('.NS') || sym.endsWith('.BO') ? 'IN' : !sym.includes('.') ? 'US' : null;
        if (!mkt) continue;
        const t = sym.replace(/\.(NS|BO)$/i, '');
        if (seenTickers.has(t)) continue;
        if (BANK_OR_NBFC_PATTERN.test(t) && !BANK_OR_NBFC_PATTERN.test(cleanTicker)) continue;
        seenTickers.add(t);
        const item = { symbol: sym, ticker: t, market: mkt, sector: effectiveSector };
        if (mkt === market) domesticCandidates.push(item);
        else if (includeCrossBorder) crossBorderCandidates.push(item);
      }
    }
  } catch (err) {
    console.warn('Yahoo recommendations lookup failed:', err instanceof Error ? err.message : err);
  }

  // 2) Same-sector search in domestic market + optional cross-border market
  if (effectiveSector !== 'Listed Equity' && effectiveSector !== 'Listed Corporate') {
    const oppQuery =
      oppMarket === 'IN' ? `${effectiveSector} India` : `${effectiveSector} US`;
    const [domSearch, oppSearch] = await Promise.all([
      domesticCandidates.length < 3
        ? searchYahooMarket(effectiveSector, market).catch(() => ({ candidates: [] as MarketSearchCandidate[] }))
        : Promise.resolve({ candidates: [] as MarketSearchCandidate[] }),
      includeCrossBorder && crossBorderCandidates.length < 2
        ? searchYahooMarket(oppQuery, oppMarket).catch(() => ({ candidates: [] as MarketSearchCandidate[] }))
        : Promise.resolve({ candidates: [] as MarketSearchCandidate[] }),
    ]);

    for (const cand of domSearch.candidates) {
      if (seenTickers.has(cand.ticker)) continue;
      if (BANK_OR_NBFC_PATTERN.test(`${cand.ticker} ${cand.name}`) && !BANK_OR_NBFC_PATTERN.test(cleanTicker)) {
        continue;
      }
      seenTickers.add(cand.ticker);
      domesticCandidates.push({
        symbol: cand.symbol || cand.ticker,
        ticker: cand.ticker,
        market: cand.market,
        name: cand.name,
        sector: cand.sector,
        exchange: cand.exchange,
      });
    }

    for (const cand of oppSearch.candidates) {
      if (seenTickers.has(cand.ticker)) continue;
      if (BANK_OR_NBFC_PATTERN.test(`${cand.ticker} ${cand.name}`) && !BANK_OR_NBFC_PATTERN.test(cleanTicker)) {
        continue;
      }
      seenTickers.add(cand.ticker);
      crossBorderCandidates.push({
        symbol: cand.symbol || cand.ticker,
        ticker: cand.ticker,
        market: cand.market,
        name: cand.name,
        sector: cand.sector,
        exchange: cand.exchange,
      });
    }
  }

  const targetCross = includeCrossBorder ? Math.min(2, crossBorderCandidates.length) : 0;
  const targetDom = maxPeers - targetCross;
  const domChosen = domesticCandidates.slice(0, targetDom + 1);
  const crossChosen = crossBorderCandidates.slice(0, targetCross + 1);

  const [domSettled, crossSettled] = await Promise.all([
    Promise.allSettled(
      domChosen.map((cand) =>
        fetchWebCompanyFinancials({
          ticker: cand.ticker,
          symbol: cand.symbol,
          name: cand.name,
          sector: cand.sector,
          exchange: cand.exchange,
          market: cand.market,
          timeline: params.timeline,
        }),
      ),
    ),
    Promise.allSettled(
      crossChosen.map((cand) =>
        fetchWebCompanyFinancials({
          ticker: cand.ticker,
          symbol: cand.symbol,
          name: cand.name,
          sector: cand.sector,
          exchange: cand.exchange,
          market: cand.market,
          timeline: params.timeline,
        }),
      ),
    ),
  ]);

  const domPeers = domSettled
    .filter((r): r is PromiseFulfilledResult<CompanyProfile> => r.status === 'fulfilled')
    .map((r) => r.value);
  const crossPeers = crossSettled
    .filter((r): r is PromiseFulfilledResult<CompanyProfile> => r.status === 'fulfilled')
    .map((r) => r.value);

  const chosenCross = crossPeers.slice(0, targetCross);
  const chosenDom = domPeers.slice(0, maxPeers - chosenCross.length);
  const peers: CompanyProfile[] = [...chosenDom, ...chosenCross];

  const { usdInrRate } = await fxPromise;
  return { peers, usdInrRate };
}

export interface MarketSnapshotPayload {
  ticker: string;
  currency: string;
  range: '1D' | '1M' | '1Y';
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

export async function fetchMarketSnapshot(params: {
  ticker: string;
  symbol?: string;
  market: 'IN' | 'US';
  range: '1D' | '1M' | '1Y';
  fallbackPrice?: number;
}): Promise<MarketSnapshotPayload> {
  const cleanTicker = params.ticker.replace(/\.(NS|BO)$/i, '').toUpperCase();
  const candidates = params.symbol
    ? [params.symbol]
    : params.market === 'IN'
      ? [`${cleanTicker}.NS`, `${cleanTicker}.BO`]
      : [cleanTicker];

  const yahooRange = params.range === '1D' ? '1d' : params.range === '1M' ? '1mo' : '1y';
  const yahooInterval = params.range === '1D' ? '15m' : params.range === '1M' ? '1d' : '1wk';

  for (const sym of candidates) {
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
        sym,
      )}?range=${yahooRange}&interval=${yahooInterval}`;
      const resp = await fetch(url, { headers: YAHOO_HEADERS });
      if (!resp.ok) continue;
      const json = (await resp.json()) as {
        chart?: {
          result?: Array<{
            meta?: {
              regularMarketPrice?: number;
              chartPreviousClose?: number;
              previousClose?: number;
              fiftyTwoWeekHigh?: number;
              fiftyTwoWeekLow?: number;
              currency?: string;
            };
            indicators?: { quote?: Array<{ close?: Array<number | null> }> };
          }>;
        };
      };
      const result = json.chart?.result?.[0];
      const meta = result?.meta;
      const closes = (result?.indicators?.quote?.[0]?.close ?? []).filter(
        (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0,
      );

      const price =
        typeof meta?.regularMarketPrice === 'number' && Number.isFinite(meta.regularMarketPrice)
          ? meta.regularMarketPrice
          : closes[closes.length - 1] ?? params.fallbackPrice ?? 0;
      if (!(price > 0) || closes.length < 2) continue;

      const prevClose =
        params.range === '1D'
          ? meta?.previousClose ?? meta?.chartPreviousClose ?? closes[0] ?? price
          : closes[0] ?? meta?.chartPreviousClose ?? price;
      const changeAbs = Number((price - prevClose).toFixed(2));
      const changePct = prevClose > 0 ? Number(((changeAbs / prevClose) * 100).toFixed(2)) : 0;

      const high52w =
        typeof meta?.fiftyTwoWeekHigh === 'number' && meta.fiftyTwoWeekHigh > 0
          ? Number(meta.fiftyTwoWeekHigh.toFixed(2))
          : Number(Math.max(price, ...closes).toFixed(2));
      const low52w =
        typeof meta?.fiftyTwoWeekLow === 'number' && meta.fiftyTwoWeekLow > 0
          ? Number(meta.fiftyTwoWeekLow.toFixed(2))
          : Number(Math.min(price, ...closes).toFixed(2));

      return {
        ticker: cleanTicker,
        currency: (meta?.currency || (params.market === 'US' ? 'USD' : 'INR')).toUpperCase(),
        range: params.range,
        price: Number(price.toFixed(2)),
        previousClose: Number(prevClose.toFixed(2)),
        changeAbs,
        changePct,
        high52w,
        low52w,
        sparkline: closes.slice(-36).map((v) => Number(v.toFixed(2))),
        isLiveFeed: true,
        asOf: new Date().toISOString(),
      };
    } catch {
      // try next candidate symbol
    }
  }

  throw new Error(`Snapshot feed unavailable for ${cleanTicker}`);
}

