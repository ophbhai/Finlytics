import { computeDcf, formatNumber, formatPercent, getCurrencySymbol, getShortUnitLabel, getValue } from './engine';
import { HISTORICAL_YEARS, type Assumptions, type CompanyProfile, type FinancialInputs } from './types';

export interface PiotroskiCheck {
  id: string;
  label: string;
  category: 'Profitability' | 'Leverage & Liquidity' | 'Operating Efficiency';
  passed: boolean;
  detail: string;
}

export interface PiotroskiFScoreResult {
  score: number;
  maxScore: 9;
  tier: 'Strong (7–9)' | 'Moderate (4–6)' | 'Weak (0–3)';
  checks: PiotroskiCheck[];
}

export interface CashConversionResult {
  cfoToPatPct: number | null;
  fcfToEbitdaPct: number | null;
  tier: 'High Quality' | 'Balanced' | 'Divergent';
  note: string;
}

export type ForensicSeverity = 'High' | 'Medium' | 'Watch';

export interface ForensicRedFlag {
  id: string;
  title: string;
  metric: string;
  severity: ForensicSeverity;
  evidence: string;
  geminiPrompt: string;
}

export interface ReverseDcfResult {
  currentPrice: number;
  impliedGrowthPct: number | null;
  impliedTerminalMarginPct: number;
  historicalCagrPct: number;
  modelForecastGrowthPct: number;
  solvedPriceAtImplied: number | null;
  gapBps: number | null;
  narrative: string;
}

function safeRatio(num: number, den: number): number | null {
  if (!Number.isFinite(num) || !Number.isFinite(den) || Math.abs(den) < 1e-9) return null;
  const val = num / den;
  return Number.isFinite(val) ? val : null;
}

