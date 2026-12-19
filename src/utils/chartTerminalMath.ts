export type ChartTimeframe = '1m' | '5m' | '15m' | '1H' | '4H' | '1D' | '1W' | '1M' | '1Y';
export type ChartSeriesType = 'candles' | 'hollow' | 'heikin' | 'line' | 'area' | 'bars';
export type DrawingTool =
  | 'crosshair'
  | 'trendline'
  | 'hray'
  | 'channel'
  | 'fib'
  | 'longpos'
  | 'shortpos'
  | 'measure'
  | 'text'
  | 'erase';

export interface OhlcCandle {
  index: number;
  label: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface ChartDrawing {
  id: string;
  type: Exclude<DrawingTool, 'crosshair' | 'erase'>;
  p1: { index: number; price: number };
  p2?: { index: number; price: number };
  stopPrice?: number;
  targetPrice?: number;
  text?: string;
  hidden?: boolean;
}

export const INTRADAY_TIMEFRAMES: ChartTimeframe[] = ['1m', '5m', '15m', '1H', '4H'];
export const SWING_TIMEFRAMES: ChartTimeframe[] = ['1D', '1W', '1M', '1Y'];
export const TIMEFRAMES: ChartTimeframe[] = [...INTRADAY_TIMEFRAMES, ...SWING_TIMEFRAMES];

export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] as const;

export const CHART_SERIES_OPTIONS: Array<{ id: ChartSeriesType; label: string }> = [
  { id: 'candles', label: 'Candles' },
  { id: 'hollow', label: 'Hollow Candles' },
  { id: 'heikin', label: 'Heikin Ashi' },
  { id: 'line', label: 'Line' },
  { id: 'area', label: 'Area' },
  { id: 'bars', label: 'OHLC Bars' },
];

export interface IndexBenchmark {
  id: string;
  ticker: string;
  name: string;
  exchange: 'NSE' | 'BSE' | 'INDEX';
  market: 'IN' | 'US';
  spot: number;
  currency: 'INR' | 'USD';
  sector: string;
}

export const SIMULATED_INDICES: IndexBenchmark[] = [
  {
    id: 'idx-nifty50',
    ticker: 'NIFTY50',
    name: 'NIFTY 50 Index',
    exchange: 'NSE',
    market: 'IN',
    spot: 24685.4,
    currency: 'INR',
    sector: 'Broad Market Index',
  },
  {
    id: 'idx-banknifty',
    ticker: 'BANKNIFTY',
    name: 'NIFTY Bank Index',
    exchange: 'NSE',
    market: 'IN',
    spot: 52840.2,
    currency: 'INR',
    sector: 'Banking Index',
  },
  {
    id: 'idx-sensex',
    ticker: 'SENSEX',
    name: 'S&P BSE Sensex',
    exchange: 'BSE',
    market: 'IN',
    spot: 81492.75,
    currency: 'INR',
    sector: 'Broad Market Index',
  },
  {
    id: 'idx-spx',
    ticker: 'SPX',
    name: 'S&P 500 Index',
    exchange: 'INDEX',
    market: 'US',
    spot: 6042.15,
    currency: 'USD',
    sector: 'US Large Cap Index',
  },
  {
    id: 'idx-ndx',
    ticker: 'NDX',
    name: 'NASDAQ 100 Index',
    exchange: 'INDEX',
    market: 'US',
    spot: 21584.6,
    currency: 'USD',
    sector: 'US Tech Index',
  },
];

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const TIMEFRAME_VOLATILITY: Record<ChartTimeframe, number> = {
  '1m': 0.0022,
  '5m': 0.0042,
  '15m': 0.0068,
  '1H': 0.011,
  '4H': 0.0155,
  '1D': 0.021,
  '1W': 0.036,
  '1M': 0.062,
  '1Y': 0.145,
};

