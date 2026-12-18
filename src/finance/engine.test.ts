import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  DEFAULT_ASSUMPTIONS,
  buildForecast,
  buildLocalCopilotAnswer,
  computeCapmWacc,
  computeDcf,
  computeEquityBetaFromCloses,
  computeForecastChartData,
  computeMarketMultiples,
  convertPerSharePrice,
  convertReportedAmount,
  evaluateRiskFlags,
  formatNumber,
  getCurrencySymbol,
  getForecastYears,
  getValue,
} from './engine.ts';
import { DEMO_COMPANIES } from './demoData.ts';
import { buildExcelModelBytes, buildPowerBiWorkbookBytes } from './exports.ts';
import { buildEquityResearchPdfBytes } from './pdfReport.ts';

const sil = DEMO_COMPANIES[0];

test('Three-statement arithmetic and balance sheet tie for all 3 demo companies', () => {
  for (const company of DEMO_COMPANIES) {
    for (let i = 0; i < company.years.length; i++) {
      const chk = getValue(company.inputs, 'chk', i);
      assert.equal(chk, 0, `${company.ticker} ${company.years[i]} balance sheet must tie to 0`);
      const ebitda = getValue(company.inputs, 'ebitda', i);
      assert.ok(ebitda > 0, `${company.ticker} ${company.years[i]} EBITDA positive`);
      const fcf = getValue(company.inputs, 'fcf', i);
      assert.equal(fcf, company.inputs.cfo[i] - company.inputs.capex[i]);
    }
  }
});

test('Forecast and DCF perpetuity / exit multiple calculations are deterministic and accurate', () => {
  const forecast = buildForecast(sil.inputs, DEFAULT_ASSUMPTIONS);
  assert.equal(forecast.length, 5);
  assert.equal(forecast[0].y, 'FY25');
  assert.equal(forecast[4].y, 'FY29');
  // FY24 rev = 6410, 10% growth -> FY25 rev = 7051
  assert.equal(Math.round(forecast[0].rev), 7051);

  const perp = computeDcf(sil.inputs, DEFAULT_ASSUMPTIONS);
  assert.ok(Number.isFinite(perp.ev) && perp.ev > 0);
  assert.equal(Math.round(perp.nd), 930 - 610);
  assert.equal(Math.round(perp.eq), Math.round(perp.ev - perp.nd));
  assert.equal(Math.round(perp.px), Math.round(perp.eq / DEFAULT_ASSUMPTIONS.sh));

  // Guard when WACC <= terminal growth
  const invalid = computeDcf(sil.inputs, DEFAULT_ASSUMPTIONS, { wacc: 5, terminalGrowth: 5 });
  assert.ok(Number.isNaN(invalid.tv));

  const exit = computeDcf(sil.inputs, DEFAULT_ASSUMPTIONS, { exitMultiple: 12 });
  assert.ok(Number.isFinite(exit.tv));
  assert.equal(Math.round(exit.tv), Math.round(forecast[4].ebitda * 12));
});

test('Risk engine flags earnings quality and balance sheet mismatch without accusing', () => {
  const modified = structuredClone(sil.inputs);
  modified.cfo[4] = 200; // < 80% of PAT
  modified.ppe[4] = modified.ppe[4] + 100; // unbalance BS
  const flags = evaluateRiskFlags(modified, sil.sourcePages);
  assert.ok(flags.some((f) => f.area === 'Earnings quality' && f.severity === 'me'));
  assert.ok(flags.some((f) => f.area === 'Data integrity' && f.severity === 'hi'));
});

test('Local Copilot answer cites source pages and separates FACT from INTERPRETATION', () => {
  const answer = buildLocalCopilotAnswer(
    'Explain the debt position',
    sil.name,
    sil.inputs,
    sil.sourcePages,
    sil.assumptions,
  );
  assert.ok(answer.includes('FACT (p.119)'));
  assert.ok(answer.includes('INTERPRETATION:'));
});