export function computePiotroskiFScore(
  inputs: FinancialInputs,
  yearIndex: number,
): PiotroskiFScoreResult {
  const prevIdx = Math.max(0, yearIndex - 1);
  const hasPrev = yearIndex >= 1;

  const patT = getValue(inputs, 'pat', yearIndex);
  const patT1 = getValue(inputs, 'pat', prevIdx);
  const cfoT = getValue(inputs, 'cfo', yearIndex);
  const taT = Math.max(1, getValue(inputs, 'ta', yearIndex));
  const taT1 = Math.max(1, getValue(inputs, 'ta', prevIdx));
  const revT = getValue(inputs, 'rev', yearIndex);
  const revT1 = getValue(inputs, 'rev', prevIdx);
  const matT = getValue(inputs, 'mat', yearIndex);
  const matT1 = getValue(inputs, 'mat', prevIdx);
  const debtT = Math.max(0, getValue(inputs, 'debt', yearIndex));
  const debtT1 = Math.max(0, getValue(inputs, 'debt', prevIdx));
  const crT = getValue(inputs, 'cr', yearIndex);
  const crT1 = getValue(inputs, 'cr', prevIdx);
  const eqT = getValue(inputs, 'equity', yearIndex);
  const eqT1 = getValue(inputs, 'equity', prevIdx);

  const roaT = safeRatio(patT, taT) ?? 0;
  const roaT1 = safeRatio(patT1, taT1) ?? 0;
  const levT = safeRatio(debtT, taT) ?? 0;
  const levT1 = safeRatio(debtT1, taT1) ?? 0;
  const gmT = safeRatio(revT - matT, revT) ?? 0;
  const gmT1 = safeRatio(revT1 - matT1, revT1) ?? 0;
  const atT = safeRatio(revT, taT) ?? 0;
  const atT1 = safeRatio(revT1, taT1) ?? 0;

  // Retained profit growth proxy for no-dilution when exact share count history is absent
  const eqGrowth = hasPrev && eqT1 > 0 ? eqT - eqT1 : 0;
  const noDilution = !hasPrev || eqGrowth <= Math.max(patT * 1.35, eqT1 * 0.25);

  const checks: PiotroskiCheck[] = [
    {
      id: 'roa_pos',
      label: 'ROA > 0',
      category: 'Profitability',
      passed: roaT > 0,
      detail: `ROA ${(roaT * 100).toFixed(1)}%`,
    },
    {
      id: 'cfo_pos',
      label: 'CFO > 0',
      category: 'Profitability',
      passed: cfoT > 0,
      detail: `Operating CF ${Number.isFinite(cfoT) ? cfoT.toFixed(0) : '–'}`,
    },
    {
      id: 'droa_pos',
      label: 'ΔROA > 0',
      category: 'Profitability',
      passed: hasPrev ? roaT >= roaT1 : roaT > 0,
      detail: hasPrev ? `${(roaT1 * 100).toFixed(1)}% → ${(roaT * 100).toFixed(1)}%` : 'First year baseline',
    },
    {
      id: 'accruals',
      label: 'Accruals',
      category: 'Profitability',
      passed: cfoT >= patT,
      detail: cfoT >= patT ? 'CFO backs reported PAT' : 'PAT exceeds operating cash',
    },
    {
      id: 'dlev',
      label: 'ΔLeverage',
      category: 'Leverage & Liquidity',
      passed: hasPrev ? levT <= levT1 + 0.005 : levT <= 0.35,
      detail: hasPrev ? `Debt/Assets ${(levT1 * 100).toFixed(1)}% → ${(levT * 100).toFixed(1)}%` : `Debt/Assets ${(levT * 100).toFixed(1)}%`,
    },
    {
      id: 'dliq',
      label: 'ΔLiquidity',
      category: 'Leverage & Liquidity',
      passed: Number.isFinite(crT) && (hasPrev && Number.isFinite(crT1) ? crT >= crT1 - 0.01 : crT >= 1.2),
      detail: Number.isFinite(crT) ? `Current Ratio ${crT.toFixed(2)}x` : 'Insufficient liquidity data',
    },
    {
      id: 'no_dil',
      label: 'No Dilution',
      category: 'Leverage & Liquidity',
      passed: noDilution,
      detail: noDilution ? 'Equity change consistent with retained earnings' : 'Equity expanded sharply above PAT',
    },
    {
      id: 'dgm',
      label: 'ΔGross Margin',
      category: 'Operating Efficiency',
      passed: hasPrev ? gmT >= gmT1 - 0.002 : gmT > 0.25,
      detail: hasPrev ? `${(gmT1 * 100).toFixed(1)}% → ${(gmT * 100).toFixed(1)}%` : `${(gmT * 100).toFixed(1)}%`,
    },
    {
      id: 'dat',
      label: 'ΔAsset Turnover',
      category: 'Operating Efficiency',
      passed: hasPrev ? atT >= atT1 - 0.01 : atT > 0.5,
      detail: hasPrev ? `${atT1.toFixed(2)}x → ${atT.toFixed(2)}x` : `${atT.toFixed(2)}x`,
    },
  ];

  const score = checks.filter((c) => c.passed).length;
  const tier: PiotroskiFScoreResult['tier'] =
    score >= 7 ? 'Strong (7–9)' : score >= 4 ? 'Moderate (4–6)' : 'Weak (0–3)';

  return { score, maxScore: 9, tier, checks };
}

export function computeCashConversionQuality(
  inputs: FinancialInputs,
  yearIndex: number,
): CashConversionResult {
  const cfo = getValue(inputs, 'cfo', yearIndex);
  const pat = getValue(inputs, 'pat', yearIndex);
  const fcf = getValue(inputs, 'fcf', yearIndex);
  const ebitda = getValue(inputs, 'ebitda', yearIndex);

  const cfoToPat = pat > 0 ? safeRatio(cfo, pat) : null;
  const fcfToEbitda = ebitda > 0 ? safeRatio(fcf, ebitda) : null;

  const cfoToPatPct = cfoToPat !== null ? Number((cfoToPat * 100).toFixed(1)) : null;
  const fcfToEbitdaPct = fcfToEbitda !== null ? Number((fcfToEbitda * 100).toFixed(1)) : null;

  let tier: CashConversionResult['tier'] = 'Balanced';
  let note = 'Cash flow broadly tracks accrual profit and operating earnings.';
  if (cfoToPatPct !== null && cfoToPatPct >= 95 && (fcfToEbitdaPct === null || fcfToEbitdaPct >= 50)) {
    tier = 'High Quality';
    note = 'Strong earnings backing: operating cash closely equals or exceeds reported net profit.';
  } else if ((cfoToPatPct !== null && cfoToPatPct < 65) || (fcfToEbitdaPct !== null && fcfToEbitdaPct < 25)) {
    tier = 'Divergent';
    note = 'Noticeable gap between reported profit and realized cash — review working capital & capex.';
  }

  return { cfoToPatPct, fcfToEbitdaPct, tier, note };
}

