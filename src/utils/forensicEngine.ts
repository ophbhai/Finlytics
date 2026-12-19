import { computeMarketMultiples, getValue } from '../finance/engine.ts';
import type { CompanyProfile } from '../finance/types.ts';

export interface YearlyFinancials {
  year: string;
  revenue: number;
  cogs: number;
  grossProfit: number;
  sga: number;
  ebit: number;
  depreciation: number;
  interestExpense: number;
  netIncome: number;
  operatingCashFlow: number;
  capex: number;
  receivables: number;
  currentAssets: number;
  ppe: number; // Property, Plant & Equipment
  totalAssets: number;
  currentLiabilities: number;
  longTermDebt: number;
  totalLiabilities: number;
  retainedEarnings: number;
  totalEquity: number;
  sharesOutstanding: number;
  marketCap?: number; // Optional (Mode 2 only)
}

export interface RedFlag {
  id: string;
  metric: string;
  severity: 'High' | 'Medium' | 'Watch';
  message: string;
  geminiPrompt: string;
}

export interface BeneishVariable {
  code: 'DSRI' | 'GMI' | 'AQI' | 'SGI' | 'DEPI' | 'SGAI' | 'LVGI' | 'TATA';
  label: string;
  value: number | null;
  note: string;
}

export interface ForensicReport {
  beneishMScore: number | null;
  beneishZone: 'Safe' | 'Red Flag' | 'Insufficient Data';
  beneishVariables: BeneishVariable[];
  altmanZScore: number | null;
  altmanZone: 'Safe Zone' | 'Grey Zone' | 'Distress Zone' | 'Insufficient Data';
  altmanFormula: 'public' | 'private';
  piotroskiFScore: number;
  piotroskiChecks: { label: string; passed: boolean; detail: string }[];
  cfoToPat: number | null;
  fcfToEbitda: number | null;
  redFlags: RedFlag[];
}

const safeDiv = (num: number, den: number, fallback: number | null = null): number | null => {
  if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) return fallback;
  const result = num / den;
  return Number.isFinite(result) ? result : fallback;
};

const safeNum = (val: unknown, fallback = 0): number =>
  typeof val === 'number' && Number.isFinite(val) ? val : fallback;

