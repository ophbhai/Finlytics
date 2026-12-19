import type { CompanyProfile, InputSeriesKey } from '../finance/types.ts';
import { getValue } from '../finance/engine.ts';

export interface ProposedStatementChange {
  id: string;
  key: InputSeriesKey;
  label: string;
  yearIndex: number;
  yearLabel: string;
  oldValue: number;
  newValue: number;
  deltaPct: number;
  reason: string;
}

export interface AuditStatusSummary {
  status: 'balanced' | 'warning' | 'unverified';
  label: string;
  detail: string;
}

const VALID_INPUT_KEYS: ReadonlySet<string> = new Set([
  'rev', 'mat', 'emp', 'oox', 'da', 'int', 'tax',
  'ppe', 'inv', 'rec', 'cash', 'oth',
  'pay', 'debt', 'othl', 'equity',
  'cfo', 'capex',
]);

export const INPUT_KEY_LABELS: Record<InputSeriesKey, string> = {
  rev: 'Revenue',
  mat: 'Materials / COGS',
  emp: 'Employee Cost',
  oox: 'Other Opex',
  da: 'Depreciation & Amortisation',
  int: 'Finance Cost / Interest',
  tax: 'Tax Expense',
  ppe: 'PP&E / Fixed Assets',
  inv: 'Inventory',
  rec: 'Receivables',
  cash: 'Cash & Equivalents',
  oth: 'Other Assets',
  pay: 'Payables',
  debt: 'Total Debt',
  othl: 'Other Liabilities',
  equity: 'Shareholders Equity',
  cfo: 'Operating Cash Flow',
  capex: 'Capital Expenditure',
};

/**
 * Mode 1 (Company Studio) strictly lists private uploaded companies or internal
 * demo reporting companies — never web-fetched public tickers.
 */
export function isPrivateStudioCompany(company: CompanyProfile): boolean {
  const hasWebSources = Array.isArray(company.sourceUrls) && company.sourceUrls.length > 0;
  if (hasWebSources && !company.isIllustrativeDemo) return false;
  if (company.exchange && ['NASDAQ', 'NYSE', 'NSE', 'BSE'].includes(company.exchange.toUpperCase()) && !company.isIllustrativeDemo) {
    return false;
  }
  return true;
}

export function computeAuditStatus(company: CompanyProfile | null): AuditStatusSummary {
  if (!company || !company.years.length) {
    return { status: 'unverified', label: 'No Report', detail: 'Upload a report to run tie-out checks' };
  }
  const n = company.years.length - 1;
  const totalAssets = getValue(company.inputs, 'ta', n);
  const totalLiabEq = getValue(company.inputs, 'tle', n);
  const diff = Math.abs(totalAssets - totalLiabEq);
  const tol = Math.max(1, Math.abs(totalAssets) * 0.005);

  if (diff <= tol) {
    return {
      status: 'balanced',
      label: 'BS Tied',
      detail: `${company.years[n]} Assets match Liabilities + Equity (diff ${diff.toFixed(1)})`,
    };
  }
  return {
    status: 'warning',
    label: 'Check Tie',
    detail: `${company.years[n]} balance sheet discrepancy of ${diff.toFixed(1)} ${company.unitLabel}`,
  };
}

export function normalizeProposedChanges(
  rawList: unknown,
  company: CompanyProfile,
): ProposedStatementChange[] {
  if (!Array.isArray(rawList)) return [];
  const out: ProposedStatementChange[] = [];

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;

    const rawKey = typeof item['key'] === 'string' ? item['key'].trim() : '';
    if (!VALID_INPUT_KEYS.has(rawKey)) continue;
    const key = rawKey as InputSeriesKey;

    const yearLabelRaw = typeof item['yearLabel'] === 'string' ? item['yearLabel'].trim() : '';
    let yearIndex = typeof item['yearIndex'] === 'number' && Number.isInteger(item['yearIndex'])
      ? item['yearIndex']
      : -1;

    if (yearLabelRaw) {
      const matched = company.years.findIndex(
        (y) => y.toLowerCase() === yearLabelRaw.toLowerCase(),
      );
      if (matched >= 0) yearIndex = matched;
    }
    if (yearIndex < 0 || yearIndex >= company.years.length) {
      yearIndex = company.years.length - 1;
    }

    const oldValue = company.inputs[key][yearIndex] ?? 0;
    const newValueRaw = Number(item['newValue']);
    if (!Number.isFinite(newValueRaw)) continue;
    const newValue = Number(newValueRaw.toFixed(2));
    if (Math.abs(newValue - oldValue) < 0.001) continue;

    const deltaPct = oldValue !== 0 ? Number((((newValue - oldValue) / Math.abs(oldValue)) * 100).toFixed(1)) : 0;
    const reason = typeof item['reason'] === 'string' && item['reason'].trim()
      ? item['reason'].trim()
      : `Adjusted ${INPUT_KEY_LABELS[key]} for ${company.years[yearIndex]}`;

    out.push({
      id: `chg-${key}-${yearIndex}-${i}`,
      key,
      label: INPUT_KEY_LABELS[key],
      yearIndex,
      yearLabel: company.years[yearIndex],
      oldValue,
      newValue,
      deltaPct,
      reason,
    });
  }

  return out;
}

export function applyProposedChangesToInputs(
  inputs: CompanyProfile['inputs'],
  changes: ProposedStatementChange[],
): CompanyProfile['inputs'] {
  const next = structuredClone(inputs);
  for (const chg of changes) {
    if (next[chg.key] && chg.yearIndex >= 0 && chg.yearIndex < next[chg.key].length) {
      next[chg.key][chg.yearIndex] = chg.newValue;
    }
  }
  return next;
}
