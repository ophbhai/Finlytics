import { useMemo } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  DEFAULT_ASSUMPTIONS,
  SCENARIO_PRESETS,
  computeDcf,
  formatNumber,
  formatPercent,
  getCurrencySymbol,
  getShortUnitLabel,
} from '../finance/engine.ts';
import type { Assumptions, CompanyProfile, ScenarioKey } from '../finance/types.ts';

interface ScenarioControlBarProps {
  company: CompanyProfile;
  onUpdateAssumptions: (patch: Partial<Assumptions>) => void;
  compact?: boolean;
}

const DRIVERS: Array<{
  key: keyof Pick<Assumptions, 'g' | 'm' | 'cx' | 'nwc' | 'w' | 'tg'>;
  label: string;
  min: number;
  max: number;
  step: number;
  suffix: string;
}> = [
  { key: 'g', label: 'Rev Growth CAGR', min: 0, max: 35, step: 0.5, suffix: '%' },
  { key: 'm', label: 'EBITDA Margin', min: 3, max: 65, step: 0.5, suffix: '%' },
  { key: 'cx', label: 'CapEx % Rev', min: 0.5, max: 25, step: 0.5, suffix: '%' },
  { key: 'nwc', label: 'Working Cap % Δ', min: 0, max: 30, step: 0.5, suffix: '%' },
  { key: 'w', label: 'WACC', min: 5, max: 18, step: 0.25, suffix: '%' },
  { key: 'tg', label: 'Terminal Growth', min: 1, max: 7, step: 0.25, suffix: '%' },
];

export function safeNum(val: number, fallback = 0): number {
  return Number.isFinite(val) ? val : fallback;
}

