import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PREVIEW_SECURITIES,
  computePreviewDcf,
  formatConvertedRevenue,
} from './landingPreviewMath';

test('computePreviewDcf responds directionally to growth and WACC sliders', () => {
  const rel = PREVIEW_SECURITIES[0];
  const base = computePreviewDcf(rel, rel.defaultGrowth, rel.defaultWacc);
  const higherGrowth = computePreviewDcf(rel, rel.defaultGrowth + 4, rel.defaultWacc);
  const higherWacc = computePreviewDcf(rel, rel.defaultGrowth, rel.defaultWacc + 2);

  assert.ok(higherGrowth.impliedPrice > base.impliedPrice, 'Higher growth should lift implied price');
  assert.ok(higherWacc.impliedPrice < base.impliedPrice, 'Higher WACC should lower implied price');
  assert.equal(base.projectedFcffs.length, 5);
});

test('computePreviewDcf guards against WACC at or below terminal growth', () => {
  const aapl = PREVIEW_SECURITIES[2];
  const result = computePreviewDcf(aapl, 8, 2);
  assert.ok(Number.isFinite(result.enterpriseValue));
  assert.ok(result.impliedPrice > 0);
});

test('formatConvertedRevenue converts INR crore to USD billions cleanly', () => {
  assert.equal(formatConvertedRevenue(86000, 'INR', 86), '₹86,000 cr');
  assert.equal(formatConvertedRevenue(86000, 'USD', 86), '$10.0B');
  assert.equal(formatConvertedRevenue(860, 'USD', 86), '$100M');
});
