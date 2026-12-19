import { memo, useState, type MouseEvent } from 'react';
import { formatNumber, getCurrencySymbol } from '../finance/engine.ts';

export const CHART_PALETTE = ['#6366f1', '#10b981', '#818cf8', '#34d399', '#f43f5e'] as const;

interface SeriesBar {
  name: string;
  color: string;
  values: number[];
}

interface SeriesLine {
  name: string;
  color: string;
  values: number[];
  dashed?: boolean;
}

interface TooltipState {
  text: string;
  x: number;
  y: number;
}

function Legend({ items }: { items: Array<{ name: string; color: string }> }) {
  return (
    <div className="flex flex-wrap gap-3 text-[11px] mb-2" style={{ color: 'var(--text-secondary)' }}>
      {items.map((item) => (
        <span key={item.name} className="inline-flex items-center gap-1.5">
          <span
            className="inline-block w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: item.color }}
          />
          {item.name}
        </span>
      ))}
    </div>
  );
}

function FloatingTip({ tip }: { tip: TooltipState | null }) {
  if (!tip) return null;
  const left = typeof window !== 'undefined' ? Math.min(tip.x + 14, window.innerWidth - 210) : tip.x + 14;
  return (
    <div
      className="fixed z-50 pointer-events-none backdrop-blur-md border rounded-[8px] px-3 py-2 text-[11px] leading-relaxed whitespace-pre num shadow-xl"
      style={{
        left,
        top: tip.y + 14,
        background: 'var(--bg-elevated)',
        borderColor: 'var(--border-strong)',
        color: 'var(--text-primary)',
      }}
    >
      {tip.text}
    </div>
  );
}

export const Sparkline = memo(function Sparkline({ values, color }: { values: number[]; color: string }) {
  const clean = values.map((v) => (Number.isFinite(v) ? v : 0));
  const lo = Math.min(...clean);
  const hi = Math.max(...clean);
  const span = hi - lo || 1;
  const step = clean.length > 1 ? 80 / (clean.length - 1) : 80;
  const points = clean.map((v, i) => `${i * step},${22 - ((v - lo) / span) * 20}`).join(' ');

  return (
    <svg viewBox="0 0 80 24" width={80} height={24} aria-hidden="true">
      <polyline fill="none" stroke={color} strokeWidth={1.6} points={points} />
    </svg>
  );
});