export function computeForensicReport(
  curr: YearlyFinancials,
  prev?: YearlyFinancials,
  isPublicCompany = false,
): ForensicReport {
  const redFlags: RedFlag[] = [];

  // 1. Cash Conversion Quality (CFO / PAT & FCF / EBITDA)
  const cfoToPat = curr.netIncome > 0 ? safeDiv(curr.operatingCashFlow, curr.netIncome) : null;
  const fcf = curr.operatingCashFlow - Math.abs(curr.capex);
  const ebitda = curr.ebit + curr.depreciation;
  const fcfToEbitda = ebitda > 0 ? safeDiv(fcf, ebitda) : null;

  if (cfoToPat !== null && curr.netIncome > 0 && cfoToPat < 0.7) {
    redFlags.push({
      id: 'cfo-divergence',
      metric: `CFO / PAT ${(cfoToPat * 100).toFixed(0)}%`,
      severity: cfoToPat < 0.4 ? 'High' : 'Medium',
      message: `Cash conversion is weak (${(cfoToPat * 100).toFixed(0)}%). Reported profit is not fully backed by operating cash flow.`,
      geminiPrompt: `Analyze why operating cash flow (${curr.operatingCashFlow.toFixed(1)}) is significantly lower than net profit (${curr.netIncome.toFixed(1)}) in ${curr.year}. Check working capital and receivables build-up.`,
    });
  }

  // 2. Altman Z-Score (Standard public formula if marketCap available & Mode 2, else Z' private formula)
  let altmanZScore: number | null = null;
  let altmanZone: ForensicReport['altmanZone'] = 'Insufficient Data';
  const usePublic = isPublicCompany && typeof curr.marketCap === 'number' && Number.isFinite(curr.marketCap) && curr.marketCap > 0;
  const altmanFormula: ForensicReport['altmanFormula'] = usePublic ? 'public' : 'private';

  if (curr.totalAssets > 0 && curr.totalLiabilities > 0) {
    const wc = curr.currentAssets - curr.currentLiabilities;
    const x1 = safeDiv(wc, curr.totalAssets, 0) ?? 0;
    const x2 = safeDiv(curr.retainedEarnings, curr.totalAssets, 0) ?? 0;
    const x3 = safeDiv(curr.ebit, curr.totalAssets, 0) ?? 0;
    const x5 = safeDiv(curr.revenue, curr.totalAssets, 0) ?? 0;

    if (usePublic && curr.marketCap) {
      const x4 = safeDiv(curr.marketCap, curr.totalLiabilities, 0) ?? 0;
      altmanZScore = 1.2 * x1 + 1.4 * x2 + 3.3 * x3 + 0.6 * x4 + 1.0 * x5;
      altmanZone = altmanZScore > 2.99 ? 'Safe Zone' : altmanZScore >= 1.81 ? 'Grey Zone' : 'Distress Zone';
    } else {
      const x4Private = safeDiv(curr.totalEquity, curr.totalLiabilities, 0) ?? 0;
      altmanZScore = 0.717 * x1 + 0.847 * x2 + 3.107 * x3 + 0.42 * x4Private + 0.998 * x5;
      altmanZone = altmanZScore > 2.9 ? 'Safe Zone' : altmanZScore >= 1.23 ? 'Grey Zone' : 'Distress Zone';
    }

    if (altmanZone === 'Distress Zone' && altmanZScore !== null) {
      redFlags.push({
        id: 'altman-distress',
        metric: `Altman ${usePublic ? 'Z' : "Z'"} ${altmanZScore.toFixed(2)}`,
        severity: 'High',
        message: `Balance sheet sits in the Distress Zone (${altmanZScore.toFixed(2)}). Elevated solvency or refinancing risk.`,
        geminiPrompt: `Evaluate the solvency risk behind an Altman ${usePublic ? 'Z' : "Z'"}-Score of ${altmanZScore.toFixed(2)} in ${curr.year}. Review debt maturity, interest coverage, and liquidity buffers.`,
      });
    }
  }

  // 3. Beneish M-Score (Requires current + prior year)
  let beneishMScore: number | null = null;
  let beneishZone: ForensicReport['beneishZone'] = 'Insufficient Data';
  const beneishVariables: BeneishVariable[] = [];

  if (prev && prev.revenue > 0 && curr.revenue > 0) {
    const dsriCurr = safeDiv(curr.receivables, curr.revenue, 0) ?? 0;
    const dsriPrev = safeDiv(prev.receivables, prev.revenue, 0) ?? 0;
    const dsri = safeDiv(dsriCurr, dsriPrev, 1) ?? 1;

    const gmPrev = safeDiv(prev.grossProfit, prev.revenue, 0) ?? 0;
    const gmCurr = safeDiv(curr.grossProfit, curr.revenue, 0) ?? 0;
    const gmi = safeDiv(gmPrev, gmCurr, 1) ?? 1;

    const aqCurr = curr.totalAssets > 0 ? 1 - (curr.currentAssets + curr.ppe) / curr.totalAssets : 0;
    const aqPrev = prev.totalAssets > 0 ? 1 - (prev.currentAssets + prev.ppe) / prev.totalAssets : 0;
    const aqi = safeDiv(aqCurr, aqPrev, 1) ?? 1;

    const sgi = safeDiv(curr.revenue, prev.revenue, 1) ?? 1;

    const depCurr = safeDiv(curr.depreciation, curr.depreciation + curr.ppe, 0) ?? 0;
    const depPrev = safeDiv(prev.depreciation, prev.depreciation + prev.ppe, 0) ?? 0;
    const depi = safeDiv(depPrev, depCurr, 1) ?? 1;

    const sgaCurr = safeDiv(curr.sga, curr.revenue, 0) ?? 0;
    const sgaPrev = safeDiv(prev.sga, prev.revenue, 0) ?? 0;
    const sgai = safeDiv(sgaCurr, sgaPrev, 1) ?? 1;

    const levCurr = safeDiv(curr.currentLiabilities + curr.longTermDebt, curr.totalAssets, 0) ?? 0;
    const levPrev = safeDiv(prev.currentLiabilities + prev.longTermDebt, prev.totalAssets, 0) ?? 0;
    const lvgi = safeDiv(levCurr, levPrev, 1) ?? 1;

    const tata = safeDiv(curr.netIncome - curr.operatingCashFlow, curr.totalAssets, 0) ?? 0;

    const rawM =
      -4.84 +
      0.92 * dsri +
      0.528 * gmi +
      0.404 * aqi +
      0.892 * sgi +
      0.115 * depi -
      0.172 * sgai +
      4.679 * tata -
      0.327 * lvgi;

    if (Number.isFinite(rawM)) {
      beneishMScore = rawM;
      beneishZone = beneishMScore > -1.78 ? 'Red Flag' : 'Safe';
    }

    beneishVariables.push(
      { code: 'DSRI', label: 'Days Sales in Receivables', value: dsri, note: dsri > 1.05 ? 'Receivables rising faster than sales' : 'Stable collections' },
      { code: 'GMI', label: 'Gross Margin Index', value: gmi, note: gmi > 1.05 ? 'Gross margin deteriorating YoY' : 'Margin holding steady' },
      { code: 'AQI', label: 'Asset Quality Index', value: aqi, note: aqi > 1.05 ? 'Higher non-productive asset share' : 'Clean asset mix' },
      { code: 'SGI', label: 'Sales Growth Index', value: sgi, note: sgi > 1.25 ? 'Rapid top-line expansion' : 'Moderate growth pace' },
      { code: 'DEPI', label: 'Depreciation Index', value: depi, note: depi > 1.05 ? 'Depreciation rate slowed YoY' : 'Consistent depreciation' },
      { code: 'SGAI', label: 'SG&A Expense Index', value: sgai, note: sgai > 1.05 ? 'Overhead growing faster than sales' : 'Overhead disciplined' },
      { code: 'LVGI', label: 'Leverage Index', value: lvgi, note: lvgi > 1.05 ? 'Balance-sheet leverage rising' : 'Stable/declining leverage' },
      { code: 'TATA', label: 'Total Accruals / Assets', value: tata, note: tata > 0.04 ? 'Elevated accrual earnings share' : 'Cash-backed earnings' },
    );

    if (beneishZone === 'Red Flag' && beneishMScore !== null) {
      redFlags.push({
        id: 'beneish-red-flag',
        metric: `M-Score ${beneishMScore.toFixed(2)}`,
        severity: 'High',
        message: `Beneish M-Score (${beneishMScore.toFixed(2)}) exceeds the -1.78 threshold, signaling elevated accrual or revenue-recognition risk.`,
        geminiPrompt: `Investigate the Beneish M-Score of ${beneishMScore.toFixed(2)} in ${curr.year} (above -1.78). Highlight which ratios (DSRI ${dsri.toFixed(2)}, GMI ${gmi.toFixed(2)}, AQI ${aqi.toFixed(2)}, SGI ${sgi.toFixed(2)}, TATA ${tata.toFixed(3)}) drove the flag and suggest filing checks.`,
      });
    }

    // Receivables growing faster than revenue by > 8%
    if (prev.receivables > 0) {
      const revGr = (curr.revenue / prev.revenue - 1) * 100;
      const recGr = (curr.receivables / prev.receivables - 1) * 100;
      const spread = recGr - revGr;
      if (spread > 8) {
        redFlags.push({
          id: 'receivables-surge',
          metric: `Rec +${spread.toFixed(1)} pp`,
          severity: spread > 18 ? 'High' : 'Medium',
          message: `Receivables grew ${recGr.toFixed(1)}% vs revenue ${revGr.toFixed(1)}% in ${curr.year}. Review credit terms and collections.`,
          geminiPrompt: `Why did trade receivables grow ${recGr.toFixed(1)}% while revenue grew ${revGr.toFixed(1)}% in ${curr.year}? Check for channel stuffing or stretched customer payment cycles.`,
        });
      }
    }
  }

  // Interest coverage < 2.5x
  if (curr.interestExpense > 0) {
    const ic = safeDiv(curr.ebit, curr.interestExpense);
    if (ic !== null && ic < 2.5) {
      redFlags.push({
        id: 'interest-coverage',
        metric: `IC ${ic.toFixed(2)}x`,
        severity: ic < 1.5 ? 'High' : 'Medium',
        message: `Interest coverage is thin at ${ic.toFixed(2)}x (below 2.5x institutional safety threshold).`,
        geminiPrompt: `Stress-test interest coverage of ${ic.toFixed(2)}x in ${curr.year} against a +150 bps rise in borrowing costs and evaluate debt refinancing headroom.`,
      });
    }
  }

  // Negative FCF check
  if (prev) {
    const prevFcf = prev.operatingCashFlow - Math.abs(prev.capex);
    if (fcf < 0 && prevFcf < 0) {
      redFlags.push({
        id: 'negative-fcf-streak',
        metric: `FCF ${fcf.toFixed(0)}`,
        severity: 'High',
        message: `Free cash flow has been negative for two consecutive years (${prev.year} & ${curr.year}).`,
        geminiPrompt: `Investigate two consecutive years of negative free cash flow (${prev.year}: ${prevFcf.toFixed(1)}, ${curr.year}: ${fcf.toFixed(1)}). Separate growth capex from structural working-capital drain.`,
      });
    }
  }

  // 4. Piotroski F-Score (9 fundamental strength checks)
  const roaCurr = safeDiv(curr.netIncome, curr.totalAssets, 0) ?? 0;
  const roaPrev = prev ? safeDiv(prev.netIncome, prev.totalAssets, 0) ?? 0 : 0;
  const levCurr = safeDiv(curr.longTermDebt, curr.totalAssets, 0) ?? 0;
  const levPrev = prev ? safeDiv(prev.longTermDebt, prev.totalAssets, 0) ?? 0 : 0;
  const crCurr = safeDiv(curr.currentAssets, curr.currentLiabilities, 0) ?? 0;
  const crPrev = prev ? safeDiv(prev.currentAssets, prev.currentLiabilities, 0) ?? 0 : 0;
  const gmCurr = safeDiv(curr.grossProfit, curr.revenue, 0) ?? 0;
  const gmPrev = prev ? safeDiv(prev.grossProfit, prev.revenue, 0) ?? 0 : 0;
  const atCurr = safeDiv(curr.revenue, curr.totalAssets, 0) ?? 0;
  const atPrev = prev ? safeDiv(prev.revenue, prev.totalAssets, 0) ?? 0 : 0;

  const piotroskiChecks = [
    {
      label: 'Positive ROA',
      passed: roaCurr > 0,
      detail: `ROA ${(roaCurr * 100).toFixed(1)}%`,
    },
    {
      label: 'Positive CFO',
      passed: curr.operatingCashFlow > 0,
      detail: `CFO ${curr.operatingCashFlow.toFixed(0)}`,
    },
    {
      label: 'ΔROA > 0',
      passed: prev ? roaCurr >= roaPrev : roaCurr > 0,
      detail: prev ? `${(roaPrev * 100).toFixed(1)}% → ${(roaCurr * 100).toFixed(1)}%` : 'First year baseline',
    },
    {
      label: 'Accruals (CFO > PAT)',
      passed: curr.operatingCashFlow >= curr.netIncome,
      detail: curr.operatingCashFlow >= curr.netIncome ? 'Cash backs net profit' : 'Accrual profit exceeds cash',
    },
    {
      label: 'Lower Leverage',
      passed: prev ? levCurr <= levPrev + 0.005 : levCurr <= 0.35,
      detail: prev ? `Debt/Assets ${(levPrev * 100).toFixed(1)}% → ${(levCurr * 100).toFixed(1)}%` : `Debt/Assets ${(levCurr * 100).toFixed(1)}%`,
    },
    {
      label: 'Higher Liquidity',
      passed: prev ? crCurr >= crPrev - 0.01 : crCurr >= 1.2,
      detail: prev ? `CR ${crPrev.toFixed(2)}x → ${crCurr.toFixed(2)}x` : `Current Ratio ${crCurr.toFixed(2)}x`,
    },
    {
      label: 'No Equity Dilution',
      passed: prev ? curr.sharesOutstanding <= prev.sharesOutstanding * 1.02 : true,
      detail: prev
        ? curr.sharesOutstanding <= prev.sharesOutstanding * 1.02
          ? 'Share count disciplined'
          : 'Share dilution detected'
        : 'Baseline share count',
    },
    {
      label: 'Higher Gross Margin',
      passed: prev ? gmCurr >= gmPrev - 0.002 : gmCurr > 0.25,
      detail: prev ? `${(gmPrev * 100).toFixed(1)}% → ${(gmCurr * 100).toFixed(1)}%` : `GM ${(gmCurr * 100).toFixed(1)}%`,
    },
    {
      label: 'Higher Asset Turnover',
      passed: prev ? atCurr >= atPrev - 0.01 : atCurr > 0.5,
      detail: prev ? `${atPrev.toFixed(2)}x → ${atCurr.toFixed(2)}x` : `AT ${atCurr.toFixed(2)}x`,
    },
  ];

  const piotroskiFScore = piotroskiChecks.filter((c) => c.passed).length;

  const rank: Record<RedFlag['severity'], number> = { High: 0, Medium: 1, Watch: 2 };
  redFlags.sort((a, b) => rank[a.severity] - rank[b.severity]);

  return {
    beneishMScore,
    beneishZone,
    beneishVariables,
    altmanZScore,
    altmanZone,
    altmanFormula,
    piotroskiFScore,
    piotroskiChecks,
    cfoToPat,
    fcfToEbitda,
    redFlags,
  };
}

