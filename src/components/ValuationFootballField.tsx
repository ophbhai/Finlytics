import { useMemo, useState } from 'react';
import {
  computeDcf,
  formatNumber,
  getCurrencySymbol,
  getShortUnitLabel,
  getValue,
} from '../finance/engine.ts';
import type { CompanyProfile } from '../finance/types.ts';

export interface FootballFieldBar {
  id: string;
  label: string;
  low: number;
  mid: number;
  high: number;
  color: string;
}

export function computeFootballFieldRanges(company: CompanyProfile): {
  baseEv: number;
  bars: FootballFieldBar[];
} {
  const A = company.assumptions;
  const inputs = company.inputs;
  const histYears = company.years.length ? company.years : ['FY20', 'FY21', 'FY22', 'FY23', 'FY24'];
  const n = Math.max(0, histYears.length - 1);

  const safeEv = (v: number, fallback: number) => (Number.isFinite(v) && v > 0 ? v : fallback);

  const basePerp = computeDcf(inputs, A, { lastIndex: n, historicalYears: histYears });
  const baseEv = safeEv(basePerp.ev, Math.max(100, A.px * A.sh));

  const bearPerp = computeDcf(
    inputs,
    { ...A, g: Math.max(0.5, A.g - 3), m: Math.max(3, A.m - 2), w: A.w + 1 },
    { lastIndex: n, historicalYears: histYears },
  );
  const bullPerp = computeDcf(
    inputs,
    { ...A, g: A.g + 3, m: Math.min(75, A.m + 2), w: Math.max(4, A.w - 1) },
    { lastIndex: n, historicalYears: histYears },
  );

  const baseExit = computeDcf(inputs, A, { exitMultiple: A.xm, lastIndex: n, historicalYears: histYears });
  const bearExit = computeDcf(
    inputs,
    { ...A, g: Math.max(0.5, A.g - 2.5), m: Math.max(3, A.m - 2) },
    { exitMultiple: Math.max(4, A.xm - 2), lastIndex: n, historicalYears: histYears },
  );
  const bullExit = computeDcf(
    inputs,
    { ...A, g: A.g + 2.5, m: Math.min(75, A.m + 2) },
    { exitMultiple: A.xm + 2, lastIndex: n, historicalYears: histYears },
  );

  const ebitda = Math.max(0, safeEv(getValue(inputs, 'ebitda', n), 0));
  const pat = Math.max(0, safeEv(getValue(inputs, 'pat', n), 0));
  const debt = Math.max(0, safeEv(getValue(inputs, 'debt', n), 0));
  const cash = Math.max(0, safeEv(getValue(inputs, 'cash', n), 0));
  const equityBook = Math.max(0, safeEv(getValue(inputs, 'equity', n), 0));
  const netDebt = debt - cash;

  const evEbitdaLow = ebitda > 0 ? Math.max(0, 9.5 * ebitda) : baseEv * 0.72;
  const evEbitdaMid = ebitda > 0 ? Math.max(0, 12.5 * ebitda) : baseEv * 0.94;
  const evEbitdaHigh = ebitda > 0 ? Math.max(0, 15.5 * ebitda) : baseEv * 1.18;

  const peLow = pat > 0 ? Math.max(0, pat * 14 + netDebt) : baseEv * 0.75;
  const peMid = pat > 0 ? Math.max(0, pat * 18 + netDebt) : baseEv * 0.96;
  const peHigh = pat > 0 ? Math.max(0, pat * 22 + netDebt) : baseEv * 1.22;

  const bookEvBase = Math.max(equityBook + netDebt, baseEv * 0.35);
  const bookLow = bookEvBase * 0.85;
  const bookMid = bookEvBase * 1.05;
  const bookHigh = bookEvBase * 1.28;

  const normalize = (id: string, label: string, a: number, b: number, c: number, color: string): FootballFieldBar => {
    const sorted = [a, b, c].map((v) => Math.max(0, safeEv(v, baseEv))).sort((x, y) => x - y);
    return { id, label, low: sorted[0], mid: sorted[1], high: sorted[2], color };
  };

  return {
    baseEv,
    bars: [
      normalize('dcf-perp', 'DCF (Perpetuity Growth)', bearPerp.ev, basePerp.ev, bullPerp.ev, '#6366F1'),
      normalize('dcf-exit', 'DCF (Exit Multiple)', bearExit.ev, baseExit.ev, bullExit.ev, '#818CF8'),
      normalize('ev-ebitda', 'EV / EBITDA Comps', evEbitdaLow, evEbitdaMid, evEbitdaHigh, '#089981'),
      normalize('pe', 'P / E Comps', peLow, peMid, peHigh, '#F59E0B'),
      normalize('book', 'Book Value / Asset Floor', bookLow, bookMid, bookHigh, '#71717A'),
    ],
  };
}

interface ValuationFootballFieldProps {
  company: CompanyProfile;
}

