import { useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import {
  computeDcf,
  formatNumber,
  getCurrencySymbol,
  getShortUnitLabel,
} from '../finance/engine.ts';
import type { CompanyProfile } from '../finance/types.ts';

type SensitivityColMode = 'tg' | 'xm';

export interface DcfSensitivityCell {
  rowVal: number;
  colVal: number;
  ev: number;
  eq: number;
  px: number;
  deltaVsBasePct: number;
}

export function buildSensitivityMatrix(
  company: CompanyProfile,
  colMode: SensitivityColMode,
): {
  waccValues: number[];
  colValues: number[];
  baseEv: number;
  matrix: DcfSensitivityCell[][];
} {
  const A = company.assumptions;
  const histYears = company.years.length ? company.years : ['FY20', 'FY21', 'FY22', 'FY23', 'FY24'];
  const n = Math.max(0, histYears.length - 1);

  const waccOffsets = [-1.0, -0.5, 0, 0.5, 1.0];
  const colOffsets = colMode === 'tg' ? [-1.0, -0.5, 0, 0.5, 1.0] : [-2, -1, 0, 1, 2];

  const waccValues = waccOffsets.map((d) => Number(Math.max(2, A.w + d).toFixed(1)));
  const colValues = colOffsets.map((d) =>
    Number(Math.max(colMode === 'tg' ? 0.5 : 2, (colMode === 'tg' ? A.tg : A.xm) + d).toFixed(1)),
  );

  const baseDcf = computeDcf(company.inputs, A, {
    wacc: A.w,
    terminalGrowth: A.tg,
    exitMultiple: colMode === 'xm' ? A.xm : undefined,
    lastIndex: n,
    historicalYears: histYears,
  });
  const baseEv = Number.isFinite(baseDcf.ev) && baseDcf.ev !== 0 ? baseDcf.ev : 1;

  const matrix = waccValues.map((w) =>
    colValues.map((cv) => {
      const safeG = colMode === 'tg' ? Math.min(cv, w - 0.5) : A.tg;
      const dcf = computeDcf(company.inputs, A, {
        wacc: w,
        terminalGrowth: Math.max(0.2, safeG),
        exitMultiple: colMode === 'xm' ? cv : undefined,
        lastIndex: n,
        historicalYears: histYears,
      });
      const ev = Number.isFinite(dcf.ev) ? dcf.ev : 0;
      const eq = Number.isFinite(dcf.eq) ? dcf.eq : 0;
      const px = Number.isFinite(dcf.px) ? dcf.px : 0;
      const deltaVsBasePct = baseEv !== 0 ? ((ev - baseEv) / Math.abs(baseEv)) * 100 : 0;
      return {
        rowVal: w,
        colVal: cv,
        ev,
        eq,
        px,
        deltaVsBasePct: Number.isFinite(deltaVsBasePct) ? deltaVsBasePct : 0,
      };
    }),
  );

  return { waccValues, colValues, baseEv, matrix };
}

interface DcfSensitivityHeatmapProps {
  company: CompanyProfile;
  onSelectCell?: (wacc: number, colVal: number, mode: SensitivityColMode) => void;
  onAskGemini?: (prompt: string) => void;
}

export function DcfSensitivityHeatmap({
  company,
  onSelectCell,
  onAskGemini,
}: DcfSensitivityHeatmapProps) {
  const [colMode, setColMode] = useState<SensitivityColMode>('tg');
  const [hovered, setHovered] = useState<{ r: number; c: number } | null>(null);

  const sym = getCurrencySymbol(company.currency);
  const unitShort = getShortUnitLabel(company.unitLabel);

  const { waccValues, colValues, baseEv, matrix } = useMemo(
    () => buildSensitivityMatrix(company, colMode),
    [company, colMode],
  );

  const flatEvs = matrix.flat().map((c) => c.ev);
  const minEv = Math.min(...flatEvs);
  const maxEv = Math.max(...flatEvs);

  const hoveredCell = hovered ? matrix[hovered.r]?.[hovered.c] : null;

  const cellStyle = (cell: DcfSensitivityCell, isCenter: boolean) => {
    if (isCenter) {
      return 'bg-[#111114] text-[#F5F5F7] border-[#6366F1] ring-1 ring-[#6366F1]/70 font-semibold';
    }
    if (cell.deltaVsBasePct > 12) {
      return 'bg-[#089981]/28 text-[#d1fae5] border-[#089981]/45';
    }
    if (cell.deltaVsBasePct > 2) {
      return 'bg-[#089981]/14 text-[#a7f3d0] border-[#089981]/25';
    }
    if (cell.deltaVsBasePct < -12) {
      return 'bg-[#F23645]/28 text-[#ffe4e6] border-[#F23645]/45';
    }
    if (cell.deltaVsBasePct < -2) {
      return 'bg-[#F23645]/14 text-[#fecdd3] border-[#F23645]/25';
    }
    return 'bg-[#111114] text-[#E4E4E7] border-white/[0.08]';
  };

  const handleStressTest = () => {
    if (!onAskGemini) return;
    const A = company.assumptions;
    const prompt = [
      `Stress-test the DCF valuation for ${company.name} (Private Studio Model):`,
      `- Active WACC: ${A.w.toFixed(1)}% | Terminal Growth: ${A.tg.toFixed(1)}% | Exit EV/EBITDA: ${A.xm.toFixed(1)}x`,
      `- Base Implied EV: ${sym}${formatNumber(baseEv, company.currency)} ${unitShort}`,
      `- 5x5 Sensitivity Range (${colMode === 'tg' ? 'WACC vs Terminal g' : 'WACC vs Exit EV/EBITDA'}): ${sym}${formatNumber(minEv, company.currency)} ${unitShort} (Bear) to ${sym}${formatNumber(maxEv, company.currency)} ${unitShort} (Bull)`,
      `Identify the top 2 downside risks and what operational levers protect Enterprise Value.`,
    ].join('\n');
    onAskGemini(prompt);
  };

  return (
    <div className="obsidian-card rounded-xl bg-[#0B0B0D] border border-white/[0.08] overflow-hidden flex flex-col">
      <div className="px-3.5 py-2.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[12.5px] font-semibold text-[#F5F5F7]">
            2D DCF Sensitivity Heatmap
          </h3>
          <p className="text-[10.5px] text-[#71717A]">
            WACC vs {colMode === 'tg' ? 'Terminal Growth Rate (g)' : 'Exit EV/EBITDA Multiple'} · Implied EV ({sym} {unitShort})
          </p>
        </div>

        <div className="inline-flex items-center rounded-md border border-white/[0.08] bg-[#050506] p-0.5 text-[10.5px]">
          <button
            type="button"
            onClick={() => setColMode('tg')}
            className={`btn-tactile px-2 py-0.5 rounded font-medium cursor-pointer ${
              colMode === 'tg'
                ? 'bg-[#6366F1]/20 text-[#a5b4fc] border border-[#6366F1]/35'
                : 'text-[#A1A1AA] hover:text-[#F5F5F7]'
            }`}
          >
            Terminal g
          </button>
          <button
            type="button"
            onClick={() => setColMode('xm')}
            className={`btn-tactile px-2 py-0.5 rounded font-medium cursor-pointer ${
              colMode === 'xm'
                ? 'bg-[#6366F1]/20 text-[#a5b4fc] border border-[#6366F1]/35'
                : 'text-[#A1A1AA] hover:text-[#F5F5F7]'
            }`}
          >
            Exit EV/EBITDA
          </button>
        </div>
      </div>

      <div className="p-3 relative overflow-x-auto">
        {hoveredCell && (
          <div className="mb-2 px-2.5 py-1.5 rounded-md border border-[#6366F1]/40 bg-[#111114] font-mono tabular-nums text-[11px] flex flex-wrap items-center justify-between gap-2">
            <span className="text-[#A1A1AA]">
              WACC <strong className="text-[#F5F5F7]">{hoveredCell.rowVal.toFixed(1)}%</strong> ·{' '}
              {colMode === 'tg' ? 'g' : 'Exit'}{' '}
              <strong className="text-[#F5F5F7]">
                {hoveredCell.colVal.toFixed(1)}
                {colMode === 'tg' ? '%' : 'x'}
              </strong>
            </span>
            <span className="text-[#F5F5F7] font-semibold">
              Implied EV: {sym}
              {formatNumber(hoveredCell.ev, company.currency)} {unitShort} · Delta vs Base:{' '}
              <span className={hoveredCell.deltaVsBasePct >= 0 ? 'text-[#089981]' : 'text-[#F23645]'}>
                {hoveredCell.deltaVsBasePct >= 0 ? '+' : ''}
                {hoveredCell.deltaVsBasePct.toFixed(1)}%
              </span>
            </span>
          </div>
        )}

        <table className="w-full border-separate border-spacing-1 text-center font-mono tabular-nums text-[11px]">
          <thead>
            <tr>
              <th className="py-1.5 px-2 text-left text-[10px] text-[#71717A] font-medium">
                WACC \ {colMode === 'tg' ? 'g' : 'Mult'}
              </th>
              {colValues.map((cv, cIdx) => {
                const isActiveCol = hovered?.c === cIdx;
                const isBaseCol = cIdx === 2;
                return (
                  <th
                    key={cv}
                    className={`py-1.5 px-1.5 rounded text-[10.5px] font-semibold transition-colors ${
                      isActiveCol
                        ? 'bg-[#6366F1]/18 text-[#a5b4fc]'
                        : isBaseCol
                          ? 'text-[#6366F1]'
                          : 'text-[#A1A1AA]'
                    }`}
                  >
                    {cv.toFixed(1)}
                    {colMode === 'tg' ? '%' : 'x'}
                    {isBaseCol && (
                      <span className="block text-[8.5px] font-sans font-normal opacity-80">
                        Base
                      </span>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {matrix.map((row, rIdx) => {
              const isActiveRow = hovered?.r === rIdx;
              const isBaseRow = rIdx === 2;
              return (
                <tr key={waccValues[rIdx]}>
                  <td
                    className={`py-1.5 px-2 rounded text-left text-[10.5px] font-semibold whitespace-nowrap transition-colors ${
                      isActiveRow
                        ? 'bg-[#6366F1]/18 text-[#a5b4fc]'
                        : isBaseRow
                          ? 'text-[#6366F1]'
                          : 'text-[#A1A1AA]'
                    }`}
                  >
                    {waccValues[rIdx].toFixed(1)}%
                    {isBaseRow && (
                      <span className="ml-1 text-[8.5px] font-sans font-normal opacity-80">
                        Base
                      </span>
                    )}
                  </td>
                  {row.map((cell, cIdx) => {
                    const isCenter = rIdx === 2 && cIdx === 2;
                    return (
                      <td key={`${rIdx}-${cIdx}`} className="p-0">
                        <button
                          type="button"
                          onMouseEnter={() => setHovered({ r: rIdx, c: cIdx })}
                          onMouseLeave={() => setHovered(null)}
                          onFocus={() => setHovered({ r: rIdx, c: cIdx })}
                          onClick={() => onSelectCell?.(cell.rowVal, cell.colVal, colMode)}
                          title={`Implied EV: ${sym}${formatNumber(cell.ev, company.currency)} ${unitShort} · Delta vs Base: ${cell.deltaVsBasePct >= 0 ? '+' : ''}${cell.deltaVsBasePct.toFixed(1)}%`}
                          className={`btn-tactile w-full rounded-md border px-1.5 py-2 cursor-pointer transition-all hover:scale-[1.03] ${cellStyle(cell, isCenter)}`}
                        >
                          <div className="font-semibold text-[11px] leading-tight">
                            {formatNumber(cell.ev, company.currency)}
                          </div>
                          <div className="text-[9.5px] opacity-85 mt-0.5 leading-none">
                            {cell.deltaVsBasePct >= 0 ? '+' : ''}
                            {cell.deltaVsBasePct.toFixed(1)}%
                          </div>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="mt-3 pt-2.5 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
          <div className="flex items-center gap-3 text-[#71717A]">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#089981]/35 inline-block" /> Upside
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm border border-[#6366F1] bg-[#111114] inline-block" /> Base Case
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#F23645]/35 inline-block" /> Downside
            </span>
          </div>

          {onAskGemini && (
            <button
              type="button"
              onClick={handleStressTest}
              className="btn-tactile inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#6366F1]/40 bg-[#6366F1]/12 hover:bg-[#6366F1]/22 text-[#a5b4fc] font-medium cursor-pointer"
            >
              <Sparkles className="w-3 h-3" />
              Ask Gemini to Stress-Test →
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
