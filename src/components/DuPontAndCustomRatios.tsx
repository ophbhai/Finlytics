import { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Plus, Trash2 } from 'lucide-react';
import { formatMultiple, formatPercent, getValue } from '../finance/engine.ts';
import { HISTORICAL_YEARS, type CompanyProfile, type SeriesKey } from '../finance/types.ts';
import { safeReadJson, safeWriteJson } from '../lib/safeStorage.ts';

interface CustomRatioDef {
  id: string;
  name: string;
  numerator: SeriesKey;
  denominator: SeriesKey;
  format: 'pct' | 'mult';
}

const METRIC_CHIPS: Array<{ key: SeriesKey; label: string }> = [
  { key: 'rev', label: 'Revenue' },
  { key: 'ebitda', label: 'EBITDA' },
  { key: 'ebit', label: 'EBIT' },
  { key: 'pat', label: 'Net Profit (PAT)' },
  { key: 'cfo', label: 'Operating CF' },
  { key: 'fcf', label: 'Free Cash Flow' },
  { key: 'capex', label: 'Capex' },
  { key: 'debt', label: 'Total Debt' },
  { key: 'cash', label: 'Cash' },
  { key: 'equity', label: 'Equity' },
  { key: 'ta', label: 'Total Assets' },
  { key: 'int', label: 'Interest Exp.' },
  { key: 'rec', label: 'Receivables' },
  { key: 'inv', label: 'Inventory' },
];

const QUICK_PRESETS: Array<Omit<CustomRatioDef, 'id'>> = [
  { name: 'Capex % of Sales', numerator: 'capex', denominator: 'rev', format: 'pct' },
  { name: 'CFO / Revenue', numerator: 'cfo', denominator: 'rev', format: 'pct' },
  { name: 'Debt / EBITDA', numerator: 'debt', denominator: 'ebitda', format: 'mult' },
  { name: 'FCF / Equity', numerator: 'fcf', denominator: 'equity', format: 'pct' },
];

const LS_CUSTOM_RATIOS_KEY = 'finlytics_custom_ratios_v1';

function safeDivide(a: number, b: number): number {
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(b) < 1e-9) return NaN;
  const r = a / b;
  return Number.isFinite(r) ? r : NaN;
}

