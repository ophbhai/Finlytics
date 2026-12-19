import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_COMPANIES } from './demoData';
import {
  computeCashConversionQuality,
  computeMean,
  computePercentile,
  computePiotroskiFScore,
  evaluateCellShortcut,
  scanForensicRedFlags,
  solveReverseDcf,
} from './forensics';

const baseCompany = DEMO_COMPANIES[0];

test('computePiotroskiFScore returns 9 checks and bounded score 0-9', () => {
  const res = computePiotroskiFScore(baseCompany.inputs, baseCompany.years.length - 1);
  assert.equal(res.checks.length, 9);
  assert.equal(res.maxScore, 9);
  assert.ok(res.score >= 0 && res.score <= 9);
  assert.ok(['Strong (7–9)', 'Moderate (4–6)', 'Weak (0–3)'].includes(res.tier));
});

test('computeCashConversionQuality classifies strong vs divergent cash conversion', () => {
  const good = computeCashConversionQuality(baseCompany.inputs, baseCompany.years.length - 1);
  assert.ok(good.cfoToPatPct === null || Number.isFinite(good.cfoToPatPct));
  assert.ok(['High Quality', 'Balanced', 'Divergent'].includes(good.tier));

  const weakInputs = structuredClone(baseCompany.inputs);
  const idx = baseCompany.years.length - 1;
  weakInputs.cfo[idx] = 100;
  weakInputs.capex[idx] = 90;
  const weak = computeCashConversionQuality(weakInputs, idx);
  assert.equal(weak.tier, 'Divergent');
});

test('scanForensicRedFlags flags receivables surge and consecutive negative FCF', () => {
  const stressed = structuredClone(baseCompany);
  const n = stressed.years.length - 1;
  stressed.inputs.rec[n] = stressed.inputs.rec[n - 1] * 1.45;
  stressed.inputs.rev[n] = stressed.inputs.rev[n - 1] * 1.05;
  stressed.inputs.cfo[n] = 50;
  stressed.inputs.capex[n] = 400;
  stressed.inputs.cfo[n - 1] = 40;
  stressed.inputs.capex[n - 1] = 350;

  const flags = scanForensicRedFlags(stressed);
  assert.ok(flags.some((f) => f.id === 'rec_vs_rev'));
  assert.ok(flags.some((f) => f.id === 'neg_fcf_streak'));
  assert.ok(flags.every((f) => f.geminiPrompt.length > 20));
});

test('solveReverseDcf returns implied growth converging toward spot price', () => {
  const n = baseCompany.years.length - 1;
  const rev = solveReverseDcf(
    baseCompany.inputs,
    baseCompany.assumptions,
    n,
    baseCompany.years,
    baseCompany.currency,
  );
  assert.ok(rev.impliedGrowthPct !== null);
  assert.ok(Number.isFinite(rev.historicalCagrPct));
  assert.ok(rev.narrative.includes('market is pricing in'));
});

test('computeMean and computePercentile ignore NaN and bound 0-100', () => {
  assert.equal(computeMean([10, 20, Number.NaN, 30]), 20);
  assert.ok(Number.isNaN(computeMean([Number.NaN])));
  assert.equal(computePercentile(25, [10, 20, 30, 40]), 50);
  assert.equal(computePercentile(50, [10, 20, 30, 40]), 100);
  assert.equal(computePercentile(5, [10, 20, 30, 40]), 0);
});

test('evaluateCellShortcut handles %, multiply, divide, relative, and raw inputs', () => {
  assert.equal(evaluateCellShortcut(100, '+10%'), 110);
  assert.equal(evaluateCellShortcut(200, '-5%'), 190);
  assert.equal(evaluateCellShortcut(100, '*1.15'), 115);
  assert.equal(evaluateCellShortcut(100, '/4'), 25);
  assert.equal(evaluateCellShortcut(100, '+=25'), 125);
  assert.equal(evaluateCellShortcut(100, '1,234.5'), 1234.5);
  assert.equal(evaluateCellShortcut(100, '/0'), null);
  assert.equal(evaluateCellShortcut(100, 'invalid'), null);
});