export function scanForensicRedFlags(company: CompanyProfile): ForensicRedFlag[] {
  const flags: ForensicRedFlag[] = [];
  const years = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const n = years.length - 1;
  const sym = getCurrencySymbol(company.currency);
  const unitShort = getShortUnitLabel(company.unitLabel);
  const inputs = company.inputs;

  // 1. Receivables growing faster than Revenue by >8%
  if (n >= 1) {
    const revT = getValue(inputs, 'rev', n);
    const revT1 = getValue(inputs, 'rev', n - 1);
    const recT = getValue(inputs, 'rec', n);
    const recT1 = getValue(inputs, 'rec', n - 1);
    if (revT1 > 0 && recT1 > 0) {
      const revGr = (revT / revT1 - 1) * 100;
      const recGr = (recT / recT1 - 1) * 100;
      const spread = recGr - revGr;
      if (spread > 8) {
        flags.push({
          id: 'rec_vs_rev',
          title: 'Receivables outpacing revenue growth',
          metric: `Δ +${spread.toFixed(1)} pp`,
          severity: spread > 18 ? 'High' : 'Medium',
          evidence: `Receivables grew ${recGr.toFixed(1)}% vs revenue ${revGr.toFixed(1)}% in ${years[n]}.`,
          geminiPrompt: `Investigate why ${company.name}'s trade receivables grew ${recGr.toFixed(1)}% vs revenue ${revGr.toFixed(1)}% (+${spread.toFixed(1)} pp gap) in ${years[n]}. Assess channel-stuffing vs payment-term shift risk and list concrete checks for the annual filing notes.`,
        });
      }
    }
  }

  // 2. Interest coverage < 2.5x
  const ic = getValue(inputs, 'ic', n);
  if (Number.isFinite(ic) && ic > 0 && ic < 2.5) {
    flags.push({
      id: 'low_ic',
      title: 'Thin interest coverage buffer',
      metric: `${ic.toFixed(2)}x`,
      severity: ic < 1.5 ? 'High' : 'Medium',
      evidence: `EBIT / Interest Expense stands at ${ic.toFixed(2)}x in ${years[n]} (below 2.5x threshold).`,
      geminiPrompt: `Analyze ${company.name}'s interest coverage ratio of ${ic.toFixed(2)}x in ${years[n]}. Evaluate refinancing sensitivity if borrowing costs rise 150 bps and quantify EBITDA headroom before covenant pressure.`,
    });
  }

  // 3. Negative FCF for 2 consecutive years
  if (n >= 1) {
    const fcfT = getValue(inputs, 'fcf', n);
    const fcfT1 = getValue(inputs, 'fcf', n - 1);
    if (Number.isFinite(fcfT) && Number.isFinite(fcfT1) && fcfT < 0 && fcfT1 < 0) {
      flags.push({
        id: 'neg_fcf_streak',
        title: 'Negative free cash flow (2 consecutive years)',
        metric: `${sym}${formatNumber(fcfT, company.currency)} ${unitShort}`,
        severity: 'High',
        evidence: `FCF was ${sym}${formatNumber(fcfT1, company.currency)} ${unitShort} (${years[n - 1]}) and ${sym}${formatNumber(fcfT, company.currency)} ${unitShort} (${years[n]}).`,
        geminiPrompt: `Investigate ${company.name}'s two-year negative free cash flow streak (${years[n - 1]}: ${sym}${formatNumber(fcfT1, company.currency)} ${unitShort}, ${years[n]}: ${sym}${formatNumber(fcfT, company.currency)} ${unitShort}). Separate growth capex from structural working-capital drain.`,
      });
    }
  }

  // 4. Equity dilution / sharp capital jump proxy
  if (n >= 1) {
    const eqT = getValue(inputs, 'equity', n);
    const eqT1 = getValue(inputs, 'equity', n - 1);
    const patT = Math.max(0, getValue(inputs, 'pat', n));
    if (eqT1 > 0 && eqT - eqT1 > Math.max(patT * 1.45, eqT1 * 0.28)) {
      const jumpPct = ((eqT - eqT1) / eqT1) * 100;
      flags.push({
        id: 'equity_dilution',
        title: 'Potential equity dilution / capital issuance',
        metric: `+${jumpPct.toFixed(1)}% Eq`,
        severity: 'Watch',
        evidence: `Book equity rose +${jumpPct.toFixed(1)}% YoY in ${years[n]}, well above retained net profit.`,
        geminiPrompt: `Review ${company.name}'s sharp book equity increase of +${jumpPct.toFixed(1)}% in ${years[n]}. Check whether this stems from QIP/equity dilution, promoter pledge conversion, or revaluation reserves.`,
      });
    }
  }

  // 5. Accrual divergence (CFO / PAT < 65%)
  const cfoT = getValue(inputs, 'cfo', n);
  const patT = getValue(inputs, 'pat', n);
  if (patT > 0 && Number.isFinite(cfoT)) {
    const conv = (cfoT / patT) * 100;
    if (conv < 65) {
      flags.push({
        id: 'accrual_gap',
        title: 'Cash conversion divergence (CFO / PAT)',
        metric: `${conv.toFixed(1)}%`,
        severity: conv < 40 ? 'High' : 'Medium',
        evidence: `Operating cash converted only ${conv.toFixed(1)}% of reported PAT in ${years[n]}.`,
        geminiPrompt: `Audit the cash conversion gap at ${company.name} where CFO/PAT fell to ${conv.toFixed(1)}% in ${years[n]}. Break down inventory, receivables, and payables shifts explaining the accrual build-up.`,
      });
    }
  }

  // 6. Operating margin compression (>250 bps YoY)
  if (n >= 1) {
    const mT = getValue(inputs, 'ebitdam', n) * 100;
    const mT1 = getValue(inputs, 'ebitdam', n - 1) * 100;
    const dropBps = (mT1 - mT) * 100;
    if (Number.isFinite(dropBps) && dropBps > 250) {
      flags.push({
        id: 'margin_compression',
        title: 'EBITDA margin compression YoY',
        metric: `-${Math.round(dropBps)} bps`,
        severity: dropBps > 450 ? 'Medium' : 'Watch',
        evidence: `EBITDA margin contracted from ${mT1.toFixed(1)}% (${years[n - 1]}) to ${mT.toFixed(1)}% (${years[n]}).`,
        geminiPrompt: `Explain the ${Math.round(dropBps)} bps EBITDA margin contraction at ${company.name} from ${mT1.toFixed(1)}% to ${mT.toFixed(1)}%. Distinguish raw-material swings from fixed-cost deleverage.`,
      });
    }
  }

  // 7. Debt / Equity elevated (> 1.2x)
  const de = getValue(inputs, 'de', n);
  if (Number.isFinite(de) && de > 1.2) {
    flags.push({
      id: 'high_leverage',
      title: 'Elevated balance-sheet leverage',
      metric: `${de.toFixed(2)}x D/E`,
      severity: de > 2 ? 'High' : 'Watch',
      evidence: `Debt-to-Equity ratio reached ${de.toFixed(2)}x in ${years[n]}.`,
      geminiPrompt: `Stress-test ${company.name}'s ${de.toFixed(2)}x Debt/Equity profile in ${years[n]}. Compare debt maturity risk against annual operating cash flow generation.`,
    });
  }

  const rank: Record<ForensicSeverity, number> = { High: 0, Medium: 1, Watch: 2 };
  return flags.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

export function solveReverseDcf(
  inputs: FinancialInputs,
  assumptions: Assumptions,
  lastIndex: number,
  historicalYears: readonly string[] = HISTORICAL_YEARS,
  currency = 'INR',
): ReverseDcfResult {
  const spot = Math.max(0, assumptions.px);
  const revN = getValue(inputs, 'rev', lastIndex);
  const rev0 = getValue(inputs, 'rev', 0);
  const span = Math.max(1, lastIndex);
  const historicalCagrPct =
    revN > 0 && rev0 > 0 ? Number(((Math.pow(revN / rev0, 1 / span) - 1) * 100).toFixed(1)) : assumptions.g;

  const sym = getCurrencySymbol(currency);

  if (!(spot > 0 && assumptions.sh > 0 && revN > 0)) {
    return {
      currentPrice: spot,
      impliedGrowthPct: null,
      impliedTerminalMarginPct: assumptions.m,
      historicalCagrPct,
      modelForecastGrowthPct: assumptions.g,
      solvedPriceAtImplied: null,
      gapBps: null,
      narrative: 'Enter a valid current market price and share count to solve market-implied expectations.',
    };
  }

  const evalPx = (gPct: number): number =>
    computeDcf(inputs, { ...assumptions, g: gPct }, { lastIndex, historicalYears }).px;

  let lo = -10;
  let hi = 55;
  const pxLo = evalPx(lo);
  const pxHi = evalPx(hi);

  let implied = assumptions.g;
  if (Number.isFinite(pxLo) && Number.isFinite(pxHi)) {
    if (spot <= pxLo) {
      implied = lo;
    } else if (spot >= pxHi) {
      implied = hi;
    } else {
      for (let i = 0; i < 36; i++) {
        const mid = (lo + hi) / 2;
        const pxMid = evalPx(mid);
        if (!Number.isFinite(pxMid)) break;
        if (pxMid < spot) lo = mid;
        else hi = mid;
      }
      implied = (lo + hi) / 2;
    }
  }

  const roundedImplied = Number(implied.toFixed(1));
  const solvedPrice = evalPx(roundedImplied);
  const gapBps = Number(((roundedImplied - assumptions.g) * 100).toFixed(0));

  const narrative = `At current price ${sym}${formatNumber(spot, currency)}, the market is pricing in ${formatPercent(roundedImplied)} 5-year revenue CAGR at a ${formatPercent(assumptions.m)} terminal EBITDA margin (assuming ${formatPercent(assumptions.w)} WACC and ${formatPercent(assumptions.tg)} terminal growth).`;

  return {
    currentPrice: spot,
    impliedGrowthPct: roundedImplied,
    impliedTerminalMarginPct: assumptions.m,
    historicalCagrPct,
    modelForecastGrowthPct: assumptions.g,
    solvedPriceAtImplied: Number.isFinite(solvedPrice) ? Number(solvedPrice.toFixed(2)) : null,
    gapBps,
    narrative,
  };
}

export function computeMean(values: number[]): number {
  const valid = values.filter((v) => Number.isFinite(v));
  if (!valid.length) return NaN;
  return valid.reduce((acc, v) => acc + v, 0) / valid.length;
}

export function computePercentile(value: number, peers: number[]): number | null {
  const valid = peers.filter((v) => Number.isFinite(v));
  if (!Number.isFinite(value) || !valid.length) return null;
  const below = valid.filter((v) => v < value).length;
  const equal = valid.filter((v) => v === value).length;
  const pct = ((below + equal * 0.5) / valid.length) * 100;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

export function evaluateCellShortcut(currentValue: number, rawInput: string): number | null {
  const cleaned = rawInput.trim().replace(/,/g, '').replace(/\s+/g, '');
  if (!cleaned) return null;

  // Percentage adjustments: +10%, -5.5%
  const pctMatch = cleaned.match(/^([+-]\d+(?:\.\d+)?)%$/);
  if (pctMatch && Number.isFinite(currentValue)) {
    const delta = Number(pctMatch[1]);
    return Number((currentValue * (1 + delta / 100)).toFixed(2));
  }

  // Multiplier / divisor: *1.15, x1.15, /2
  const mulDivMatch = cleaned.match(/^([*xX/])(-?\d+(?:\.\d+)?)$/);
  if (mulDivMatch && Number.isFinite(currentValue)) {
    const op = mulDivMatch[1];
    const factor = Number(mulDivMatch[2]);
    if (!Number.isFinite(factor)) return null;
    if (op === '/') {
      if (Math.abs(factor) < 1e-9) return null;
      return Number((currentValue / factor).toFixed(2));
    }
    return Number((currentValue * factor).toFixed(2));
  }

  // Relative addition / subtraction with explicit leading +/- when preceded by '=' or explicit delta syntax (+=100)
  const relMatch = cleaned.match(/^([+-])=(\d+(?:\.\d+)?)$/);
  if (relMatch && Number.isFinite(currentValue)) {
    const sign = relMatch[1] === '+' ? 1 : -1;
    const amt = Number(relMatch[2]);
    return Number((currentValue + sign * amt).toFixed(2));
  }

  // Direct numeric value (allows leading + or -)
  const direct = Number(cleaned);
  if (!Number.isFinite(direct)) return null;
  return Number(direct.toFixed(2));
}