export const ComboChart = memo(function ComboChart({
  labels,
  bars,
  line,
  forecastStartIndex,
  currency = 'INR',
  ariaLabel,
}: {
  labels: string[];
  bars: SeriesBar[];
  line?: SeriesLine;
  forecastStartIndex?: number;
  currency?: string;
  ariaLabel: string;
}) {
  const [tip, setTip] = useState<TooltipState | null>(null);
  const maxVal = Math.max(1, ...bars.flatMap((q) => q.values.map((v) => (Number.isFinite(v) ? v : 0)))) * 1.1;
  const W = 640;
  const H = 228;
  const l = maxVal >= 100_000 ? 60 : maxVal >= 1000 ? 50 : 42;
  const r = line ? 42 : 12;
  const t = 12;
  const b = 22;
  const pw = W - l - r;
  const ph = H - t - b;
  const n = labels.length || 1;
  const gw = pw / n;
  const k = bars.length || 1;
  const bw = Math.min(24, (gw * 0.75) / k);

  const lineLo = line ? Math.min(...line.values) - 1 : 0;
  const lineHi = line ? Math.max(...line.values) + 1 : 1;
  const lineSpan = lineHi - lineLo || 1;
  const lineY = (v: number) => t + ph - ((v - lineLo) / lineSpan) * ph;

  const handleMove = (e: MouseEvent<SVGRectElement>, text: string) => {
    setTip({ text, x: e.clientX, y: e.clientY });
  };

  return (
    <div>
      <Legend items={[...bars, ...(line ? [line] : [])]} />
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img" aria-label={ariaLabel}>
        {[0, 1, 2, 3, 4].map((i) => {
          const y = t + ph * (1 - i / 4);
          return (
            <g key={i}>
              <line x1={l} x2={W - r} y1={y} y2={y} stroke="var(--chart-grid)" strokeDasharray="3 4" />
              <text x={l - 6} y={y + 3} className="ax num" textAnchor="end">
                {formatNumber((maxVal * i) / 4, currency)}
              </text>
            </g>
          );
        })}

        {forecastStartIndex != null && forecastStartIndex < n && (
          <rect
            x={l + gw * forecastStartIndex}
            y={t}
            width={gw * (n - forecastStartIndex)}
            height={ph}
            fill="var(--chart-forecast-shade)"
          />
        )}

        {labels.map((label, i) => (
          <g key={label}>
            {bars.map((bar, j) => {
              const raw = Number.isFinite(bar.values[i]) ? Math.max(0, bar.values[i]) : 0;
              const h = (raw / maxVal) * ph;
              const x = l + gw * i + (gw - bw * k) / 2 + bw * j;
              const isForecast = forecastStartIndex != null && i >= forecastStartIndex;
              return (
                <rect
                  key={bar.name}
                  x={x}
                  y={t + ph - h}
                  width={Math.max(2, bw - 2)}
                  height={h}
                  fill={bar.color}
                  rx={2}
                  opacity={isForecast ? 0.55 : 1}
                />
              );
            })}
            <text x={l + gw * i + gw / 2} y={H - 6} className="ax" textAnchor="middle">
              {label}
            </text>
          </g>
        ))}

        {line && (
          <g>
            <polyline
              fill="none"
              stroke={line.color}
              strokeWidth={2}
              points={line.values
                .map((v, i) => `${l + gw * i + gw / 2},${lineY(v)}`)
                .join(' ')}
            />
            {line.values.map((v, i) => (
              <circle
                key={i}
                cx={l + gw * i + gw / 2}
                cy={lineY(v)}
                r={3}
                fill={line.color}
              />
            ))}
            <text x={W - r + 5} y={t + 8} className="ax num">
              {Number.isFinite(lineHi) ? `${lineHi.toFixed(0)}%` : '—'}
            </text>
            <text x={W - r + 5} y={t + ph} className="ax num">
              {Number.isFinite(lineLo) ? `${lineLo.toFixed(0)}%` : '—'}
            </text>
          </g>
        )}

        {labels.map((label, i) => {
          const text = [
            label,
            ...bars.map((b) => `${b.name}: ${formatNumber(b.values[i], currency)}`),
            ...(line ? [`${line.name}: ${Number.isFinite(line.values[i]) ? `${line.values[i].toFixed(1)}%` : '—'}`] : []),
          ].join('\n');
          return (
            <rect
              key={`hit-${label}`}
              className="hit"
              x={l + gw * i}
              y={t}
              width={gw}
              height={ph}
              onMouseMove={(e) => handleMove(e, text)}
              onMouseLeave={() => setTip(null)}
            />
          );
        })}
      </svg>
      <FloatingTip tip={tip} />
    </div>
  );
});