export function ScenarioControlBar({
  company,
  onUpdateAssumptions,
  compact = false,
}: ScenarioControlBarProps) {
  const A = company.assumptions;
  const histYears = company.years.length ? company.years : ['FY20', 'FY21', 'FY22', 'FY23', 'FY24'];
  const n = Math.max(0, histYears.length - 1);
  const sym = getCurrencySymbol(company.currency);
  const unitShort = getShortUnitLabel(company.unitLabel);

  const dcf = useMemo(
    () =>
      computeDcf(company.inputs, A, {
        lastIndex: n,
        historicalYears: histYears,
      }),
    [company.inputs, A, n, histYears],
  );

  const fcLast = dcf.f[dcf.f.length - 1];
  const fc3 = dcf.f[Math.min(2, dcf.f.length - 1)];

  const applyScenario = (sc: ScenarioKey) => {
    const preset = SCENARIO_PRESETS[sc];
    const delta = sc === 'bear' ? { cx: 1.5, nwc: 2, w: 1.0, tg: -0.5, xm: -2 } : sc === 'bull' ? { cx: -0.5, nwc: -1, w: -0.75, tg: 0.5, xm: 2 } : { cx: 0, nwc: 0, w: 0, tg: 0, xm: 0 };
    onUpdateAssumptions({
      sc,
      g: preset.g,
      m: preset.m,
      da: DEFAULT_ASSUMPTIONS.da,
      cx: Math.max(0.5, DEFAULT_ASSUMPTIONS.cx + delta.cx),
      nwc: Math.max(0, DEFAULT_ASSUMPTIONS.nwc + delta.nwc),
      tx: DEFAULT_ASSUMPTIONS.tx,
      w: Math.max(5, DEFAULT_ASSUMPTIONS.w + delta.w),
      tg: Math.max(1, DEFAULT_ASSUMPTIONS.tg + delta.tg),
      xm: Math.max(4, DEFAULT_ASSUMPTIONS.xm + delta.xm),
    });
  };

  const resetToBase = () => {
    onUpdateAssumptions({
      sc: 'base',
      g: DEFAULT_ASSUMPTIONS.g,
      m: DEFAULT_ASSUMPTIONS.m,
      da: DEFAULT_ASSUMPTIONS.da,
      cx: DEFAULT_ASSUMPTIONS.cx,
      nwc: DEFAULT_ASSUMPTIONS.nwc,
      tx: DEFAULT_ASSUMPTIONS.tx,
      w: DEFAULT_ASSUMPTIONS.w,
      tg: DEFAULT_ASSUMPTIONS.tg,
      xm: DEFAULT_ASSUMPTIONS.xm,
    });
  };

  const upsidePct = A.px > 0 && Number.isFinite(dcf.px) ? ((dcf.px - A.px) / A.px) * 100 : 0;

  return (
    <section
      aria-label="Dynamic 3-Statement Scenario Control Bar"
      className="obsidian-card sticky top-0 z-20 rounded-xl bg-[#0B0B0D]/95 backdrop-blur border border-white/[0.08] p-3 mb-3 space-y-3"
    >
      {/* Top Row: Segmented Scenario Pills + Live Cascade Readout + Reset */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[10.5px] font-mono uppercase tracking-wider text-[#71717A]">
            Scenario
          </span>
          <div
            role="group"
            aria-label="Scenario presets"
            className="inline-flex items-center rounded-lg border border-white/[0.08] bg-[#050506] p-0.5 gap-0.5"
          >
            {(
              [
                {
                  key: 'bear' as ScenarioKey,
                  label: 'Bear Case',
                  activeCls: 'bg-[#F23645]/18 text-[#fb7185] border-[#F23645]/40',
                },
                {
                  key: 'base' as ScenarioKey,
                  label: 'Base Case',
                  activeCls: 'bg-[#6366F1]/20 text-[#a5b4fc] border-[#6366F1]/45',
                },
                {
                  key: 'bull' as ScenarioKey,
                  label: 'Bull Case',
                  activeCls: 'bg-[#089981]/18 text-[#34d399] border-[#089981]/40',
                },
              ] as const
            ).map((opt) => {
              const active = A.sc === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => applyScenario(opt.key)}
                  aria-pressed={active}
                  className={`btn-tactile px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                    active
                      ? opt.activeCls
                      : 'border-transparent text-[#A1A1AA] hover:text-[#F5F5F7] hover:bg-white/[0.04]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          {A.sc === 'custom' && (
            <span className="text-[10px] font-mono px-2 py-0.5 rounded border border-[#6366F1]/35 bg-[#6366F1]/12 text-[#a5b4fc]">
              Custom
            </span>
          )}
          <button
            type="button"
            onClick={resetToBase}
            className="btn-tactile inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/[0.08] bg-[#111114] hover:bg-[#18181C] text-[11px] text-[#A1A1AA] hover:text-[#F5F5F7] cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Reset Assumptions
          </button>
        </div>

        {/* Live Cascade Metrics */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums text-[11px]">
          <div>
            <span className="text-[#71717A] mr-1">Y3 Rev</span>
            <span className="text-[#F5F5F7] font-semibold">
              {sym}
              {formatNumber(safeNum(fc3?.rev), company.currency)} {unitShort}
            </span>
          </div>
          <div>
            <span className="text-[#71717A] mr-1">Y5 EBITDA</span>
            <span className="text-[#F5F5F7] font-semibold">
              {sym}
              {formatNumber(safeNum(fcLast?.ebitda), company.currency)} {unitShort}
            </span>
          </div>
          <div>
            <span className="text-[#71717A] mr-1">Y5 FCF</span>
            <span className="text-[#F5F5F7] font-semibold">
              {sym}
              {formatNumber(safeNum(fcLast?.fcff), company.currency)} {unitShort}
            </span>
          </div>
          <div>
            <span className="text-[#71717A] mr-1">EV</span>
            <span className="text-[#a5b4fc] font-semibold">
              {sym}
              {formatNumber(safeNum(dcf.ev), company.currency)} {unitShort}
            </span>
          </div>
          <div>
            <span className="text-[#71717A] mr-1">Implied Eq</span>
            <span className="text-[#F5F5F7] font-semibold">
              {sym}
              {formatNumber(safeNum(dcf.eq), company.currency)} {unitShort}
            </span>
          </div>
          <div className="px-2 py-0.5 rounded border border-[#6366F1]/35 bg-[#6366F1]/12">
            <span className="text-[#a5b4fc] font-semibold">
              {sym}
              {formatNumber(safeNum(dcf.px), company.currency)}/sh
            </span>
            <span
              className={`ml-1.5 text-[10px] ${
                upsidePct >= 0 ? 'text-[#089981]' : 'text-[#F23645]'
              }`}
            >
              {formatPercent(safeNum(upsidePct))}
            </span>
          </div>
        </div>
      </div>

      {/* Driver Sliders Grid */}
      <div
        className={`grid gap-x-4 gap-y-2.5 pt-2 border-t border-white/[0.06] ${
          compact ? 'grid-cols-2 lg:grid-cols-6' : 'grid-cols-2 md:grid-cols-3 xl:grid-cols-6'
        }`}
      >
        {DRIVERS.map((d) => {
          const val = safeNum(A[d.key], DEFAULT_ASSUMPTIONS[d.key]);
          return (
            <div key={d.key} className="space-y-1 min-w-0">
              <div className="flex items-center justify-between gap-1">
                <label
                  htmlFor={`sc-driver-${d.key}`}
                  className="text-[10.5px] text-[#A1A1AA] truncate"
                >
                  {d.label}
                </label>
                <div className="inline-flex items-center gap-0.5 shrink-0">
                  <input
                    id={`sc-input-${d.key}`}
                    type="number"
                    min={d.min}
                    max={d.max}
                    step={d.step}
                    value={val}
                    aria-label={`${d.label} numeric input`}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      if (!Number.isFinite(next)) return;
                      const clamped = Math.max(d.min, Math.min(d.max, next));
                      onUpdateAssumptions({ [d.key]: clamped, sc: 'custom' });
                    }}
                    className="w-[48px] bg-[#050506] border border-white/[0.1] rounded px-1 py-0.5 text-right font-mono tabular-nums text-[10.5px] text-[#F5F5F7] focus:outline-none focus:border-[#6366F1]"
                  />
                  <span className="text-[10px] font-mono text-[#71717A]">{d.suffix}</span>
                </div>
              </div>
              <input
                id={`sc-driver-${d.key}`}
                type="range"
                min={d.min}
                max={d.max}
                step={d.step}
                value={val}
                aria-label={`${d.label} slider`}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  if (!Number.isFinite(next)) return;
                  onUpdateAssumptions({ [d.key]: next, sc: 'custom' });
                }}
                className="w-full h-1.5 rounded-full accent-[#6366F1] cursor-pointer"
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