test('Excel model export includes live formulas and Power BI export includes star schema sheets', () => {
  const xlBytes = buildExcelModelBytes(sil, sil.inputs, sil.assumptions);
  const wb = XLSX.read(xlBytes, { type: 'array' });
  assert.deepEqual(wb.SheetNames, ['Financials', 'Forecast', 'Assumptions', 'DCF']);
  const finSheet = wb.Sheets['Financials'];
  // Check EBITDA row has a formula in column F (FY24)
  const formulaCells = Object.values(finSheet).filter(
    (c): c is XLSX.CellObject => Boolean(c && typeof c === 'object' && 'f' in c && c.f),
  );
  assert.ok(formulaCells.length > 20, 'Financials sheet must contain live Excel formulas');

  const pbiBytes = buildPowerBiWorkbookBytes(sil, sil.inputs, sil.assumptions);
  const pbiWb = XLSX.read(pbiBytes, { type: 'array' });
  assert.deepEqual(pbiWb.SheetNames, ['Dim_Year', 'Fact_Financials', 'Fact_Forecast']);
});

test('Multi-market helpers format US USD and dynamic FY25..FY30 forecast years accurately', () => {
  assert.equal(getCurrencySymbol('USD'), '$');
  assert.equal(getCurrencySymbol('INR'), '₹');
  assert.equal(formatNumber(391035, 'USD'), '391,035');
  assert.equal(formatNumber(391035, 'INR'), '3,91,035');
  assert.deepEqual(getForecastYears(['FY21', 'FY22', 'FY23', 'FY24', 'FY25']), [
    'FY26',
    'FY27',
    'FY28',
    'FY29',
    'FY30',
  ]);
  const usAnswer = buildLocalCopilotAnswer(
    'Explain the debt position',
    'Apple Inc.',
    sil.inputs,
    { debt: 'SEC 10-K' },
    sil.assumptions,
    { years: ['FY21', 'FY22', 'FY23', 'FY24', 'FY25'], currency: 'USD', unitLabel: 'million' },
  );
  assert.ok(usAnswer.includes('$930 M'));
  assert.ok(usAnswer.includes('FY25'));
});

test('Market multiples, CAPM Auto-WACC, Beta, and USD/INR FX unit conversions compute accurately', () => {
  const m = computeMarketMultiples(sil.inputs, DEFAULT_ASSUMPTIONS, 4);
  // px=190, sh=50 -> Market Cap = 9500 crore; Net debt = 930 - 610 = 320 -> EV = 9820
  assert.equal(m.marketCap, 9500);
  assert.equal(m.netDebt, 320);
  assert.equal(m.enterpriseValue, 9820);
  const pat4 = getValue(sil.inputs, 'pat', 4);
  assert.ok(Math.abs(m.peRatio - 9500 / pat4) < 0.01);

  const wacc = computeCapmWacc({
    riskFreeRatePct: 6.8,
    beta: 1.1,
    equityRiskPremiumPct: 5.8,
    preTaxCostOfDebtPct: 9.0,
    taxRatePct: 25,
    marketCap: 9000,
    totalDebt: 1000,
  });
  // Ke = 6.8 + 1.1 * 5.8 = 13.18; Kd(AT) = 9 * 0.75 = 6.75; WACC = 0.9*13.18 + 0.1*6.75 = 12.537 -> 12.54
  assert.equal(wacc.costOfEquityPct, 13.18);
  assert.equal(wacc.afterTaxCostOfDebtPct, 6.75);
  assert.equal(wacc.waccPct, 12.54);

  // Synthetic 14-point index + 2x leveraged stock -> Beta near 2.0
  const idx = [100, 102, 101, 104, 106, 105, 108, 110, 109, 112, 115, 114, 118, 120];
  const stk = [100];
  for (let i = 1; i < idx.length; i++) {
    const r = idx[i] / idx[i - 1] - 1;
    stk.push(stk[i - 1] * (1 + 2 * r));
  }
  const beta = computeEquityBetaFromCloses(stk, idx);
  assert.ok(beta !== null && Math.abs(beta - 2.0) < 0.05);

  // FX conversions between USD million and INR crore at 1 USD = 90 INR -> 1 USD M = 9 INR cr
  assert.equal(convertReportedAmount(1000, 'USD', 'INR', 90), 9000);
  assert.equal(convertReportedAmount(9000, 'INR', 'USD', 90), 1000);
  assert.equal(convertPerSharePrice(100, 'USD', 'INR', 90), 9000);
});

test('Equity Research PDF generator outputs valid multi-section PDF bytes', () => {
  const pdfBytes = buildEquityResearchPdfBytes(sil, [DEMO_COMPANIES[1]]);
  assert.ok(pdfBytes.length > 1500, 'PDF output must be non-trivial');
  const header = String.fromCharCode(...pdfBytes.slice(0, 5));
  assert.equal(header, '%PDF-');
});