export function ValuationFootballField({ company }: ValuationFootballFieldProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const sym = getCurrencySymbol(company.currency);
  const unitShort = getShortUnitLabel(company.unitLabel);

  const { baseEv, bars } = useMemo(() => computeFootballFieldRanges(company), [company]);

  const minDomain = Math.max(0, Math.min(...bars.map((b) => b.low), baseEv) * 0.88);
  const maxDomain = Math.max(...bars.map((b) => b.high), baseEv, minDomain + 1) * 1.08;
  const span = Math.max(1, maxDomain - minDomain);
  const toPct = (val: number) => Math.max(0, Math.min(100, ((val - minDomain) / span) * 100));

  const basePct = toPct(baseEv);
  const hoveredBar = bars.find((b) => b.id === hoveredId) ?? null;

  return (
    <div className="obsidian-card rounded-xl bg-[#0B0B0D] border border-white/[0.08] overflow-hidden flex flex-col">
      <div className="px-3.5 py-2.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[12.5px] font-semibold text-[#F5F5F7]">
            Valuation Football Field
          </h3>
          <p className="text-[10.5px] text-[#71717A]">
            Enterprise Value Range ({sym} {unitShort}) · Low / Median / High across 5 methodologies
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#6366F1]/40 bg-[#6366F1]/14 px-2.5 py-0.5 text-[10px] font-mono font-semibold text-[#a5b4fc] tabular-nums">
          Base: {sym}
          {formatNumber(baseEv, company.currency)} {unitShort}
        </span>
      </div>

      <div className="p-4 space-y-3">
        {hoveredBar && (
          <div className="px-2.5 py-1.5 rounded-md border border-[#6366F1]/35 bg-[#111114] font-mono tabular-nums text-[11px] flex flex-wrap items-center justify-between gap-2">
            <span className="font-sans font-semibold text-[#F5F5F7]">{hoveredBar.label}</span>
            <span className="text-[#A1A1AA]">
              Low <strong className="text-[#F5F5F7]">{sym}{formatNumber(hoveredBar.low, company.currency)}</strong> · Mid{' '}
              <strong className="text-[#a5b4fc]">{sym}{formatNumber(hoveredBar.mid, company.currency)}</strong> · High{' '}
              <strong className="text-[#F5F5F7]">{sym}{formatNumber(hoveredBar.high, company.currency)}</strong> {unitShort}
            </span>
          </div>
        )}

        <div className="relative pt-6 pb-2">
          {/* Vertical Dashed Base Reference Line */}
          <div className="pointer-events-none absolute top-0 bottom-2 left-[168px] right-2">
            <div
              className="absolute top-0 bottom-0 border-l border-dashed border-[#6366F1]"
              style={{ left: `${basePct}%` }}
            >
              <span className="absolute -top-0.5 -translate-x-1/2 whitespace-nowrap rounded-full border border-[#6366F1]/50 bg-[#6366F1] px-2 py-0.5 text-[9px] font-mono font-semibold text-white">
                Base EV
              </span>
            </div>
          </div>

          <div className="space-y-3.5">
            {bars.map((bar) => {
              const l = toPct(bar.low);
              const r = toPct(bar.high);
              const m = toPct(bar.mid);
              const width = Math.max(2, r - l);
              const isHovered = hoveredId === bar.id;
              return (
                <div
                  key={bar.id}
                  onMouseEnter={() => setHoveredId(bar.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  className={`grid grid-cols-[160px_1fr] gap-2 items-center rounded-md px-1 py-1 transition-colors cursor-pointer ${
                    isHovered ? 'bg-white/[0.03]' : ''
                  }`}
                >
                  <div className="text-[11px] font-medium text-[#E4E4E7] truncate pr-2">
                    {bar.label}
                  </div>
                  <div className="relative h-7 rounded bg-[#050506] border border-white/[0.06] pr-2">
                    {/* Bar Range */}
                    <div
                      className="absolute top-1 bottom-1 rounded transition-all duration-300"
                      style={{
                        left: `${l}%`,
                        width: `${width}%`,
                        background: `${bar.color}38`,
                        border: `1px solid ${bar.color}`,
                      }}
                    />
                    {/* Median Tick */}
                    <div
                      className="absolute top-0.5 bottom-0.5 w-[2px] rounded-full transition-all duration-300"
                      style={{
                        left: `${m}%`,
                        background: '#F5F5F7',
                      }}
                    />
                    {/* Range Labels */}
                    <div className="pointer-events-none absolute inset-0 px-2 flex items-center justify-between font-mono tabular-nums text-[9.5px] text-[#A1A1AA]">
                      <span>{formatNumber(bar.low, company.currency)}</span>
                      <span>{formatNumber(bar.high, company.currency)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Axis ticks */}
        <div className="grid grid-cols-[160px_1fr] gap-2 font-mono tabular-nums text-[10px] text-[#71717A] border-t border-white/[0.06] pt-2">
          <span>EV ({sym} {unitShort})</span>
          <div className="flex items-center justify-between">
            <span>{formatNumber(minDomain, company.currency)}</span>
            <span>{formatNumber((minDomain + maxDomain) / 2, company.currency)}</span>
            <span>{formatNumber(maxDomain, company.currency)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