export const MultiLineChart = memo(function MultiLineChart({
  labels,
  series,
  zeroBase = false,
  formatValue = formatNumber,
  ariaLabel,
}: {
  labels: string[];
  series: SeriesLine[];
  zeroBase?: boolean;
  formatValue?: (n: number) => string;
  ariaLabel: string;
}) {
  const [tip, setTip] = useState<TooltipState | null>(null);
  const W = 640;
  const H = 210;
  const l = 48;
  const r = 12;
  const t = 12;
  const b = 22;
  const pw = W - l - r;
  const ph = H - t - b;
  const n = labels.length || 1;
  const all = series.flatMap((s) => s.values.filter((v) => Number.isFinite(v)));
  const rawMn = zeroBase ? 0 : Math.min(...all, 0);
  const mn = rawMn < 0 ? rawMn * 1.08 : rawMn * 0.95;
  const mx = Math.max(...all, 1) * 1.05;
  const span = mx - mn || 1;
  const X = (i: number) => l + (pw * (i + 0.5)) / n;
  const Y = (v: number) => t + ph - ((v - mn) / span) * ph;

  return (
    <div>
      <Legend items={series} />
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img" aria-label={ariaLabel}>
        {[0, 1, 2, 3, 4].map((i) => {
          const y = t + ph * (1 - i / 4);
          return (
            <g key={i}>
              <line x1={l} x2={W - r} y1={y} y2={y} stroke="var(--chart-grid)" strokeDasharray="3 4" />
              <text x={l - 6} y={y + 3} className="ax num" textAnchor="end">
                {formatValue(mn + (span * i) / 4)}
              </text>
            </g>
          );
        })}

        {mn < 0 && mx > 0 && (
          <line x1={l} x2={W - r} y1={Y(0)} y2={Y(0)} stroke="var(--chart-zero)" strokeDasharray="3 3" />
        )}

        {labels.map((label, i) => (
          <text key={label} x={X(i)} y={H - 6} className="ax" textAnchor="middle">
            {label}
          </text>
        ))}

        {series.map((s) => {
          const pts = s.values
            .map((v, i) => (Number.isFinite(v) ? `${X(i)},${Y(v)}` : null))
            .filter((p): p is string => Boolean(p));
          return (
            <g key={s.name}>
              {pts.length > 0 && (
                <polyline
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2}
                  strokeDasharray={s.dashed ? '5 4' : undefined}
                  points={pts.join(' ')}
                />
              )}
              {s.values.map((v, i) =>
                Number.isFinite(v) ? (
                  <circle key={i} cx={X(i)} cy={Y(v)} r={2.6} fill={s.color} />
                ) : null,
              )}
            </g>
          );
        })}

        {labels.map((label, i) => {
          const text = [label, ...series.map((s) => `${s.name}: ${formatValue(s.values[i])}`)].join('\n');
          return (
            <rect
              key={`hit-${label}`}
              className="hit"
              x={l + (pw * i) / n}
              y={t}
              width={pw / n}
              height={ph}
              onMouseMove={(e) => setTip({ text, x: e.clientX, y: e.clientY })}
              onMouseLeave={() => setTip(null)}
            />
          );
        })}
      </svg>
      <FloatingTip tip={tip} />
    </div>
  );
});

export const SignedBarChart = memo(function SignedBarChart({
  bars,
  currency = 'INR',
  ariaLabel,
}: {
  bars: Array<{ label: string; value: number; color: string; subLabel?: string }>;
  currency?: string;
  ariaLabel: string;
}) {
  const [tip, setTip] = useState<TooltipState | null>(null);
  const W = 640;
  const H = 200;
  const l = 56;
  const r = 14;
  const t = 22;
  const b = 26;
  const pw = W - l - r;
  const ph = H - t - b;
  const finite = bars.map((item) => item.value).filter((v) => Number.isFinite(v));
  const rawMin = Math.min(0, ...finite);
  const rawMax = finite.length ? Math.max(0, ...finite) : 1;
  const mn = rawMin < 0 ? rawMin * 1.15 : 0;
  const mx = rawMax > 0 ? rawMax * 1.15 : rawMin === 0 ? 1 : 0;
  const span = mx - mn || 1;
  const Y = (v: number) => t + ph - ((v - mn) / span) * ph;
  const zeroY = Y(0);
  const n = bars.length || 1;
  const gw = pw / n;
  const bw = Math.min(64, gw * 0.52);

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img" aria-label={ariaLabel}>
        {[0, 1, 2, 3, 4].map((i) => {
          const val = mn + (span * i) / 4;
          const y = t + ph * (1 - i / 4);
          return (
            <g key={i}>
              <line x1={l} x2={W - r} y1={y} y2={y} stroke="var(--chart-grid)" strokeDasharray="3 4" />
              <text x={l - 6} y={y + 3} className="ax num" textAnchor="end">
                {formatNumber(val, currency)}
              </text>
            </g>
          );
        })}

        <line x1={l} x2={W - r} y1={zeroY} y2={zeroY} stroke="var(--chart-zero)" />

        {bars.map((bar, i) => {
          const valid = Number.isFinite(bar.value);
          const v = valid ? bar.value : 0;
          const yVal = Y(v);
          const barTop = Math.min(zeroY, yVal);
          const barH = valid ? Math.max(2, Math.abs(zeroY - yVal)) : 0;
          const x = l + gw * i + (gw - bw) / 2;
          const cx = l + gw * i + gw / 2;
          const valText = valid ? formatNumber(v, currency) : 'N/A';

          return (
            <g key={bar.label}>
              {valid && (
                <rect
                  x={x}
                  y={barTop}
                  width={bw}
                  height={barH}
                  rx={3}
                  fill={bar.color}
                  opacity={v < 0 ? 0.65 : 0.9}
                />
              )}
              <text
                x={cx}
                y={v >= 0 ? Math.max(12, barTop - 5) : Math.min(H - b - 4, barTop + barH + 11)}
                className="ax num"
                textAnchor="middle"
                fill="var(--tx-strong)"
              >
                {valText}
              </text>
              <text x={cx} y={H - 8} className="ax" textAnchor="middle">
                {bar.label}
              </text>
              <rect
                className="hit"
                x={l + gw * i}
                y={t - 10}
                width={gw}
                height={ph + 14}
                onMouseMove={(e) =>
                  setTip({
                    text: `${bar.label}: ${valText}${bar.subLabel ? `\n${bar.subLabel}` : ''}`,
                    x: e.clientX,
                    y: e.clientY,
                  })
                }
                onMouseLeave={() => setTip(null)}
              />
            </g>
          );
        })}
      </svg>
      <FloatingTip tip={tip} />
    </div>
  );
});