function TrendArrow({ curr, prev }: { curr: number; prev: number }) {
  if (!Number.isFinite(curr) || !Number.isFinite(prev)) return null;
  const up = curr >= prev;
  return (
    <span
      className={`inline-flex items-center font-mono text-[10.5px] ${
        up ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
      }`}
      title={`Prior year: ${prev.toFixed(2)}`}
    >
      {up ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
    </span>
  );
}

export function DuPontTreeCard({ company }: { company: CompanyProfile }) {
  const [factorMode, setFactorMode] = useState<'3' | '5'>('3');
  const years = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const n = years.length - 1;
  const prevIdx = Math.max(0, n - 1);

  const metrics = useMemo(() => {
    const read = (idx: number) => {
      const rev = getValue(company.inputs, 'rev', idx);
      const ebit = getValue(company.inputs, 'ebit', idx);
      const ebt = ebit - getValue(company.inputs, 'int', idx);
      const pat = getValue(company.inputs, 'pat', idx);
      const ta = getValue(company.inputs, 'ta', idx);
      const eq = getValue(company.inputs, 'equity', idx);
      return {
        roe: safeDivide(pat, eq) * 100,
        netMargin: safeDivide(pat, rev) * 100,
        taxBurden: safeDivide(pat, ebt),
        intBurden: safeDivide(ebt, ebit),
        ebitMargin: safeDivide(ebit, rev) * 100,
        assetTurn: safeDivide(rev, ta),
        leverage: safeDivide(ta, eq),
      };
    };
    return { curr: read(n), prev: read(prevIdx) };
  }, [company.inputs, n, prevIdx]);

  const nodes =
    factorMode === '3'
      ? [
          {
            label: 'Net Profit Margin',
            sub: 'PAT / Revenue',
            value: formatPercent(metrics.curr.netMargin),
            curr: metrics.curr.netMargin,
            prev: metrics.prev.netMargin,
            driver: 'Pricing & cost efficiency',
          },
          {
            label: 'Asset Turnover',
            sub: 'Revenue / Assets',
            value: formatMultiple(metrics.curr.assetTurn),
            curr: metrics.curr.assetTurn,
            prev: metrics.prev.assetTurn,
            driver: 'Capital utilization',
          },
          {
            label: 'Financial Leverage',
            sub: 'Assets / Equity',
            value: formatMultiple(metrics.curr.leverage),
            curr: metrics.curr.leverage,
            prev: metrics.prev.leverage,
            driver: 'Debt multiplier effect',
          },
        ]
      : [
          {
            label: 'Tax Burden',
            sub: 'PAT / EBT',
            value: formatMultiple(metrics.curr.taxBurden),
            curr: metrics.curr.taxBurden,
            prev: metrics.prev.taxBurden,
            driver: 'Effective tax retention',
          },
          {
            label: 'Interest Burden',
            sub: 'EBT / EBIT',
            value: formatMultiple(metrics.curr.intBurden),
            curr: metrics.curr.intBurden,
            prev: metrics.prev.intBurden,
            driver: 'Debt servicing drag',
          },
          {
            label: 'EBIT Margin',
            sub: 'EBIT / Revenue',
            value: formatPercent(metrics.curr.ebitMargin),
            curr: metrics.curr.ebitMargin,
            prev: metrics.prev.ebitMargin,
            driver: 'Core operating margin',
          },
          {
            label: 'Asset Turnover',
            sub: 'Revenue / Assets',
            value: formatMultiple(metrics.curr.assetTurn),
            curr: metrics.curr.assetTurn,
            prev: metrics.prev.assetTurn,
            driver: 'Sales per asset unit',
          },
          {
            label: 'Equity Multiplier',
            sub: 'Assets / Equity',
            value: formatMultiple(metrics.curr.leverage),
            curr: metrics.curr.leverage,
            prev: metrics.prev.leverage,
            driver: 'Balance-sheet leverage',
          },
        ];

  return (
    <section className="panel p-4 sm:p-5" aria-label="Interactive DuPont ROE Decomposition Tree">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
            Interactive DuPont ROE Decomposition Tree
          </h3>
          <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
            {factorMode === '3'
              ? 'ROE = Net Profit Margin × Asset Turnover × Financial Leverage'
              : 'ROE = Tax Burden × Interest Burden × EBIT Margin × Asset Turnover × Equity Multiplier'}
          </p>
        </div>
        <div className="seg" role="group" aria-label="DuPont factor mode">
          <button
            type="button"
            className={`btn text-xs py-1 px-2.5 ${factorMode === '3' ? 'act' : ''}`}
            onClick={() => setFactorMode('3')}
          >
            3-Factor
          </button>
          <button
            type="button"
            className={`btn text-xs py-1 px-2.5 ${factorMode === '5' ? 'act' : ''}`}
            onClick={() => setFactorMode('5')}
          >
            5-Factor
          </button>
        </div>
      </div>

      {/* Root ROE Node */}
      <div className="flex flex-col items-center">
        <div className="rounded-lg border border-[var(--mode-accent-border)] bg-[var(--mode-accent-soft)] px-6 py-3 text-center min-w-[210px]">
          <div className="text-[10.5px] uppercase tracking-[0.08em] font-semibold text-[var(--mode-accent-text)]">
            Return on Equity ({years[n]})
          </div>
          <div className="mt-1 flex items-center justify-center gap-1.5">
            <span className="font-mono tabular-nums text-[24px] font-semibold text-[var(--text-primary)]">
              {formatPercent(metrics.curr.roe)}
            </span>
            <TrendArrow curr={metrics.curr.roe} prev={metrics.prev.roe} />
          </div>
          <div className="text-[10.5px] font-mono text-[var(--text-muted)]">
            Prior: {formatPercent(metrics.prev.roe)}
          </div>
        </div>

        {/* Connector Stem */}
        <div className="w-px h-4 bg-[var(--border-strong)]" aria-hidden="true" />
        <div className="w-[75%] h-px bg-[var(--border-strong)] hidden md:block" aria-hidden="true" />

        {/* Driver Nodes */}
        <div
          className={`w-full grid gap-2.5 mt-2.5 ${
            factorMode === '3' ? 'grid-cols-1 md:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5'
          }`}
        >
          {nodes.map((node, idx) => (
            <div
              key={node.label}
              className="relative rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[var(--text-primary)]">
                  {node.label}
                </span>
                <TrendArrow curr={node.curr} prev={node.prev} />
              </div>
              <div className="font-mono tabular-nums text-[19px] font-semibold text-[var(--text-primary)] mt-1.5">
                {node.value}
              </div>
              <div className="text-[10.5px] font-mono text-[var(--text-muted)] mt-0.5">
                {node.sub}
              </div>
              <div className="text-[10.5px] text-[var(--text-secondary)] mt-1 pt-1 border-t border-[var(--border-subtle)]">
                {node.driver}
              </div>
              {idx < nodes.length - 1 && (
                <span
                  aria-hidden="true"
                  className="hidden lg:flex absolute -right-2.5 top-1/2 -translate-y-1/2 z-10 w-3.5 h-3.5 items-center justify-center rounded-full bg-[var(--bg-base)] border border-[var(--border-strong)] text-[9px] font-mono text-[var(--text-muted)]"
                >
                  ×
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function CustomRatioBuilder({ company }: { company: CompanyProfile }) {
  const [ratios, setRatios] = useState<CustomRatioDef[]>(() =>
    safeReadJson<CustomRatioDef[]>(
      LS_CUSTOM_RATIOS_KEY,
      [
        {
          id: 'default-capex-sales',
          name: 'Capex % of Sales',
          numerator: 'capex',
          denominator: 'rev',
          format: 'pct',
        },
      ],
      (v): v is CustomRatioDef[] => Array.isArray(v),
    ),
  );
  const [name, setName] = useState('');
  const [numerator, setNumerator] = useState<SeriesKey>('fcf');
  const [denominator, setDenominator] = useState<SeriesKey>('rev');
  const [format, setFormat] = useState<'pct' | 'mult'>('pct');

  const years = company.years.length ? company.years : [...HISTORICAL_YEARS];

  const persist = (next: CustomRatioDef[]) => {
    setRatios(next);
    safeWriteJson(LS_CUSTOM_RATIOS_KEY, next);
  };

  const handleAdd = () => {
    const numLabel = METRIC_CHIPS.find((c) => c.key === numerator)?.label ?? numerator;
    const denLabel = METRIC_CHIPS.find((c) => c.key === denominator)?.label ?? denominator;
    const cleanName = name.trim() || `${numLabel} / ${denLabel}`;
    persist([
      ...ratios,
      {
        id: `custom-${Date.now()}`,
        name: cleanName,
        numerator,
        denominator,
        format,
      },
    ]);
    setName('');
  };

  const handlePreset = (preset: Omit<CustomRatioDef, 'id'>) => {
    if (ratios.some((r) => r.numerator === preset.numerator && r.denominator === preset.denominator)) return;
    persist([...ratios, { ...preset, id: `custom-${Date.now()}-${preset.numerator}` }]);
  };

  return (
    <section className="panel" aria-label="Custom Ratio and Formula Builder">
      <div className="ph flex flex-wrap items-center justify-between gap-2">
        <span>Custom Ratio &amp; Formula Builder</span>
        <span className="font-mono text-[10.5px]">Saved locally · Computes across all {years.length} years</span>
      </div>

      <div className="p-4 space-y-3.5 border-b border-[var(--border-subtle)]">
        <div className="flex flex-wrap items-end gap-2.5">
          <label className="flex flex-col gap-1 text-[11px] text-[var(--text-secondary)]">
            Metric Label
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
              placeholder="e.g. FCF Margin %"
              className="fs-input text-xs w-44"
            />
          </label>

          <label className="flex flex-col gap-1 text-[11px] text-[var(--text-secondary)]">
            Numerator
            <select
              value={numerator}
              onChange={(e) => setNumerator(e.target.value as SeriesKey)}
              className="fs-select text-xs"
            >
              {METRIC_CHIPS.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>

          <span className="font-mono text-sm font-semibold pb-1.5 text-[var(--text-muted)]">÷</span>

          <label className="flex flex-col gap-1 text-[11px] text-[var(--text-secondary)]">
            Denominator
            <select
              value={denominator}
              onChange={(e) => setDenominator(e.target.value as SeriesKey)}
              className="fs-select text-xs"
            >
              {METRIC_CHIPS.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>

          <div className="seg" role="group" aria-label="Custom ratio output format">
            <button
              type="button"
              className={`btn text-xs py-1 px-2.5 ${format === 'pct' ? 'act' : ''}`}
              onClick={() => setFormat('pct')}
            >
              %
            </button>
            <button
              type="button"
              className={`btn text-xs py-1 px-2.5 ${format === 'mult' ? 'act' : ''}`}
              onClick={() => setFormat('mult')}
            >
              ×
            </button>
          </div>

          <button
            type="button"
            onClick={handleAdd}
            className="btn pri text-xs py-1.5 px-3 inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Add Ratio
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-[var(--text-muted)] mr-1">Quick add:</span>
          {QUICK_PRESETS.map((p) => (
            <button
              key={p.name}
              type="button"
              onClick={() => handlePreset(p)}
              className="px-2 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--mode-accent-border)] cursor-pointer transition-colors"
            >
              + {p.name}
            </button>
          ))}
        </div>
      </div>

      {ratios.length > 0 && (
        <div className="overflow-x-auto">
          <table className="fs-table num">
            <thead>
              <tr>
                <th>Custom Metric</th>
                <th>Formula</th>
                {years.map((y) => (
                  <th key={y}>{y}</th>
                ))}
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {ratios.map((r) => {
                const numLbl = METRIC_CHIPS.find((c) => c.key === r.numerator)?.label ?? r.numerator;
                const denLbl = METRIC_CHIPS.find((c) => c.key === r.denominator)?.label ?? r.denominator;
                return (
                  <tr key={r.id}>
                    <td>{r.name}</td>
                    <td className="text-[10.5px] text-[var(--text-muted)] font-mono">
                      {numLbl} ÷ {denLbl}
                    </td>
                    {years.map((y, idx) => {
                      const ratioVal = safeDivide(
                        getValue(company.inputs, r.numerator, idx),
                        getValue(company.inputs, r.denominator, idx),
                      );
                      return (
                        <td key={y}>
                          {r.format === 'pct' ? formatPercent(ratioVal * 100) : formatMultiple(ratioVal)}
                        </td>
                      );
                    })}
                    <td className="text-right">
                      <button
                        type="button"
                        aria-label={`Remove ${r.name}`}
                        onClick={() => persist(ratios.filter((item) => item.id !== r.id))}
                        className="p-1 rounded bg-transparent border-0 text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
