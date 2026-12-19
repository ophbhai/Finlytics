import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addRecentSearch,
  buildDailyRadarForDate,
  buildSparkline,
  getLogoUrlForTicker,
  getTickerMonogram,
  isIndianEquity,
  isUserPrivateReport,
  isUsEquity,
  matchesEquityScope,
  MAX_RECENT_SEARCHES,
  removeRecentSearchById,
  type RecentSearchItem,
} from './commandSearchHelpers.ts';

test('buildSparkline returns deterministic SVG paths matching change direction', () => {
  const up = buildSparkline('AAPL', 1.5);
  const down = buildSparkline('TCS', -0.9);
  assert.ok(up.isUp);
  assert.equal(down.isUp, false);
  assert.ok(up.linePath.startsWith('M'));
  assert.ok(up.areaPath.endsWith('Z'));
  assert.deepEqual(buildSparkline('AAPL', 1.5), up);
});

test('getLogoUrlForTicker resolves known domains via Google Favicon API and falls back cleanly', () => {
  assert.equal(getLogoUrlForTicker('AAPL'), 'https://www.google.com/s2/favicons?domain=apple.com&sz=128');
  assert.equal(getLogoUrlForTicker('RELIANCE.NS'), 'https://www.google.com/s2/favicons?domain=ril.com&sz=128');
  assert.equal(getLogoUrlForTicker('NVDA'), 'https://www.google.com/s2/favicons?domain=nvidia.com&sz=128');
  assert.equal(getLogoUrlForTicker('GOOGL'), 'https://www.google.com/s2/favicons?domain=google.com&sz=128');
  assert.equal(getLogoUrlForTicker('UNKNOWNXYZ'), null);
  assert.equal(getTickerMonogram('hdfcbank.ns'), 'HDF');
});

test('recent searches deduplicate, cap at 8, and remove cleanly', () => {
  let list: RecentSearchItem[] = [];
  for (let i = 0; i < 10; i++) {
    list = addRecentSearch(list, {
      query: `TICK${i}`,
      label: `Company ${i}`,
      ticker: `TICK${i}`,
      tab: 'all',
    });
  }
  assert.equal(list.length, MAX_RECENT_SEARCHES);
  assert.equal(list[0].ticker, 'TICK9');

  // Re-adding existing item moves it to front without duplicating
  list = addRecentSearch(list, {
    query: 'TICK4',
    label: 'Company 4',
    ticker: 'TICK4',
    tab: 'all',
  });
  assert.equal(list.length, MAX_RECENT_SEARCHES);
  assert.equal(list[0].ticker, 'TICK4');

  const idToRemove = list[0].id;
  list = removeRecentSearchById(list, idToRemove);
  assert.equal(list.length, MAX_RECENT_SEARCHES - 1);
  assert.ok(list.every((item) => item.id !== idToRemove));
});

test('buildDailyRadarForDate returns 2 US + 2 IN movers and 3 prompts deterministically by date', () => {
  const r1 = buildDailyRadarForDate('2026-12-18', 'SIL');
  const r2 = buildDailyRadarForDate('2026-12-18', 'SIL');
  assert.deepEqual(r1, r2);
  assert.equal(r1.movers.length, 4);
  assert.equal(r1.movers.filter((m) => m.market === 'US').length, 2);
  assert.equal(r1.movers.filter((m) => m.market === 'IN').length, 2);
  assert.equal(r1.prompts.length, 3);
});

test('strict equity scope filters isolate India, US, and private user reports', () => {
  const aapl = { ticker: 'AAPL', exchange: 'NASDAQ', currency: 'USD', isIllustrativeDemo: false, hasWebSources: true };
  const nvda = { ticker: 'NVDA', exchange: 'NASDAQ', currency: 'USD', isIllustrativeDemo: false, hasWebSources: false };
  const reliance = { ticker: 'RELIANCE.NS', exchange: 'NSE', currency: 'INR', isIllustrativeDemo: false, hasWebSources: true };
  const tcs = { ticker: 'TCS', exchange: 'NSE', currency: 'INR', isIllustrativeDemo: false, hasWebSources: false };
  const silDemo = { ticker: 'SIL', exchange: '', currency: 'INR', isIllustrativeDemo: true, hasWebSources: false };
  const uploadedPrivate = { ticker: 'ACME', exchange: '', currency: 'INR', isIllustrativeDemo: false, hasWebSources: false };

  // India scope strictly includes Indian equities and excludes US
  assert.equal(isIndianEquity(reliance), true);
  assert.equal(isIndianEquity(tcs), true);
  assert.equal(isIndianEquity(aapl), false);
  assert.equal(isIndianEquity(nvda), false);
  assert.equal(matchesEquityScope(aapl, 'IN'), false);
  assert.equal(matchesEquityScope(reliance, 'IN'), true);

  // US scope strictly includes US equities and excludes Indian / SIL
  assert.equal(isUsEquity(aapl), true);
  assert.equal(isUsEquity(nvda), true);
  assert.equal(isUsEquity(reliance), false);
  assert.equal(isUsEquity(tcs), false);
  assert.equal(isUsEquity(silDemo), false);
  assert.equal(matchesEquityScope(silDemo, 'US'), false);
  assert.equal(matchesEquityScope(tcs, 'US'), false);
  assert.equal(matchesEquityScope(nvda, 'US'), true);

  // My Reports scope only includes user-uploaded / private company reports
  assert.equal(isUserPrivateReport(uploadedPrivate), true);
  assert.equal(isUserPrivateReport(silDemo), false);
  assert.equal(isUserPrivateReport(aapl), false);
  assert.equal(isUserPrivateReport(reliance), false);
  assert.equal(matchesEquityScope(uploadedPrivate, 'reports'), true);
  assert.equal(matchesEquityScope(silDemo, 'reports'), false);

  // All includes everything; gemini excludes equity rows
  assert.equal(matchesEquityScope(aapl, 'all'), true);
  assert.equal(matchesEquityScope(reliance, 'all'), true);
  assert.equal(matchesEquityScope(uploadedPrivate, 'all'), true);
  assert.equal(matchesEquityScope(aapl, 'gemini'), false);
});