export const StackedPercentChart = memo(function StackedPercentChart({
  labels,
  series,
  ariaLabel,
}: {
  labels: string[];
  series: SeriesBar[];
  ariaLabel: string;
}) {
  const [tip, setTip] = useState<TooltipState | null>(null);
  const W = 640;
  const H = 210;
  const l = 48;
  const r = 12;
  const t = 12;
  const b = 22;
  const pw = W - l - r;
  const ph = H - t - b;
  const gw = pw / (labels.length || 1);
  const bw = Math.min(40, gw * 0.6);

  return (
    <div>
      <Legend items={series} />
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img" aria-label={ariaLabel}>
        {[0, 1, 2, 3, 4].map((i) => {
          const y = t + ph * (1 - i / 4);
          return (
            <g key={i}>
              <line x1={l} x2={W - r} y1={y} y2={y} stroke="var(--chart-grid)" strokeDasharray="3 4" />
              <text x={l - 6} y={y + 3} className="ax num" textAnchor="end">
                {(i * 25).toFixed(0)}%
              </text>
            </g>
          );
        })}

        {labels.map((label, i) => {
          let runningY = t + ph;
          return (
            <g key={label}>
              {series.map((s) => {
                const pct = Math.max(0, s.values[i] ?? 0);
                const h = (pct / 100) * ph;
                runningY -= h;
                return (
                  <rect
                    key={s.name}
                    x={l + gw * i + (gw - bw) / 2}
                    y={runningY}
                    width={bw}
                    height={h}
                    fill={s.color}
                  />
                );
              })}
              <text x={l + gw * i + gw / 2} y={H - 6} className="ax" textAnchor="middle">
                {label}
              </text>
            </g>
          );
        })}

        {labels.map((label, i) => {
          const text = [
            `${label} (% of revenue)`,
            ...series.map((s) => `${s.name}: ${Number.isFinite(s.values[i]) ? `${s.values[i].toFixed(1)}%` : '—'}`),
          ].join('\n');
          return (
            <rect
              key={`hit-${label}`}
              className="hit"
              x={l + gw * i}
              y={t}
              width={gw}
              height={ph}
              onMouseMove={(e) => setTip({ text, x: e.clientX, y: e.clientY })}
              onMouseLeave={() => setTip(null)}
            />
          );
        })}
      </svg>
      <FloatingTip tip={tip} />
    </div>
  );
});