export function companyToYearlyFinancials(
  company: CompanyProfile,
  yearIndex: number,
  includeMarketCap = false,
): YearlyFinancials {
  const inputs = company.inputs;
  const idx = Math.max(0, Math.min(yearIndex, Math.max(0, company.years.length - 1)));
  const revenue = safeNum(getValue(inputs, 'rev', idx));
  const cogs = safeNum(getValue(inputs, 'mat', idx));
  const emp = safeNum(getValue(inputs, 'emp', idx));
  const oox = safeNum(getValue(inputs, 'oox', idx));
  const depreciation = safeNum(getValue(inputs, 'da', idx));
  const interestExpense = safeNum(getValue(inputs, 'int', idx));
  const ebit = safeNum(getValue(inputs, 'ebit', idx));
  const netIncome = safeNum(getValue(inputs, 'pat', idx));
  const operatingCashFlow = safeNum(getValue(inputs, 'cfo', idx));
  const capex = safeNum(getValue(inputs, 'capex', idx));
  const receivables = safeNum(getValue(inputs, 'rec', idx));
  const cash = safeNum(getValue(inputs, 'cash', idx));
  const inv = safeNum(getValue(inputs, 'inv', idx));
  const oca = safeNum(getValue(inputs, 'oth', idx));
  const ppe = safeNum(getValue(inputs, 'ppe', idx));
  const totalAssets = safeNum(getValue(inputs, 'ta', idx));
  const payables = safeNum(getValue(inputs, 'pay', idx));
  const ocl = safeNum(getValue(inputs, 'othl', idx));
  const totalDebt = safeNum(getValue(inputs, 'debt', idx));
  const totalEquity = safeNum(getValue(inputs, 'equity', idx));

  const currentAssets = cash + receivables + inv + oca;
  const currentLiabilities = payables + ocl + totalDebt * 0.25;
  const longTermDebt = Math.max(0, totalDebt * 0.75);
  const totalLiabilities = Math.max(0, totalAssets - totalEquity);
  const retainedEarnings = Math.max(0, totalEquity * 0.68);
  const sharesOutstanding = safeNum(company.assumptions.sh, 1);

  let marketCap: number | undefined;
  if (includeMarketCap) {
    const multiples = computeMarketMultiples(inputs, company.assumptions, idx);
    if (Number.isFinite(multiples.marketCap) && multiples.marketCap > 0) {
      marketCap = multiples.marketCap;
    }
  }

  return {
    year: company.years[idx] ?? `Y${idx + 1}`,
    revenue,
    cogs,
    grossProfit: revenue - cogs,
    sga: emp + oox,
    ebit,
    depreciation,
    interestExpense,
    netIncome,
    operatingCashFlow,
    capex,
    receivables,
    currentAssets,
    ppe,
    totalAssets,
    currentLiabilities,
    longTermDebt,
    totalLiabilities,
    retainedEarnings,
    totalEquity,
    sharesOutstanding,
    marketCap,
  };
}
