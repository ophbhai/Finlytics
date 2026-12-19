import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeForensicReport, type YearlyFinancials } from './forensicEngine.ts';

const basePrev: YearlyFinancials = {
  year: 'FY23',
  revenue: 1000,
  cogs: 550,
  grossProfit: 450,
  sga: 180,
  ebit: 220,
  depreciation: 50,
  interestExpense: 20,
  netIncome: 150,
  operatingCashFlow: 190,
  capex: 60,
  receivables: 120,
  currentAssets: 400,
  ppe: 500,
  totalAssets: 1100,
  currentLiabilities: 180,
  longTermDebt: 200,
  totalLiabilities: 400,
  retainedEarnings: 500,
  totalEquity: 700,
  sharesOutstanding: 100,
  marketCap: 2500,
};

const baseCurr: YearlyFinancials = {
  year: 'FY24',
  revenue: 1180,
  cogs: 625,
  grossProfit: 555,
  sga: 205,
  ebit: 295,
  depreciation: 55,
  interestExpense: 18,
  netIncome: 210,
  operatingCashFlow: 265,
  capex: 70,
  receivables: 135,
  currentAssets: 490,
  ppe: 530,
  totalAssets: 1260,
  currentLiabilities: 195,
  longTermDebt: 170,
  totalLiabilities: 380,
  retainedEarnings: 660,
  totalEquity: 880,
  sharesOutstanding: 100,
  marketCap: 3400,
};

describe('forensicEngine', () => {
  it('distinguishes public Altman Z-Score from private Z-prime formula', () => {
    const pub = computeForensicReport(baseCurr, basePrev, true);
    const priv = computeForensicReport(baseCurr, basePrev, false);

    assert.equal(pub.altmanFormula, 'public');
    assert.equal(priv.altmanFormula, 'private');
    assert.equal(pub.altmanZone, 'Safe Zone');
    assert.equal(priv.altmanZone, 'Safe Zone');
    assert.notEqual(pub.altmanZScore, priv.altmanZScore);
    assert.equal(pub.piotroskiChecks.length, 9);
    assert.ok(pub.piotroskiFScore >= 7);
    assert.equal(pub.beneishZone, 'Safe');
    assert.equal(pub.redFlags.length, 0);
  });

  it('flags weak CFO/PAT, receivables surge, and Altman distress without NaN', () => {
    const distressed: YearlyFinancials = {
      ...baseCurr,
      netIncome: 200,
      operatingCashFlow: 40,
      capex: 100,
      receivables: 360,
      ebit: -20,
      interestExpense: 45,
      currentAssets: 120,
      currentLiabilities: 400,
      retainedEarnings: -150,
      totalAssets: 900,
      totalLiabilities: 820,
      totalEquity: 80,
      marketCap: 120,
    };

    const report = computeForensicReport(distressed, basePrev, true);
    assert.equal(report.altmanZone, 'Distress Zone');
    assert.ok(report.redFlags.some((f) => f.id === 'cfo-divergence'));
    assert.ok(report.redFlags.some((f) => f.id === 'altman-distress'));
    assert.ok(report.redFlags.some((f) => f.id === 'receivables-surge'));
    assert.ok(report.redFlags.some((f) => f.id === 'interest-coverage'));
    assert.ok(Number.isFinite(report.altmanZScore ?? NaN));
    assert.ok(Number.isFinite(report.beneishMScore ?? NaN));
  });

  it('handles zero denominators safely without crashing or NaN', () => {
    const zero: YearlyFinancials = {
      year: 'FY24',
      revenue: 0,
      cogs: 0,
      grossProfit: 0,
      sga: 0,
      ebit: 0,
      depreciation: 0,
      interestExpense: 0,
      netIncome: 0,
      operatingCashFlow: 0,
      capex: 0,
      receivables: 0,
      currentAssets: 0,
      ppe: 0,
      totalAssets: 0,
      currentLiabilities: 0,
      longTermDebt: 0,
      totalLiabilities: 0,
      retainedEarnings: 0,
      totalEquity: 0,
      sharesOutstanding: 0,
    };
    const report = computeForensicReport(zero, undefined, false);
    assert.equal(report.beneishMScore, null);
    assert.equal(report.altmanZScore, null);
    assert.equal(report.cfoToPat, null);
    assert.equal(report.beneishZone, 'Insufficient Data');
    assert.equal(report.altmanZone, 'Insufficient Data');
    assert.equal(report.piotroskiChecks.length, 9);
  });
});