function formatCandleLabel(timeframe: ChartTimeframe, idx: number, total: number): string {
  const offset = total - 1 - idx;
  const now = new Date(2026, 11, 19, 15, 30);
  if (timeframe === '1m' || timeframe === '5m' || timeframe === '15m') {
    const stepMin = timeframe === '1m' ? 1 : timeframe === '5m' ? 5 : 15;
    const d = new Date(now.getTime() - offset * stepMin * 60_000);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  if (timeframe === '1H' || timeframe === '4H') {
    const stepHrs = timeframe === '1H' ? 1 : 4;
    const d = new Date(now.getTime() - offset * stepHrs * 3600_000);
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:00`;
  }
  if (timeframe === '1D') {
    const d = new Date(now.getTime() - offset * 86_400_000);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  if (timeframe === '1W') {
    const d = new Date(now.getTime() - offset * 7 * 86_400_000);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  if (timeframe === '1M') {
    const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
  }
  return `${now.getFullYear() - offset}`;
}

/**
 * Generates deterministic simulated OHLCV candles anchored to the company's reported share price.
 * Clearly surfaced as "Delayed / Simulated Feed" in the terminal UI.
 */
export function generateSimulatedOhlcv(
  ticker: string,
  anchorPrice: number,
  timeframe: ChartTimeframe,
  count = 120,
): OhlcCandle[] {
  const safeAnchor = Number.isFinite(anchorPrice) && anchorPrice > 0 ? anchorPrice : 100;
  const vol = TIMEFRAME_VOLATILITY[timeframe] ?? 0.015;
  const rand = mulberry32(hashSeed(`${ticker.toUpperCase()}::${timeframe}`));
  const closes: number[] = new Array(count);
  closes[count - 1] = safeAnchor;

  let driftBias = (rand() - 0.46) * vol * 0.28;
  for (let i = count - 2; i >= 0; i -= 1) {
    if (i % 18 === 0) {
      driftBias = (rand() - 0.47) * vol * 0.35;
    }
    const shock = (rand() - 0.5) * 2 * vol + driftBias;
    const prev = closes[i + 1] / (1 + shock);
    closes[i] = Math.max(safeAnchor * 0.2, prev);
  }

  const candles: OhlcCandle[] = [];
  for (let i = 0; i < count; i += 1) {
    const close = closes[i];
    const open = i === 0 ? close * (1 + (rand() - 0.5) * vol * 0.5) : closes[i - 1];
    const bodyMax = Math.max(open, close);
    const bodyMin = Math.min(open, close);
    const wickUp = rand() * vol * 0.9 * bodyMax;
    const wickDown = rand() * vol * 0.9 * bodyMin;
    const high = bodyMax + wickUp;
    const low = Math.max(0.01, bodyMin - wickDown);
    const bodyMove = Math.abs(close - open) / Math.max(open, 0.01);
    const baseVol = 450_000 + (hashSeed(ticker) % 1_900_000);
    const volume = Math.round(baseVol * (0.45 + rand() * 1.1 + (bodyMove / vol) * 1.25));

    candles.push({
      index: i,
      label: formatCandleLabel(timeframe, i, count),
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
      volume,
    });
  }

  return candles;
}

export function toHeikinAshi(candles: OhlcCandle[]): OhlcCandle[] {
  const out: OhlcCandle[] = [];
  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    const haClose = (c.open + c.high + c.low + c.close) / 4;
    const prev = out[i - 1];
    const haOpen = prev ? (prev.open + prev.close) / 2 : (c.open + c.close) / 2;
    const haHigh = Math.max(c.high, haOpen, haClose);
    const haLow = Math.min(c.low, haOpen, haClose);
    out.push({
      ...c,
      open: Number(haOpen.toFixed(2)),
      high: Number(haHigh.toFixed(2)),
      low: Number(haLow.toFixed(2)),
      close: Number(haClose.toFixed(2)),
    });
  }
  return out;
}

export function computeSma(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (period <= 0) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function computeEma(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;
  const k = 2 / (period + 1);
  let seedSum = 0;
  for (let i = 0; i < period; i += 1) seedSum += values[i];
  let ema = seedSum / period;
  out[period - 1] = ema;
  for (let i = period; i < values.length; i += 1) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

export function computeVwap(candles: OhlcCandle[]): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  let cumPv = 0;
  let cumV = 0;
  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    const tp = (c.high + c.low + c.close) / 3;
    cumPv += tp * c.volume;
    cumV += c.volume;
    out[i] = cumV > 0 ? cumPv / cumV : null;
  }
  return out;
}

export function computeBollingerBands(
  values: number[],
  period = 20,
  mult = 2,
): { upper: Array<number | null>; middle: Array<number | null>; lower: Array<number | null> } {
  const middle = computeSma(values, period);
  const upper: Array<number | null> = new Array(values.length).fill(null);
  const lower: Array<number | null> = new Array(values.length).fill(null);

  for (let i = period - 1; i < values.length; i += 1) {
    const mean = middle[i];
    if (mean === null) continue;
    let sqSum = 0;
    for (let j = i - period + 1; j <= i; j += 1) {
      const d = values[j] - mean;
      sqSum += d * d;
    }
    const std = Math.sqrt(sqSum / period);
    upper[i] = mean + mult * std;
    lower[i] = mean - mult * std;
  }

  return { upper, middle, lower };
}

export function computeRsi(values: number[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length <= period) return out;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i += 1) {
    const delta = values[i] - values[i - 1];
    if (delta >= 0) gainSum += delta;
    else lossSum -= delta;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < values.length; i += 1) {
    const delta = values[i] - values[i - 1];
    const gain = delta > 0 ? delta : 0;
    const loss = delta < 0 ? -delta : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }

  return out;
}

export function computeMacd(
  values: number[],
  fast = 12,
  slow = 26,
  signalPeriod = 9,
): {
  macd: Array<number | null>;
  signal: Array<number | null>;
  histogram: Array<number | null>;
} {
  const emaFast = computeEma(values, fast);
  const emaSlow = computeEma(values, slow);
  const macd: Array<number | null> = values.map((_, i) => {
    const f = emaFast[i];
    const s = emaSlow[i];
    return f !== null && s !== null ? f - s : null;
  });

  const validMacd: number[] = [];
  const validIndices: number[] = [];
  macd.forEach((v, idx) => {
    if (v !== null) {
      validMacd.push(v);
      validIndices.push(idx);
    }
  });
  const sigVals = computeEma(validMacd, signalPeriod);
  const signal: Array<number | null> = new Array(values.length).fill(null);
  validIndices.forEach((origIdx, k) => {
    signal[origIdx] = sigVals[k];
  });

  const histogram: Array<number | null> = values.map((_, i) => {
    const m = macd[i];
    const s = signal[i];
    return m !== null && s !== null ? m - s : null;
  });

  return { macd, signal, histogram };
}

export function computeAtr(candles: OhlcCandle[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  if (candles.length <= period) return out;
  const trs: number[] = [];
  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    if (i === 0) {
      trs.push(c.high - c.low);
    } else {
      const prevClose = candles[i - 1].close;
      trs.push(Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose)));
    }
  }
  let sum = 0;
  for (let i = 0; i < period; i += 1) sum += trs[i];
  let atr = sum / period;
  out[period - 1] = atr;
  for (let i = period; i < candles.length; i += 1) {
    atr = (atr * (period - 1) + trs[i]) / period;
    out[i] = atr;
  }
  return out;
}

export function computeStochastic(
  candles: OhlcCandle[],
  kPeriod = 14,
  dPeriod = 3,
): { k: Array<number | null>; d: Array<number | null> } {
  const k: Array<number | null> = new Array(candles.length).fill(null);
  for (let i = kPeriod - 1; i < candles.length; i += 1) {
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - kPeriod + 1; j <= i; j += 1) {
      if (candles[j].high > hi) hi = candles[j].high;
      if (candles[j].low < lo) lo = candles[j].low;
    }
    const span = hi - lo;
    k[i] = span > 0 ? ((candles[i].close - lo) / span) * 100 : 50;
  }
  const d: Array<number | null> = new Array(candles.length).fill(null);
  for (let i = kPeriod - 1 + dPeriod - 1; i < candles.length; i += 1) {
    let sum = 0;
    let ok = true;
    for (let j = i - dPeriod + 1; j <= i; j += 1) {
      const v = k[j];
      if (v === null) {
        ok = false;
        break;
      }
      sum += v;
    }
    if (ok) d[i] = sum / dPeriod;
  }
  return { k, d };
}

export function computeFibRetracements(
  priceA: number,
  priceB: number,
): Array<{ ratio: number; label: string; price: number }> {
  const high = Math.max(priceA, priceB);
  const low = Math.min(priceA, priceB);
  const span = high - low;
  return FIB_LEVELS.map((ratio) => ({
    ratio,
    label: `${(ratio * 100).toFixed(1)}%`,
    price: Number((high - span * ratio).toFixed(2)),
  }));
}

export interface TechnicalSentimentSummary {
  score: number; // -1 to +1
  label: 'Strong Sell' | 'Sell' | 'Neutral' | 'Buy' | 'Strong Buy';
  buyCount: number;
  sellCount: number;
  neutralCount: number;
}

export function computeSymbolTechnicalSentiment(candles: OhlcCandle[]): TechnicalSentimentSummary {
  if (candles.length < 30) {
    return { score: 0, label: 'Neutral', buyCount: 0, sellCount: 0, neutralCount: 1 };
  }
  const closes = candles.map((c) => c.close);
  const last = closes[closes.length - 1];
  const sma20 = computeSma(closes, 20)[closes.length - 1];
  const ema20 = computeEma(closes, 20)[closes.length - 1];
  const ema50 = computeEma(closes, 50)[closes.length - 1];
  const rsi = computeRsi(closes, 14)[closes.length - 1];
  const { histogram } = computeMacd(closes);
  const macdHist = histogram[closes.length - 1];
  const { k } = computeStochastic(candles);
  const stochK = k[closes.length - 1];

  let buyCount = 0;
  let sellCount = 0;
  let neutralCount = 0;

  const vote = (signal: 'buy' | 'sell' | 'neutral') => {
    if (signal === 'buy') buyCount += 1;
    else if (signal === 'sell') sellCount += 1;
    else neutralCount += 1;
  };

  if (sma20 !== null) vote(last > sma20 * 1.002 ? 'buy' : last < sma20 * 0.998 ? 'sell' : 'neutral');
  if (ema20 !== null) vote(last > ema20 * 1.002 ? 'buy' : last < ema20 * 0.998 ? 'sell' : 'neutral');
  if (ema50 !== null) vote(last > ema50 * 1.004 ? 'buy' : last < ema50 * 0.996 ? 'sell' : 'neutral');
  if (rsi !== null) vote(rsi > 55 && rsi < 75 ? 'buy' : rsi < 45 && rsi > 25 ? 'sell' : 'neutral');
  if (macdHist !== null) vote(macdHist > 0 ? 'buy' : macdHist < 0 ? 'sell' : 'neutral');
  if (stochK !== null) vote(stochK > 55 && stochK < 80 ? 'buy' : stochK < 45 && stochK > 20 ? 'sell' : 'neutral');

  const total = Math.max(1, buyCount + sellCount + neutralCount);
  const score = (buyCount - sellCount) / total;
  let label: TechnicalSentimentSummary['label'] = 'Neutral';
  if (score >= 0.6) label = 'Strong Buy';
  else if (score >= 0.2) label = 'Buy';
  else if (score <= -0.6) label = 'Strong Sell';
  else if (score <= -0.2) label = 'Sell';

  return { score, label, buyCount, sellCount, neutralCount };
}

export function exportCandlesCsv(ticker: string, timeframe: ChartTimeframe, candles: OhlcCandle[]): string {
  const header = 'Index,Timestamp,Open,High,Low,Close,Volume';
  const rows = candles.map(
    (c) => `${c.index},"${c.label}",${c.open.toFixed(2)},${c.high.toFixed(2)},${c.low.toFixed(2)},${c.close.toFixed(2)},${c.volume}`,
  );
  return [`# Finlytics Export: ${ticker} (${timeframe})`, header, ...rows].join('\n');
}

export interface TechnicalIndicatorRow {
  name: string;
  value: string;
  action: 'Buy' | 'Neutral' | 'Sell';
}

export interface TechnicalGaugeReport {
  score: number; // -1 to +1
  label: 'Strong Sell' | 'Sell' | 'Neutral' | 'Buy' | 'Strong Buy';
  buyCount: number;
  neutralCount: number;
  sellCount: number;
  oscillators: TechnicalIndicatorRow[];
  movingAverages: TechnicalIndicatorRow[];
}

export function computeTechnicalGauge(candles: OhlcCandle[]): TechnicalGaugeReport {
  if (candles.length < 25) {
    return {
      score: 0,
      label: 'Neutral',
      buyCount: 0,
      neutralCount: 1,
      sellCount: 0,
      oscillators: [],
      movingAverages: [],
    };
  }
  const closes = candles.map((c) => c.close);
  const lastIdx = closes.length - 1;
  const last = closes[lastIdx];

  const rsi = computeRsi(closes, 14)[lastIdx];
  const macd = computeMacd(closes, 12, 26, 9);
  const macdVal = macd.macd[lastIdx];
  const macdSig = macd.signal[lastIdx];
  const mom10 = lastIdx >= 10 ? closes[lastIdx] - closes[lastIdx - 10] : null;
  const stoch = computeStochastic(candles, 14, 3);
  const stochK = stoch.k[lastIdx];

  const ema20 = computeEma(closes, 20)[lastIdx];
  const sma50 = computeSma(closes, 50)[lastIdx];
  const ema200 = computeEma(closes, Math.min(200, Math.max(60, Math.floor(closes.length * 0.85))))[lastIdx];

  const oscillators: TechnicalIndicatorRow[] = [];
  const movingAverages: TechnicalIndicatorRow[] = [];

  if (rsi != null && Number.isFinite(rsi)) {
    const action = rsi >= 55 && rsi <= 72 ? 'Buy' : rsi <= 45 && rsi >= 28 ? 'Sell' : rsi > 72 ? 'Sell' : rsi < 28 ? 'Buy' : 'Neutral';
    oscillators.push({ name: 'RSI (14)', value: rsi.toFixed(1), action });
  }
  if (macdVal != null && macdSig != null) {
    const diff = macdVal - macdSig;
    oscillators.push({
      name: 'MACD (12, 26)',
      value: macdVal.toFixed(2),
      action: diff > 0.01 ? 'Buy' : diff < -0.01 ? 'Sell' : 'Neutral',
    });
  }
  if (mom10 != null && Number.isFinite(mom10)) {
    oscillators.push({
      name: 'Momentum (10)',
      value: `${mom10 >= 0 ? '+' : ''}${mom10.toFixed(2)}`,
      action: mom10 > 0 ? 'Buy' : mom10 < 0 ? 'Sell' : 'Neutral',
    });
  }
  if (stochK != null && Number.isFinite(stochK)) {
    oscillators.push({
      name: 'Stochastic (14, 3)',
      value: stochK.toFixed(1),
      action: stochK > 55 && stochK < 82 ? 'Buy' : stochK < 45 && stochK > 18 ? 'Sell' : 'Neutral',
    });
  }

  const pushMa = (name: string, val: number | null) => {
    if (val == null || !Number.isFinite(val)) return;
    const action = last > val * 1.0015 ? 'Buy' : last < val * 0.9985 ? 'Sell' : 'Neutral';
    movingAverages.push({ name, value: val.toFixed(2), action });
  };
  pushMa('EMA (20)', ema20);
  pushMa('SMA (50)', sma50);
  pushMa(closes.length >= 200 ? 'EMA (200)' : 'EMA (Long)', ema200);

  const all = [...oscillators, ...movingAverages];
  const buyCount = all.filter((r) => r.action === 'Buy').length;
  const sellCount = all.filter((r) => r.action === 'Sell').length;
  const neutralCount = all.filter((r) => r.action === 'Neutral').length;
  const score = (buyCount - sellCount) / Math.max(1, all.length);

  let label: TechnicalGaugeReport['label'] = 'Neutral';
  if (score >= 0.55) label = 'Strong Buy';
  else if (score >= 0.18) label = 'Buy';
  else if (score <= -0.55) label = 'Strong Sell';
  else if (score <= -0.18) label = 'Sell';

  return { score, label, buyCount, neutralCount, sellCount, oscillators, movingAverages };
}

export interface CorporateEventMarker {
  id: string;
  candleIndex: number;
  kind: 'E' | 'D';
  beat?: boolean;
  title: string;
  summary: string;
  dateLabel: string;
  geminiPrompt: string;
}

export function generateCorporateEvents(
  ticker: string,
  candles: OhlcCandle[],
  currencySymbol: string,
): CorporateEventMarker[] {
  if (candles.length < 40) return [];
  const seed = hashSeed(`${ticker}::events`);
  const rand = mulberry32(seed);
  const lastPrice = candles[candles.length - 1]?.close ?? 100;
  const baseEps = Number(Math.max(0.4, lastPrice * 0.011).toFixed(2));
  const quarters = ['Q1 FY26', 'Q2 FY26', 'Q3 FY26'];

  const events: CorporateEventMarker[] = [];
  const ePositions = [
    Math.floor(candles.length * 0.22),
    Math.floor(candles.length * 0.52),
    Math.floor(candles.length * 0.8),
  ];

  ePositions.forEach((idx, i) => {
    const c = candles[idx];
    if (!c) return;
    const est = Number((baseEps * (0.9 + i * 0.05 + rand() * 0.1)).toFixed(2));
    const surprisePct = Number(((rand() - 0.32) * 18).toFixed(1));
    const actual = Number((est * (1 + surprisePct / 100)).toFixed(2));
    const beat = surprisePct >= 0;
    const q = quarters[i] ?? `Q${i + 1} FY26`;
    events.push({
      id: `evt-e-${ticker}-${idx}`,
      candleIndex: idx,
      kind: 'E',
      beat,
      title: `${q} Earnings`,
      summary: `EPS Est ${currencySymbol}${est.toFixed(2)} vs Actual ${currencySymbol}${actual.toFixed(2)} (${beat ? '+' : ''}${surprisePct.toFixed(1)}% ${beat ? 'Beat' : 'Miss'})`,
      dateLabel: c.label,
      geminiPrompt: `Analyze ${ticker}'s ${q} earnings (${beat ? 'beat' : 'miss'} of ${surprisePct >= 0 ? '+' : ''}${surprisePct.toFixed(1)}% vs EPS estimate ${currencySymbol}${est.toFixed(2)}), key margin drivers, and forward guidance risks.`,
    });
  });

  const dIdx = Math.floor(candles.length * 0.67);
  const dc = candles[dIdx];
  if (dc) {
    const divAmt = Number(Math.max(0.25, lastPrice * 0.0085).toFixed(2));
    events.push({
      id: `evt-d-${ticker}-${dIdx}`,
      candleIndex: dIdx,
      kind: 'D',
      title: 'Dividend Ex-Date',
      summary: `Cash Dividend ${currencySymbol}${divAmt.toFixed(2)} / share · Ex-date ${dc.label}`,
      dateLabel: dc.label,
      geminiPrompt: `Evaluate ${ticker}'s dividend sustainability, payout ratio, and free cash flow coverage after the ${currencySymbol}${divAmt.toFixed(2)}/share dividend.`,
    });
  }

  return events.sort((a, b) => a.candleIndex - b.candleIndex);
}

export function buildSparklinePath(values: number[], width = 48, height = 18): string {
  if (values.length < 2) return '';
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const span = Math.max(1e-6, hi - lo);
  const pad = 2;
  const usableH = Math.max(2, height - pad * 2);
  return values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const y = pad + (1 - (v - lo) / span) * usableH;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export function buildGeminiChartContextPrompt(params: {
  ticker: string;
  timeframe: ChartTimeframe;
  currencySymbol: string;
  candle: OhlcCandle;
  indicatorsSummary: string[];
  gaugeLabel: string;
  openPositionText?: string;
}): string {
  const lines = [
    `Chart Setup Handoff — ${params.ticker} (${params.timeframe})`,
    `Latest OHLCV: O ${params.currencySymbol}${params.candle.open.toFixed(2)}, H ${params.currencySymbol}${params.candle.high.toFixed(2)}, L ${params.currencySymbol}${params.candle.low.toFixed(2)}, C ${params.currencySymbol}${params.candle.close.toFixed(2)}, Vol ${formatCompactVolume(params.candle.volume)}`,
    `Technicals Gauge: ${params.gaugeLabel}`,
  ];
  if (params.indicatorsSummary.length > 0) {
    lines.push(`Active Indicators: ${params.indicatorsSummary.join(' | ')}`);
  }
  if (params.openPositionText) {
    lines.push(`Open Paper Position: ${params.openPositionText}`);
  }
  lines.push(
    'Please assess the current market structure, key support/resistance levels, risk/reward setup, and whether fundamentals confirm this price action.',
  );
  return lines.join('\n');
}

export function formatCompactVolume(vol: number): string {
  if (!Number.isFinite(vol)) return '—';
  if (vol >= 1e9) return `${(vol / 1e9).toFixed(2)}B`;
  if (vol >= 1e6) return `${(vol / 1e6).toFixed(2)}M`;
  if (vol >= 1e3) return `${(vol / 1e3).toFixed(1)}K`;
  return String(Math.round(vol));
}
