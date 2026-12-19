import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MANDATORY_OUTLOOK_DISCLAIMER,
  buildFallbackSnapshot,
  buildInvestorOutlook,
  computeAltmanZScore,
  computeBeneishMScore,
  computeCommonSizeStatements,
} from './analytics.ts';
import { DEMO_COMPANIES } from './demoData.ts';

test('computeBeneishMScore returns finite 8 components for multi-year companies', () => {
  const company = DEMO_COMPANIES[0];
  const n = company.years.length - 1;
  const res = computeBeneishMScore(company.inputs, n);
  assert.equal(res.available, true);
  assert.ok(res.mScore !== null && Number.isFinite(res.mScore));
  assert.equal(res.components.length, 8);
});

test('computeBeneishMScore handles yearIndex 0 gracefully', () => {
  const company = DEMO_COMPANIES[0];
  const res = computeBeneishMScore(company.inputs, 0);
  assert.equal(res.available, false);
  assert.equal(res.mScore, null);
  assert.equal(res.interpretation, 'Insufficient prior-year data');
});

test('computeAltmanZScore classifies solvency zone and 5 components', () => {
  const company = DEMO_COMPANIES[0];
  const n = company.years.length - 1;
  const mcap = company.assumptions.px * company.assumptions.sh;
  const res = computeAltmanZScore(company.inputs, mcap, n);
  assert.ok(res.zScore !== null && res.zScore > 0);
  assert.equal(res.components.length, 5);
  assert.notEqual(res.zone, 'Unavailable');
});

test('computeCommonSizeStatements normalizes revenue and total assets to 100%', () => {
  const company = DEMO_COMPANIES[0];
  const cs = computeCommonSizeStatements(company.inputs, company.years.length);
  const revRow = cs.incomeStatement.find((r) => r.id === 'rev');
  const taRow = cs.balanceSheet.find((r) => r.id === 'ta');
  assert.ok(revRow);
  assert.ok(taRow);
  assert.equal(Math.round(revRow.pctByYear[revRow.pctByYear.length - 1]), 100);
  assert.equal(Math.round(taRow.pctByYear[taRow.pctByYear.length - 1]), 100);
});

test('buildFallbackSnapshot generates deterministic range points without live feed', () => {
  const company = DEMO_COMPANIES[0];
  const snap1D = buildFallbackSnapshot(company, '1D');
  const snap1Y = buildFallbackSnapshot(company, '1Y');
  assert.equal(snap1D.isLiveFeed, false);
  assert.equal(snap1D.price, company.assumptions.px);
  assert.ok(snap1D.sparkline.length >= 20);
  assert.ok(snap1Y.high52w > snap1Y.low52w);
});

test('buildInvestorOutlook generates 3 scenarios, stance, pros/risks, and exact mandatory disclaimer', () => {
  const company = DEMO_COMPANIES[0];
  const outlook = buildInvestorOutlook(company);
  assert.equal(outlook.scenarios.length, 3);
  assert.ok(outlook.pros.length >= 3);
  assert.ok(outlook.risks.length >= 3);
  assert.ok(
    outlook.stance === 'Favourable Fundamentals' ||
      outlook.stance === 'Balanced / Watch Closely' ||
      outlook.stance === 'Cautious — Monitor Risks',
  );
  assert.equal(outlook.disclaimer, MANDATORY_OUTLOOK_DISCLAIMER);
});
