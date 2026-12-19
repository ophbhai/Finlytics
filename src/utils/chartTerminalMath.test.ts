import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeAtr,
  computeBollingerBands,
  computeEma,
  computeFibRetracements,
  computeMacd,
  computeRsi,
  computeSma,
  computeStochastic,
  computeSymbolTechnicalSentiment,
  computeVwap,
  exportCandlesCsv,
  generateSimulatedOhlcv,
  toHeikinAshi,
} from './chartTerminalMath.ts';

describe('chartTerminalMath', () => {
  it('generates deterministic OHLCV candles anchored to spot price across 4H and 1Y', () => {
    const a = generateSimulatedOhlcv('RELIANCE', 2950, '1D', 60);
    const b = generateSimulatedOhlcv('RELIANCE', 2950, '1D', 60);
    const h4 = generateSimulatedOhlcv('RELIANCE', 2950, '4H', 40);
    const y1 = generateSimulatedOhlcv('RELIANCE', 2950, '1Y', 20);
    assert.equal(a.length, 60);
    assert.equal(h4.length, 40);
    assert.equal(y1.length, 20);
    assert.deepEqual(a, b);
    assert.equal(a[a.length - 1].close, 2950);
    for (const c of a) {
      assert.ok(c.high >= Math.max(c.open, c.close));
      assert.ok(c.low <= Math.min(c.open, c.close));
      assert.ok(c.volume > 0);
    }
  });

  it('computes SMA, EMA, Bollinger Bands, and RSI cleanly without NaN', () => {
    const prices = Array.from({ length: 40 }, (_, i) => 100 + i * 1.5);
    const sma = computeSma(prices, 20);
    const ema = computeEma(prices, 10);
    const bb = computeBollingerBands(prices, 20, 2);
    const rsi = computeRsi(prices, 14);

    assert.equal(sma[18], null);
    assert.ok(typeof sma[19] === 'number' && Number.isFinite(sma[19]));
    assert.ok(typeof ema[39] === 'number' && Number.isFinite(ema[39]));
    assert.ok(bb.upper[39]! > bb.middle[39]! && bb.middle[39]! > bb.lower[39]!);
    assert.equal(rsi[39], 100);
  });

  it('computes Heikin Ashi, VWAP, MACD, ATR, Stochastic, and Sentiment without NaN', () => {
    const candles = generateSimulatedOhlcv('NVDA', 138.6, '1D', 80);
    const ha = toHeikinAshi(candles);
    assert.equal(ha.length, candles.length);
    for (const c of ha) {
      assert.ok(c.high >= Math.max(c.open, c.close));
      assert.ok(c.low <= Math.min(c.open, c.close));
    }

    const vwap = computeVwap(candles);
    assert.ok(typeof vwap[79] === 'number' && Number.isFinite(vwap[79]));

    const closes = candles.map((c) => c.close);
    const macd = computeMacd(closes);
    assert.ok(typeof macd.macd[79] === 'number' && Number.isFinite(macd.macd[79]));
    assert.ok(typeof macd.signal[79] === 'number' && Number.isFinite(macd.signal[79]));
    assert.ok(typeof macd.histogram[79] === 'number' && Number.isFinite(macd.histogram[79]));

    const atr = computeAtr(candles, 14);
    assert.ok(typeof atr[79] === 'number' && atr[79]! > 0);

    const stoch = computeStochastic(candles, 14, 3);
    assert.ok(typeof stoch.k[79] === 'number' && stoch.k[79]! >= 0 && stoch.k[79]! <= 100);
    assert.ok(typeof stoch.d[79] === 'number' && stoch.d[79]! >= 0 && stoch.d[79]! <= 100);

    const sentiment = computeSymbolTechnicalSentiment(candles);
    assert.ok(sentiment.score >= -1 && sentiment.score <= 1);
    assert.ok(['Strong Sell', 'Sell', 'Neutral', 'Buy', 'Strong Buy'].includes(sentiment.label));

    const csv = exportCandlesCsv('NVDA', '1D', candles.slice(0, 3));
    assert.ok(csv.includes('Index,Timestamp,Open,High,Low,Close,Volume'));
    assert.ok(csv.split('\n').length === 5);
  });

  it('computes standard Fibonacci retracement levels between high and low', () => {
    const levels = computeFibRetracements(100, 200);
    assert.equal(levels.length, 7);
    assert.equal(levels[0].price, 200);
    assert.equal(levels[3].price, 150);
    assert.equal(levels[6].price, 100);
  });

  it('computes technical gauge, corporate events, sparkline paths, and Gemini handoff prompt', async () => {
    const mod = await import('./chartTerminalMath.ts');
    const candles = generateSimulatedOhlcv('RELIANCE', 1294.5, '1D', 120);
    const gauge = mod.computeTechnicalGauge(candles);
    assert.ok(gauge.oscillators.length >= 3);
    assert.ok(gauge.movingAverages.length >= 2);
    assert.equal(gauge.buyCount + gauge.neutralCount + gauge.sellCount, gauge.oscillators.length + gauge.movingAverages.length);

    const events = mod.generateCorporateEvents('RELIANCE', candles, '₹');
    assert.equal(events.length, 4);
    assert.equal(events.filter((e) => e.kind === 'E').length, 3);
    assert.equal(events.filter((e) => e.kind === 'D').length, 1);

    const spark = mod.buildSparklinePath([10, 12, 11, 14, 15], 48, 18);
    assert.ok(spark.startsWith('M0.0,'));

    const prompt = mod.buildGeminiChartContextPrompt({
      ticker: 'RELIANCE',
      timeframe: '1D',
      currencySymbol: '₹',
      candle: candles[candles.length - 1],
      indicatorsSummary: ['EMA20=1280.10', 'RSI14=58.2'],
      gaugeLabel: gauge.label,
      openPositionText: 'LONG 10 @ ₹1275.00',
    });
    assert.ok(prompt.includes('RELIANCE (1D)'));
    assert.ok(prompt.includes('EMA20=1280.10'));
    assert.ok(prompt.includes('LONG 10 @ ₹1275.00'));
  });
});