test('Excel model export builds live Excel formulas across 8+ historical years without truncation', () => {
  const eightYears = ['FY19', 'FY20', 'FY21', 'FY22', 'FY23', 'FY24', 'FY25', 'FY26'];
  const extendedInputs = Object.fromEntries(
    Object.entries(sil.inputs).map(([k, arr]) => [k, [...arr.slice(0, 3), ...arr]]),
  ) as typeof sil.inputs;
  const extendedCompany = { ...sil, years: eightYears, inputs: extendedInputs };
  const xlBytes = buildExcelModelBytes(extendedCompany, extendedInputs, sil.assumptions);
  const wb = XLSX.read(xlBytes, { type: 'array' });
  const fin = wb.Sheets['Financials'];
  assert.equal(fin['I1']?.v, 'FY26');
  const formulaCells = Object.entries(fin)
    .filter(([coord, c]) => coord.startsWith('I') && c && typeof c === 'object' && 'f' in c && c.f);
  assert.ok(formulaCells.length >= 10, '8th historical column (I) must contain live formulas');
});

test('All 8 forecast assumptions independently change plotted chart series and handle edge cases', () => {
  const base = computeForecastChartData(sil.inputs, DEFAULT_ASSUMPTIONS);

  const gMoved = computeForecastChartData(sil.inputs, { ...DEFAULT_ASSUMPTIONS, g: 18, sc: 'custom' });
  assert.notEqual(gMoved.forecast[4].rev, base.forecast[4].rev);

  const mMoved = computeForecastChartData(sil.inputs, { ...DEFAULT_ASSUMPTIONS, m: 30, sc: 'custom' });
  assert.notEqual(mMoved.forecast[4].ebitda, base.forecast[4].ebitda);

  const daMoved = computeForecastChartData(sil.inputs, { ...DEFAULT_ASSUMPTIONS, da: 10, sc: 'custom' });
  assert.notEqual(daMoved.forecast[4].ebit, base.forecast[4].ebit);
  assert.notEqual(daMoved.forecast[4].fcff, base.forecast[4].fcff);

  const cxMoved = computeForecastChartData(sil.inputs, { ...DEFAULT_ASSUMPTIONS, cx: 18, sc: 'custom' });
  assert.notEqual(cxMoved.forecast[4].fcff, base.forecast[4].fcff);
  assert.notEqual(cxMoved.reinvestmentAndTaxSeries[4], base.reinvestmentAndTaxSeries[4]);

  const nwcMoved = computeForecastChartData(sil.inputs, { ...DEFAULT_ASSUMPTIONS, nwc: 25, sc: 'custom' });
  assert.notEqual(nwcMoved.forecast[4].fcff, base.forecast[4].fcff);
  assert.notEqual(nwcMoved.reinvestmentAndTaxSeries[4], base.reinvestmentAndTaxSeries[4]);

  const txMoved = computeForecastChartData(sil.inputs, { ...DEFAULT_ASSUMPTIONS, tx: 35, sc: 'custom' });
  assert.notEqual(txMoved.forecast[4].fcff, base.forecast[4].fcff);
  assert.notEqual(txMoved.reinvestmentAndTaxSeries[4], base.reinvestmentAndTaxSeries[4]);

  const wMoved = computeForecastChartData(sil.inputs, { ...DEFAULT_ASSUMPTIONS, w: 15, sc: 'custom' });
  assert.notEqual(wMoved.pvFcffSeries[4], base.pvFcffSeries[4]);
  assert.notEqual(wMoved.dcf.ev, base.dcf.ev);

  const tgMoved = computeForecastChartData(sil.inputs, { ...DEFAULT_ASSUMPTIONS, tg: 6.5, sc: 'custom' });
  assert.notEqual(tgMoved.dcf.pvtv, base.dcf.pvtv);
  assert.notEqual(tgMoved.dcf.ev, base.dcf.ev);

  const invalidTv = computeForecastChartData(sil.inputs, { ...DEFAULT_ASSUMPTIONS, w: 6, tg: 7, sc: 'custom' });
  assert.equal(invalidTv.terminalValid, false);
  assert.ok(Number.isFinite(invalidTv.dcf.pv));
});