export const FootballFieldChart = memo(function FootballFieldChart({
  ranges,
  currentPrice,
  currency = 'INR',
}: {
  ranges: Array<{ label: string; values: [number, number, number]; color: string }>;
  currentPrice: number;
  currency?: string;
}) {
  const [tip, setTip] = useState<TooltipState | null>(null);
  const sym = getCurrencySymbol(currency);
  const all = ranges.flatMap((r) => r.values).concat(currentPrice).filter((v) => Number.isFinite(v));
  const lo = Math.min(...all, 0) * 0.85;
  const hi = Math.max(...all, 10) * 1.1;
  const span = hi - lo || 1;
  const leftGutter = 176;
  const rightPad = 24;
  const plotW = 640 - leftGutter - rightPad;
  const X = (v: number) => leftGutter + ((v - lo) / span) * plotW;
  const rowStep = 46;
  const topOffset = 26;
  const bottomY = topOffset + ranges.length * rowStep + 6;
  const totalH = bottomY + 24;
  const spotX = X(currentPrice);

  return (
    <div>
      <svg
        viewBox={`0 0 640 ${totalH}`}
        className="w-full h-auto block"
        role="img"
        aria-label="Valuation football field chart"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const gx = leftGutter + t * plotW;
          return (
            <line
              key={t}
              x1={gx}
              x2={gx}
              y1={topOffset - 8}
              y2={bottomY}
              stroke="var(--chart-grid)"
              strokeDasharray="2 4"
            />
          );
        })}
        <line
          x1={spotX}
          x2={spotX}
          y1={topOffset - 10}
          y2={bottomY}
          stroke="var(--tx-strong)"
          strokeDasharray="4 3"
          strokeWidth={1.3}
          opacity={0.85}
        />
        <text
          x={spotX}
          y={12}
          className="ax num"
          textAnchor="middle"
          fill="var(--tx-strong)"
          style={{ fontSize: 10, fontWeight: 600 }}
        >
          Spot {sym}
          {formatNumber(currentPrice, currency)}
        </text>
        <text x={spotX} y={bottomY + 14} className="ax num" textAnchor="middle" fill="var(--tx-strong)">
          {sym}
          {formatNumber(currentPrice, currency)}
        </text>
        {ranges.map((row, idx) => {
          const y = topOffset + idx * rowStep;
          const [low, mid, high] = row.values;
          const valid = Number.isFinite(low) && Number.isFinite(mid) && Number.isFinite(high);
          if (!valid) return null;
          const xLow = X(Math.min(low, high));
          const xHigh = X(Math.max(low, high));
          return (
            <g key={row.label}>
              <text x={0} y={y + 14} className="ax" style={{ fontSize: 11, fill: 'var(--text-secondary)' }}>
                {row.label}
              </text>
              <rect
                x={xLow}
                y={y}
                width={Math.max(3, xHigh - xLow)}
                height={20}
                rx={3}
                fill={row.color}
                opacity={0.82}
              />
              <line x1={X(mid)} x2={X(mid)} y1={y - 3} y2={y + 23} stroke="var(--tx-strong)" strokeWidth={2} />
              <text x={Math.max(leftGutter, xLow)} y={y + 34} className="ax num">
                {sym}
                {formatNumber(low, currency)}
              </text>
              <text x={Math.min(640 - 2, xHigh)} y={y + 34} className="ax num" textAnchor="end">
                {sym}
                {formatNumber(high, currency)}
              </text>
              <rect
                className="hit"
                x={0}
                y={y - 5}
                width={640}
                height={42}
                onMouseMove={(e) =>
                  setTip({
                    text: `${row.label}\nLow ${sym}${formatNumber(low, currency)} · Mid ${sym}${formatNumber(mid, currency)} · High ${sym}${formatNumber(high, currency)}`,
                    x: e.clientX,
                    y: e.clientY,
                  })
                }
                onMouseLeave={() => setTip(null)}
              />
            </g>
          );
        })}
      </svg>
      <FloatingTip tip={tip} />
    </div>
  );
});
