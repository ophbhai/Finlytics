export type SearchScopeTab = 'all' | 'IN' | 'US' | 'reports' | 'gemini';

export interface RecentSearchItem {
  id: string;
  query: string;
  label: string;
  ticker?: string;
  exchange?: string;
  market?: 'IN' | 'US';
  tab: SearchScopeTab;
  timestamp: number;
}

export interface QuickCatalogEquity {
  ticker: string;
  symbol: string;
  name: string;
  exchange: 'NSE' | 'BSE' | 'NASDAQ' | 'NYSE';
  market: 'IN' | 'US';
  sector: string;
  currency: 'INR' | 'USD';
  accountingStandard: string;
  unitLabel: string;
  price: number;
  changePct: number;
  domain?: string;
  radarNote: string;
}

export interface DailyRadarCache {
  dateKey: string;
  movers: QuickCatalogEquity[];
  prompts: string[];
}

export const RECENT_SEARCHES_KEY = 'finlytics_recent_searches_v1';
export const DAILY_RADAR_KEY = 'finlytics_daily_radar_v1';
export const MAX_RECENT_SEARCHES = 8;

const TICKER_DOMAIN_MAP: Record<string, string> = {
  AAPL: 'apple.com',
  MSFT: 'microsoft.com',
  NVDA: 'nvidia.com',
  GOOGL: 'google.com',
  GOOG: 'google.com',
  AMZN: 'amazon.com',
  META: 'meta.com',
  TSLA: 'tesla.com',
  NFLX: 'netflix.com',
  AMD: 'amd.com',
  INTC: 'intel.com',
  AVGO: 'broadcom.com',
  ORCL: 'oracle.com',
  CRM: 'salesforce.com',
  JPM: 'jpmorganchase.com',
  BAC: 'bankofamerica.com',
  V: 'visa.com',
  MA: 'mastercard.com',
  BRK: 'berkshirehathaway.com',
  'BRK-B': 'berkshirehathaway.com',
  WMT: 'walmart.com',
  DIS: 'disney.com',
  RELIANCE: 'ril.com',
  TCS: 'www.tcs.com',
  INFY: 'infosys.com',
  HDFCBANK: 'hdfcbank.com',
  ICICIBANK: 'icicibank.com',
  WIPRO: 'wipro.com',
  BHARTIARTL: 'airtel.in',
  ITC: 'itcportal.com',
  LT: 'larsentoubro.com',
  SBIN: 'sbi.co.in',
  KOTAKBANK: 'kotak.com',
  AXISBANK: 'axisbank.com',
  TATAMOTORS: 'tatamotors.com',
  TATASTEEL: 'tatasteel.com',
  ZOMATO: 'zomato.com',
  ETERNAL: 'zomato.com',
  SUNPHARMA: 'sunpharma.com',
  MARUTI: 'marutisuzuki.com',
  BAJFINANCE: 'bajajfinserv.in',
  HCLTECH: 'hcltech.com',
  ASIANPAINT: 'asianpaints.com',
  TITAN: 'titancompany.in',
  SIL: '',
  BPEL: '',
  KCPL: '',
};

