import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { TechnicalGaugeReport, TechnicalIndicatorRow } from '../utils/chartTerminalMath.ts';

interface TechnicalsSpeedometerGaugeProps {
  report: TechnicalGaugeReport;
  compact?: boolean;
  defaultExpanded?: boolean;
}

function actionColor(action: TechnicalIndicatorRow['action']): string {
  if (action === 'Buy') return '#089981';
  if (action === 'Sell') return '#F23645';
  return '#A1A1AA';
}

function labelColor(label: TechnicalGaugeReport['label']): string {
  if (label === 'Strong Buy' || label === 'Buy') return '#089981';
  if (label === 'Strong Sell' || label === 'Sell') return '#F23645';
  return '#A1A1AA';
}

export function TechnicalsSpeedometerGauge({
  report,
  compact = false,
  defaultExpanded = false,
}: TechnicalsSpeedometerGaugeProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  // Map score [-1, +1] to needle angle [-78deg, +78deg]
  const clamped = Math.max(-1, Math.min(1, report.score));
  const angleDeg = clamped * 76;
  const cx = 100;
  const cy = 92;
  const r = 70;
  const color = labelColor(report.label);

  // Arc segment paths along top semicircle
  const polar = (degFromLeft: number, radius = r) => {
    const rad = ((180 - degFromLeft) * Math.PI) / 180;
    return {
      x: cx + radius * Math.cos(rad),
      y: cy - radius * Math.sin(rad),
    };
  };
  const seg = (startDeg: number, endDeg: number, stroke: string) => {
    const s = polar(startDeg);
    const e = polar(endDeg);
    return (
      <path
        key={`${startDeg}-${endDeg}`}
        d={`M ${s.x.toFixed(1)} ${s.y.toFixed(1)} A ${r} ${r} 0 0 1 ${e.x.toFixed(1)} ${e.y.toFixed(1)}`}
        fill="none"
        stroke={stroke}
        strokeWidth={compact ? 9 : 11}
        strokeLinecap="butt"
      />
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-col items-center">
        <svg
          viewBox="0 0 200 108"
          className={compact ? 'w-[172px] h-[90px]' : 'w-[220px] h-[116px]'}
          role="img"
          aria-label={`Technical rating: ${report.label}`}
        >
          {seg(0, 34, '#F23645')}
          {seg(36, 70, 'rgba(242,54,69,0.52)')}
          {seg(72, 108, 'rgba(161,161,170,0.42)')}
          {seg(110, 144, 'rgba(8,153,129,0.52)')}
          {seg(146, 180, '#089981')}

          {/* Labels */}
          <text x="16" y="102" fontSize="8" fill="#71717A" fontFamily="Inter, sans-serif">Strong Sell</text>
          <text x="100" y="13" textAnchor="middle" fontSize="8" fill="#71717A" fontFamily="Inter, sans-serif">Neutral</text>
          <text x="184" y="102" textAnchor="end" fontSize="8" fill="#71717A" fontFamily="Inter, sans-serif">Strong Buy</text>

          {/* Needle */}
          <g transform={`rotate(${angleDeg} ${cx} ${cy})`}>
            <line
              x1={cx}
              y1={cy}
              x2={cx}
              y2={cy - 54}
              stroke="#F5F5F7"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <circle cx={cx} cy={cy} r="5.5" fill="#F5F5F7" />
            <circle cx={cx} cy={cy} r="2.5" fill="#0B0B0D" />
          </g>
        </svg>

        <div className="text-center -mt-1">
          <div className="text-[13px] font-bold tracking-tight" style={{ color }}>
            {report.label}
          </div>
          <div className="font-mono tabular-nums text-[10px] text-[#A1A1AA] mt-0.5">
            <span className="text-[#089981]">Buy: {report.buyCount}</span>
            <span className="mx-1.5 text-white/20">|</span>
            <span>Neutral: {report.neutralCount}</span>
            <span className="mx-1.5 text-white/20">|</span>
            <span className="text-[#F23645]">Sell: {report.sellCount}</span>
          </div>
        </div>
      </div>

      {/* Expandable Breakdown Table */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between px-2 py-1 rounded bg-[#111114] border border-white/[0.08] text-[10px] font-medium text-[#A1A1AA] hover:text-[#F5F5F7] cursor-pointer btn-tactile"
      >
        <span>Indicator Breakdown ({report.oscillators.length + report.movingAverages.length})</span>
        {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
      </button>

      {expanded && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[10.5px] font-mono tabular-nums">
          <div className="rounded border border-white/[0.08] bg-[#111114] overflow-hidden">
            <div className="px-2 py-1 text-[9.5px] uppercase tracking-wider font-sans font-semibold text-[#71717A] border-b border-white/[0.06]">
              Oscillators
            </div>
            {report.oscillators.map((row) => (
              <div
                key={row.name}
                className="px-2 py-1 flex items-center justify-between border-b last:border-b-0 border-white/[0.04] hover:bg-white/[0.03]"
              >
                <span className="font-sans text-[#A1A1AA]">{row.name}</span>
                <div className="flex items-center gap-2">
                  <span className="text-[#F5F5F7]">{row.value}</span>
                  <span className="w-11 text-right font-semibold" style={{ color: actionColor(row.action) }}>
                    {row.action}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded border border-white/[0.08] bg-[#111114] overflow-hidden">
            <div className="px-2 py-1 text-[9.5px] uppercase tracking-wider font-sans font-semibold text-[#71717A] border-b border-white/[0.06]">
              Moving Averages
            </div>
            {report.movingAverages.map((row) => (
              <div
                key={row.name}
                className="px-2 py-1 flex items-center justify-between border-b last:border-b-0 border-white/[0.04] hover:bg-white/[0.03]"
              >
                <span className="font-sans text-[#A1A1AA]">{row.name}</span>
                <div className="flex items-center gap-2">
                  <span className="text-[#F5F5F7]">{row.value}</span>
                  <span className="w-11 text-right font-semibold" style={{ color: actionColor(row.action) }}>
                    {row.action}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
