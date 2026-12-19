import { memo, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatNumber, getCurrencySymbol, getShortUnitLabel, getValue } from '../finance/engine.ts';
import { HISTORICAL_YEARS, type CompanyProfile } from '../finance/types.ts';

interface WaterfallDatum {
  name: string;
  base: number;
  amount: number;
  rawDelta: number;
  isTotal?: boolean;
  color: string;
}

export const CashFlowWaterfallCard = memo(function CashFlowWaterfallCard({
  company,
}: {
  company: CompanyProfile;
}) {
  const years = company.years.length ? company.years : [...HISTORICAL_YEARS];
  const [selectedIdx, setSelectedIdx] = useState<number>(Math.max(0, years.length - 1));
  const safeIdx = Math.min(selectedIdx, Math.max(0, years.length - 1));
  const sym = getCurrencySymbol(company.currency);
  const unitShort = getShortUnitLabel(company.unitLabel);

  const { data, netCashChange, fcf } = useMemo(() => {
    const inputs = company.inputs;
    const cfo = getValue(inputs, 'cfo', safeIdx);
    const capex = Math.abs(getValue(inputs, 'capex', safeIdx));
    const computedFcf = cfo - capex;
    const prevIdx = Math.max(0, safeIdx - 1);
    const debtDelta = safeIdx >= 1 ? getValue(inputs, 'debt', safeIdx) - getValue(inputs, 'debt', prevIdx) : 0;
    const cashDelta = safeIdx >= 1 ? getValue(inputs, 'cash', safeIdx) - getValue(inputs, 'cash', prevIdx) : computedFcf + debtDelta;
    // Residual financing outflow representing dividends, buybacks & other financing items
    const residualDivBuyback = computedFcf + debtDelta - cashDelta;
    const divOutflow = Number.isFinite(residualDivBuyback) ? -residualDivBuyback : 0;

    const buildStep = (name: string, start: number, delta: number, isTotal = false): WaterfallDatum => {
      if (isTotal) {
        return {
          name,
          base: delta >= 0 ? 0 : delta,
          amount: Math.abs(delta),
          rawDelta: delta,
          isTotal: true,
          color: delta >= 0 ? 'var(--mode-accent)' : 'var(--sem-neg)',
        };
      }
      const next = start + delta;
      return {
        name,
        base: Math.min(start, next),
        amount: Math.max(0.01, Math.abs(delta)),
        rawDelta: delta,
        color: delta >= 0 ? 'var(--sem-pos)' : 'var(--sem-neg)',
      };
    };

    const s1 = buildStep('Op. Cash Flow', 0, cfo, true);
    const s2 = buildStep('(-) Capex', cfo, -capex);
    const s3 = buildStep('Free Cash Flow', 0, computedFcf, true);
    const s4 = buildStep(debtDelta >= 0 ? '(+) Debt Issued' : '(-) Debt Repaid', computedFcf, debtDelta);
    const afterDebt = computedFcf + debtDelta;
    const s5 = buildStep(divOutflow <= 0 ? '(-) Div / Buyback' : '(+) Equity / Other', afterDebt, divOutflow);
    const s6 = buildStep('Net Cash Δ', 0, afterDebt + divOutflow, true);

    return {
      data: [s1, s2, s3, s4, s5, s6],
      netCashChange: afterDebt + divOutflow,
      fcf: computedFcf,
    };
  }, [company.inputs, safeIdx]);

  return (
    <section className="panel" aria-label="Capital Allocation and Cash Flow Waterfall">
      <div className="ph flex flex-wrap items-center justify-between gap-2">
        <div>
          <span>Capital Allocation &amp; Cash Flow Waterfall</span>
          <span className="ml-2 font-mono text-[11px]">
            {sym} {unitShort} · FCF {sym}{formatNumber(fcf, company.currency)} · Net Δ {netCashChange >= 0 ? '+' : ''}
            {sym}{formatNumber(netCashChange, company.currency)}
          </span>
        </div>
        <div className="seg" role="tablist" aria-label="Select waterfall fiscal year">
          {years.slice(-5).map((yr) => {
            const idx = years.indexOf(yr);
            return (
              <button
                key={yr}
                type="button"
                role="tab"
                aria-selected={safeIdx === idx}
                onClick={() => setSelectedIdx(idx)}
                className={`btn text-[11px] py-0.5 px-2 num ${safeIdx === idx ? 'act' : ''}`}
              >
                {yr}
              </button>
            );
          })}
        </div>
      </div>
      <div className="p-3.5 h-[265px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 12, right: 16, left: 6, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fontSize: 10.5, fill: 'var(--chart-axis)' }}
              stroke="var(--border-subtle)"
              interval={0}
            />
            <YAxis
              tick={{ fontSize: 10.5, fill: 'var(--chart-axis)' }}
              stroke="var(--border-subtle)"
              tickFormatter={(v) => formatNumber(Number(v), company.currency)}
              width={64}
            />
            <ReferenceLine y={0} stroke="var(--chart-zero)" />
            <Tooltip
              cursor={{ fill: 'rgba(148,163,184,0.08)' }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0]?.payload as WaterfallDatum | undefined;
                if (!d) return null;
                return (
                  <div
                    className="rounded-md border px-2.5 py-2 shadow-xl text-[11px] font-mono"
                    style={{
                      background: 'var(--bg-elevated)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <div className="font-sans font-semibold mb-1">{d.name} ({years[safeIdx]})</div>
                    <div>
                      {d.rawDelta >= 0 ? '+' : ''}
                      {sym}
                      {formatNumber(d.rawDelta, company.currency)} {unitShort}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
                      {d.isTotal ? 'Subtotal / Ending Position' : 'Cash Bridge Step'}
                    </div>
                  </div>
                );
              }}
            />
            <Bar dataKey="base" stackId="wf" fill="transparent" isAnimationActive={false} />
            <Bar dataKey="amount" stackId="wf" radius={[3, 3, 0, 0]} isAnimationActive={false}>
              {data.map((entry) => (
                <Cell key={entry.name} fill={entry.color} opacity={entry.isTotal ? 0.92 : 0.8} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
});