export const QUICK_EQUITY_CATALOG: QuickCatalogEquity[] = [
  {
    ticker: 'AAPL',
    symbol: 'AAPL',
    name: 'Apple Inc.',
    exchange: 'NASDAQ',
    market: 'US',
    sector: 'Technology',
    currency: 'USD',
    accountingStandard: 'US GAAP',
    unitLabel: 'million',
    price: 243.85,
    changePct: 1.24,
    domain: 'apple.com',
    radarNote: 'Services mix lifting gross margin toward 47% run-rate.',
  },
  {
    ticker: 'NVDA',
    symbol: 'NVDA',
    name: 'NVIDIA Corporation',
    exchange: 'NASDAQ',
    market: 'US',
    sector: 'Semiconductors',
    currency: 'USD',
    accountingStandard: 'US GAAP',
    unitLabel: 'million',
    price: 138.42,
    changePct: 2.86,
    domain: 'nvidia.com',
    radarNote: 'Data center demand supporting peak EBIT conversion.',
  },
  {
    ticker: 'MSFT',
    symbol: 'MSFT',
    name: 'Microsoft Corporation',
    exchange: 'NASDAQ',
    market: 'US',
    sector: 'Cloud & Software',
    currency: 'USD',
    accountingStandard: 'US GAAP',
    unitLabel: 'million',
    price: 446.12,
    changePct: 0.78,
    domain: 'microsoft.com',
    radarNote: 'Azure capex intensity balanced by resilient FCF yield.',
  },
  {
    ticker: 'GOOGL',
    symbol: 'GOOGL',
    name: 'Alphabet Inc.',
    exchange: 'NASDAQ',
    market: 'US',
    sector: 'Internet & AI',
    currency: 'USD',
    accountingStandard: 'US GAAP',
    unitLabel: 'million',
    price: 192.64,
    changePct: -0.62,
    domain: 'google.com',
    radarNote: 'Cloud operating leverage offsetting ad-cycle swings.',
  },
  {
    ticker: 'AMZN',
    symbol: 'AMZN',
    name: 'Amazon.com Inc.',
    exchange: 'NASDAQ',
    market: 'US',
    sector: 'E-Commerce & Cloud',
    currency: 'USD',
    accountingStandard: 'US GAAP',
    unitLabel: 'million',
    price: 224.30,
    changePct: 1.15,
    domain: 'amazon.com',
    radarNote: 'AWS margin expansion driving consolidated cash flow.',
  },
  {
    ticker: 'RELIANCE',
    symbol: 'RELIANCE.NS',
    name: 'Reliance Industries Ltd',
    exchange: 'NSE',
    market: 'IN',
    sector: 'Energy & Digital',
    currency: 'INR',
    accountingStandard: 'Ind AS',
    unitLabel: 'crore',
    price: 1294.60,
    changePct: 0.94,
    domain: 'ril.com',
    radarNote: 'Jio ARPU trends and retail EBITDA anchoring valuation.',
  },
  {
    ticker: 'TCS',
    symbol: 'TCS.NS',
    name: 'Tata Consultancy Services',
    exchange: 'NSE',
    market: 'IN',
    sector: 'IT Services',
    currency: 'INR',
    accountingStandard: 'Ind AS',
    unitLabel: 'crore',
    price: 4218.50,
    changePct: -0.48,
    domain: 'www.tcs.com',
    radarNote: 'Strong 5Y FCF conversion with steady 24%+ EBIT margins.',
  },
  {
    ticker: 'INFY',
    symbol: 'INFY.NS',
    name: 'Infosys Limited',
    exchange: 'NSE',
    market: 'IN',
    sector: 'IT Services',
    currency: 'INR',
    accountingStandard: 'Ind AS',
    unitLabel: 'crore',
    price: 1936.40,
    changePct: 1.42,
    domain: 'infosys.com',
    radarNote: 'Large-deal pipeline lifting FY26 revenue visibility.',
  },
  {
    ticker: 'HDFCBANK',
    symbol: 'HDFCBANK.NS',
    name: 'HDFC Bank Limited',
    exchange: 'NSE',
    market: 'IN',
    sector: 'Banking',
    currency: 'INR',
    accountingStandard: 'Ind AS',
    unitLabel: 'crore',
    price: 1792.15,
    changePct: 0.65,
    domain: 'hdfcbank.com',
    radarNote: 'Deposit growth normalizing post-merger LDR ratio.',
  },
  {
    ticker: 'ICICIBANK',
    symbol: 'ICICIBANK.NS',
    name: 'ICICI Bank Limited',
    exchange: 'NSE',
    market: 'IN',
    sector: 'Banking',
    currency: 'INR',
    accountingStandard: 'Ind AS',
    unitLabel: 'crore',
    price: 1321.80,
    changePct: -0.35,
    domain: 'icicibank.com',
    radarNote: 'Industry-leading ROA supported by benign credit costs.',
  },
];

