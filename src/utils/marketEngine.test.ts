import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DUMMY_DEMO_TICKERS,
  FLAGSHIP_COMPANIES,
  FLAGSHIP_INSTRUMENTS,
  isDummyDemoCompany,
} from '../data/flagshipMarkets.ts';
import {
  buildInitialQuotes,
  buildOverviewSeries,
  formatIstClock,
  getMarketStatus,
  tickQuotes,
} from './marketEngine.ts';

test('flagship universe contains all 26 required symbols and zero dummy tickers', () => {
  assert.equal(FLAGSHIP_INSTRUMENTS.length, 26);
  assert.equal(FLAGSHIP_COMPANIES.length, 26);

  const tickers = new Set(FLAGSHIP_INSTRUMENTS.map((x) => x.ticker));
  const required = [
    'RELIANCE', 'TCS', 'HDFCBANK', 'INFY', 'ICICIBANK', 'BHARTIARTL',
    'ITC', 'LT', 'SBIN', 'TATAMOTORS', 'ZOMATO', 'BAJFINANCE',
    'NVDA', 'AAPL', 'MSFT', 'GOOGL', 'AMZN', 'META', 'TSLA', 'JPM',
    'NIFTY 50', 'SENSEX', 'BANKNIFTY', 'INDIA VIX', 'NASDAQ 100', 'S&P 500',
  ];
  for (const sym of required) {
    assert.ok(tickers.has(sym), `Missing flagship symbol: ${sym}`);
  }
  for (const dummy of DUMMY_DEMO_TICKERS) {
    assert.equal(tickers.has(dummy), false, `Dummy ticker leaked: ${dummy}`);
  }
  assert.equal(isDummyDemoCompany({ ticker: 'SIL', isIllustrativeDemo: false }), true);
  assert.equal(isDummyDemoCompany({ ticker: 'RELIANCE', isIllustrativeDemo: false }), false);
});

test('tickQuotes updates prices within realistic micro-tick bounds and maintains sparkline length', () => {
  const initial = buildInitialQuotes(FLAGSHIP_INSTRUMENTS);
  const rel0 = initial['flagship-reliance'];
  assert.equal(rel0.sparkline.length, 20);

  let s = 42;
  const detRng = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };

  const ticked = tickQuotes(initial, detRng, 1.0);
  const rel1 = ticked['flagship-reliance'];
  assert.equal(rel1.sparkline.length, 20);
  assert.equal(rel1.tickSeq, 1);
  assert.equal(rel1.sparkline[rel1.sparkline.length - 1], rel1.price);
  assert.ok(rel1.price >= rel1.prevClose * 0.94 && rel1.price <= rel1.prevClose * 1.07);
  assert.ok(Number.isFinite(rel1.changePct));
});

test('formatIstClock and getMarketStatus return valid labels', () => {
  const sample = new Date('2026-12-18T05:00:00Z'); // 10:30 IST Friday
  const clock = formatIstClock(sample);
  assert.match(clock, /^\d{2}:\d{2}:\d{2}$/);

  const status = getMarketStatus(sample);
  assert.equal(status.nseLive, true);
  assert.equal(status.primaryBadge, 'NSE LIVE');

  const closed = getMarketStatus(new Date('2026-12-19T05:00:00Z')); // Saturday
  assert.equal(closed.nseLive, false);
});

test('buildOverviewSeries anchors final point to live quote price', () => {
  const initial = buildInitialQuotes(FLAGSHIP_INSTRUMENTS);
  const nifty = initial['flagship-nifty50'];
  const series = buildOverviewSeries(nifty, '1D');
  assert.equal(series.length, 48);
  assert.equal(series[series.length - 1].price, nifty.price);
  assert.ok(series.every((p) => Number.isFinite(p.price) && p.price > 0));
});