export function getLogoDomainForTicker(ticker: string, explicitDomain?: string): string | null {
  const clean = ticker.toUpperCase().replace(/\.(NS|BO)$/i, '').trim();
  const domain = explicitDomain ?? TICKER_DOMAIN_MAP[clean];
  return domain ? domain.trim().toLowerCase() : null;
}

export function getLogoUrlForTicker(ticker: string, explicitDomain?: string): string | null {
  const domain = getLogoDomainForTicker(ticker, explicitDomain);
  if (!domain) return null;
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;
}

export function getTickerMonogram(ticker: string): string {
  const clean = ticker.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return clean.slice(0, 3) || 'FL';
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export interface SparklineGeometry {
  values: number[];
  linePath: string;
  areaPath: string;
  isUp: boolean;
}

export function buildSparkline(
  seedKey: string,
  changePct = 0,
  width = 58,
  height = 22,
  pointsCount = 16,
): SparklineGeometry {
  let s = hashSeed(seedKey) || 17;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };

  const drift = changePct >= 0 ? 0.42 : -0.42;
  const values: number[] = [50];
  for (let i = 1; i < pointsCount; i++) {
    const step = (rand() - 0.5) * 9 + drift * (1 + Math.min(2, Math.abs(changePct) / 2));
    values.push(values[i - 1] + step);
  }

  // Nudge final point so visual direction matches changePct sign
  if (changePct > 0 && values[values.length - 1] <= values[0]) {
    values[values.length - 1] = values[0] + 6;
  } else if (changePct < 0 && values[values.length - 1] >= values[0]) {
    values[values.length - 1] = values[0] - 6;
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 2;

  const coords = values.map((v, idx) => {
    const x = (idx / Math.max(1, values.length - 1)) * width;
    const y = height - pad - ((v - min) / span) * (height - pad * 2);
    return { x, y };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L${width.toFixed(1)},${height.toFixed(1)} L0,${height.toFixed(1)} Z`;

  return {
    values,
    linePath,
    areaPath,
    isUp: changePct >= 0,
  };
}

export function getTodayDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildDailyRadarForDate(dateKey: string, activeCompanyTicker = 'SIL'): DailyRadarCache {
  const seed = hashSeed(`radar-${dateKey}`);
  const inStocks = QUICK_EQUITY_CATALOG.filter((e) => e.market === 'IN');
  const usStocks = QUICK_EQUITY_CATALOG.filter((e) => e.market === 'US');

  const pickPair = (arr: QuickCatalogEquity[], offset: number): QuickCatalogEquity[] => {
    if (arr.length <= 2) return arr;
    const idx1 = (seed + offset) % arr.length;
    const idx2 = (idx1 + 1 + ((seed >>> 3) % (arr.length - 1))) % arr.length;
    return [arr[idx1], arr[idx2]];
  };

  const movers = [...pickPair(usStocks, 0), ...pickPair(inStocks, 2)];

  const promptPool = [
    'Compare AAPL vs NVDA margins',
    'Check TCS 5Y FCF trend',
    `Run sensitivity on active ${activeCompanyTicker} DCF`,
    'Explain RELIANCE leverage & net debt trend',
    'Summarise key earnings-quality & Beneish flags',
    'Compare MSFT vs INFY return on equity',
  ];
  const pStart = seed % promptPool.length;
  const prompts = [0, 1, 2].map((i) => promptPool[(pStart + i) % promptPool.length]);

  return { dateKey, movers, prompts };
}

export function loadDailyRadar(activeCompanyTicker = 'SIL'): DailyRadarCache {
  const today = getTodayDateKey();
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(DAILY_RADAR_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as DailyRadarCache;
        if (parsed?.dateKey === today && Array.isArray(parsed.movers) && parsed.movers.length > 0) {
          return parsed;
        }
      }
    } catch {
      // regenerate cleanly
    }
  }
  const fresh = buildDailyRadarForDate(today, activeCompanyTicker);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DAILY_RADAR_KEY, JSON.stringify(fresh));
    } catch {
      // ignore storage quota errors
    }
  }
  return fresh;
}

export function readRecentSearches(): RecentSearchItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_RECENT_SEARCHES) : [];
  } catch {
    return [];
  }
}

export function writeRecentSearches(items: RecentSearchItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(items.slice(0, MAX_RECENT_SEARCHES)));
  } catch {
    // ignore storage errors
  }
}

export function addRecentSearch(
  existing: RecentSearchItem[],
  item: Omit<RecentSearchItem, 'id' | 'timestamp'>,
): RecentSearchItem[] {
  const cleanKey = (item.ticker || item.query).trim().toLowerCase();
  if (!cleanKey) return existing;
  const filtered = existing.filter(
    (entry) => (entry.ticker || entry.query).trim().toLowerCase() !== cleanKey,
  );
  const next: RecentSearchItem[] = [
    {
      ...item,
      id: `${cleanKey}-${Date.now()}`,
      timestamp: Date.now(),
    },
    ...filtered,
  ].slice(0, MAX_RECENT_SEARCHES);
  return next;
}

export function removeRecentSearchById(
  existing: RecentSearchItem[],
  id: string,
): RecentSearchItem[] {
  return existing.filter((item) => item.id !== id);
}

export function estimateDeltaPctFromSeed(ticker: string): number {
  const h = hashSeed(`delta-${ticker}`);
  const val = ((h % 560) - 240) / 100; // -2.40% to +3.19%
  return Math.abs(val) < 0.08 ? 0.42 : Number(val.toFixed(2));
}

export interface ScopeFilterCandidate {
  ticker?: string;
  exchange?: string;
  currency?: string;
  market?: string;
  isIllustrativeDemo?: boolean;
  hasWebSources?: boolean;
}

export function isIndianEquity(item: ScopeFilterCandidate): boolean {
  const exchange = (item.exchange ?? '').toUpperCase().trim();
  const ticker = (item.ticker ?? '').toUpperCase().trim();
  const currency = (item.currency ?? '').toUpperCase().trim();
  if (exchange === 'NSE' || exchange === 'BSE') return true;
  if (ticker.endsWith('.NS') || ticker.endsWith('.BO')) return true;
  if (currency === 'INR' && exchange !== 'NYSE' && exchange !== 'NASDAQ') return true;
  return false;
}

export function isUsEquity(item: ScopeFilterCandidate): boolean {
  const exchange = (item.exchange ?? '').toUpperCase().trim();
  const ticker = (item.ticker ?? '').toUpperCase().trim();
  const currency = (item.currency ?? '').toUpperCase().trim();
  if (ticker.endsWith('.NS') || ticker.endsWith('.BO')) return false;
  if (exchange === 'NYSE' || exchange === 'NASDAQ') return true;
  if (currency === 'USD' && exchange !== 'NSE' && exchange !== 'BSE') return true;
  return false;
}

export function isUserPrivateReport(item: ScopeFilterCandidate): boolean {
  if (item.isIllustrativeDemo) return false;
  if (item.hasWebSources) return false;
  const exchange = (item.exchange ?? '').toUpperCase().trim();
  if (['NASDAQ', 'NYSE', 'NSE', 'BSE'].includes(exchange)) return false;
  return true;
}

export function matchesEquityScope(
  item: ScopeFilterCandidate,
  scope: SearchScopeTab,
): boolean {
  if (scope === 'all') return true;
  if (scope === 'IN') return isIndianEquity(item);
  if (scope === 'US') return isUsEquity(item);
  if (scope === 'reports') return isUserPrivateReport(item);
  return false;
}

