import { useMemo, useState } from 'react';
import { Award, Scale, Sparkles } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  computeMarketMultiples,
  convertReportedAmount,
  formatMultiple,
  formatNumber,
  formatPercent,
  getCurrencySymbol,
  getShortUnitLabel,
  getValue,
} from '../finance/engine.ts';
import { HISTORICAL_YEARS, type CompanyProfile } from '../finance/types.ts';

interface BattleCompareSectionProps {
  defaultLeft: CompanyProfile;
  companies: CompanyProfile[];
  usdInrRate: number;
  onAskCopilot?: (prompt: string) => void;
}

function clampScore(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(8, Math.min(100, Math.round(v)));
}

function safeCagrPct(values: number[]): number {
  if (values.length < 2) return NaN;
  const start = values[0];
  const end = values[values.length - 1];
  if (!Number.isFinite(start) || !Number.isFinite(end) || start <= 0 || end <= 0) return NaN;
  return (Math.pow(end / start, 1 / (values.length - 1)) - 1) * 100;
}

function computeBattleSnapshot(c: CompanyProfile, targetCurrency: 'USD' | 'INR', usdInrRate: number) {
  const years = c.years.length ? c.years : [...HISTORICAL_YEARS];
  const n = Math.max(0, years.length - 1);
  const mult = computeMarketMultiples(c.inputs, c.assumptions, n);
  const revSeries = years.map((_, i) => getValue(c.inputs, 'rev', i));
  const revLatest = revSeries[n] ?? NaN;
  const fcfLatest = getValue(c.inputs, 'fcf', n);
  const ebitdaMargin = getValue(c.inputs, 'ebitdam', n) * 100;
  const roe = getValue(c.inputs, 'roe', n) * 100;
  const de = getValue(c.inputs, 'de', n);
  const cagr = safeCagrPct(revSeries);
  const fcfYield =
    Number.isFinite(mult.marketCap) && mult.marketCap > 0 && Number.isFinite(fcfLatest)
      ? (fcfLatest / mult.marketCap) * 100
      : NaN;

  const convertedMcap = convertReportedAmount(
    mult.marketCap,
    c.currency,
    targetCurrency,
    usdInrRate,
  );
  const convertedRev = convertReportedAmount(
    revLatest,
    c.currency,
    targetCurrency,
    usdInrRate,
  );
  const normalizedUnit = targetCurrency === 'INR' ? 'crore' : 'million';

  // Normalized 0–100 institutional scores for radar visualization
  const growthScore = clampScore(((Number.isFinite(cagr) ? cagr : 0) + 5) * 3.1);
  const marginScore = clampScore(ebitdaMargin * 2.2);
  const roeScore = clampScore(roe * 3.0);
  const balanceScore = clampScore(100 - (Number.isFinite(de) ? Math.max(0, de) : 0.8) * 36);
  const valScore =
    Number.isFinite(mult.evToEbitda) && mult.evToEbitda > 0
      ? clampScore(115 - mult.evToEbitda * 3.1)
      : 40;

  return {
    company: c,
    years,
    revSeries,
    revLatestConverted: convertedRev,
    mcapConverted: convertedMcap,
    unitLabel: normalizedUnit,
    pe: mult.peRatio,
    evEbitda: mult.evToEbitda,
    pb: mult.pbRatio,
    fcfYield,
    roe,
    ebitdaMargin,
    cagr,
    de,
    scores: {
      growth: growthScore,
      margin: marginScore,
      roe: roeScore,
      balance: balanceScore,
      valuation: valScore,
    },
  };
}

export function BattleCompareSection({
  defaultLeft,
  companies,
  usdInrRate,
  onAskCopilot,
}: BattleCompareSectionProps) {
  const [leftId, setLeftId] = useState(defaultLeft.id);
  const [rightId, setRightId] = useState(() => {
    const other = companies.find((c) => c.id !== defaultLeft.id);
    return other?.id ?? defaultLeft.id;
  });
  const [fxCurrency, setFxCurrency] = useState<'USD' | 'INR'>(() =>
    defaultLeft.currency === 'INR' ? 'INR' : 'USD',
  );

  const leftCompany = companies.find((c) => c.id === leftId) ?? defaultLeft;
  const rightCompany =
    companies.find((c) => c.id === rightId) ??
    companies.find((c) => c.id !== leftCompany.id) ??
    leftCompany;

  const left = useMemo(
    () => computeBattleSnapshot(leftCompany, fxCurrency, usdInrRate),
    [leftCompany, fxCurrency, usdInrRate],
  );
  const right = useMemo(
    () => computeBattleSnapshot(rightCompany, fxCurrency, usdInrRate),
    [rightCompany, fxCurrency, usdInrRate],
  );

  const sym = getCurrencySymbol(fxCurrency);
  const unitShort = getShortUnitLabel(left.unitLabel);

  const metrics = [
    {
      label: 'P/E Ratio',
      a: left.pe,
      b: right.pe,
      fmt: formatMultiple,
      lowerWins: true,
    },
    {
      label: 'EV / EBITDA',
      a: left.evEbitda,
      b: right.evEbitda,
      fmt: formatMultiple,
      lowerWins: true,
    },
    {
      label: 'P/B Ratio',
      a: left.pb,
      b: right.pb,
      fmt: formatMultiple,
      lowerWins: true,
    },
    {
      label: 'FCF Yield',
      a: left.fcfYield,
      b: right.fcfYield,
      fmt: formatPercent,
      lowerWins: false,
    },
    {
      label: 'EBITDA Margin',
      a: left.ebitdaMargin,
      b: right.ebitdaMargin,
      fmt: formatPercent,
      lowerWins: false,
    },
    {
      label: 'ROE',
      a: left.roe,
      b: right.roe,
      fmt: formatPercent,
      lowerWins: false,
    },
  ];

  const radarData = [
    { axis: 'Growth', A: left.scores.growth, B: right.scores.growth },
    { axis: 'EBITDA Margin', A: left.scores.margin, B: right.scores.margin },
    { axis: 'ROE', A: left.scores.roe, B: right.scores.roe },
    { axis: 'Balance Sheet', A: left.scores.balance, B: right.scores.balance },
    { axis: 'Valuation', A: left.scores.valuation, B: right.scores.valuation },
  ];

  const indexedSeries = useMemo(() => {
    const len = Math.max(left.revSeries.length, right.revSeries.length);
    const maxCols = Math.min(5, len);
    const lSlice = left.revSeries.slice(-maxCols);
    const rSlice = right.revSeries.slice(-maxCols);
    const lYears = left.years.slice(-maxCols);
    const lBase = lSlice[0] && lSlice[0] > 0 ? lSlice[0] : 1;
    const rBase = rSlice[0] && rSlice[0] > 0 ? rSlice[0] : 1;
    return Array.from({ length: maxCols }, (_, i) => ({
      year: lYears[i] ?? `Y${i + 1}`,
      left: Number.isFinite(lSlice[i]) ? Number(((lSlice[i] / lBase) * 100).toFixed(1)) : null,
      right: Number.isFinite(rSlice[i]) ? Number(((rSlice[i] / rBase) * 100).toFixed(1)) : null,
    }));
  }, [left.revSeries, right.revSeries, left.years]);

  let leftWins = 0;
  let rightWins = 0;
  metrics.forEach((m) => {
    if (!Number.isFinite(m.a) || !Number.isFinite(m.b) || Math.abs(m.a - m.b) < 1e-4) return;
    if (m.lowerWins) {
      if (m.a > 0 && (m.b <= 0 || m.a < m.b)) leftWins += 1;
      else if (m.b > 0) rightWins += 1;
    } else if (m.a > m.b) leftWins += 1;
    else rightWins += 1;
  });

  const handleAskWinner = () => {
    if (!onAskCopilot) return;
    const prompt = `Head-to-head equity research battle: Compare ${leftCompany.name} (${leftCompany.ticker}) vs ${rightCompany.name} (${rightCompany.ticker}) on normalized ${fxCurrency} basis. Key stats: ${leftCompany.ticker} trades at P/E ${formatMultiple(left.pe)}, EV/EBITDA ${formatMultiple(left.evEbitda)}, FCF Yield ${formatPercent(left.fcfYield)}, EBITDA Margin ${formatPercent(left.ebitdaMargin)}, ROE ${formatPercent(left.roe)}, Rev CAGR ${formatPercent(left.cagr)}. ${rightCompany.ticker} trades at P/E ${formatMultiple(right.pe)}, EV/EBITDA ${formatMultiple(right.evEbitda)}, FCF Yield ${formatPercent(right.fcfYield)}, EBITDA Margin ${formatPercent(right.ebitdaMargin)}, ROE ${formatPercent(right.roe)}, Rev CAGR ${formatPercent(right.cagr)}. Which is the better buy for a 3-year institutional horizon and why?`;
    onAskCopilot(prompt);
  };

  return (
    <div className="space-y-4">
      {/* Selector Header */}
      <div className="panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <Scale className="w-4 h-4 text-[var(--mode-accent)] shrink-0" />
          <select
            aria-label="Select Company A"
            value={leftCompany.id}
            onChange={(e) => setLeftId(e.target.value)}
            className="fs-input text-xs font-medium min-w-[180px]"
          >
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.ticker} — {c.name} ({c.currency})
              </option>
            ))}
          </select>
          <span className="text-[11px] font-semibold uppercase tracking-widest text-[var(--text-muted)]">
            vs
          </span>
          <select
            aria-label="Select Company B"
            value={rightCompany.id}
            onChange={(e) => setRightId(e.target.value)}
            className="fs-input text-xs font-medium min-w-[180px]"
          >
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.ticker} — {c.name} ({c.currency})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="seg" role="group" aria-label="Battle FX normalization">
            {(['USD', 'INR'] as const).map((cur) => (
              <button
                key={cur}
                type="button"
                className={`btn text-[11px] py-1 px-2.5 ${fxCurrency === cur ? 'act' : ''}`}
                onClick={() => setFxCurrency(cur)}
              >
                {cur}
              </button>
            ))}
          </div>
          {onAskCopilot && (
            <button
              type="button"
              onClick={handleAskWinner}
              className="btn pri btn-shimmer btn-gemini-pulse text-xs py-1.5 px-3 inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Ask Gemini: Which is the better buy?
            </button>
          )}
        </div>
      </div>

      {/* Normalized Scale Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {[
          { side: left, accent: '#10B981', wins: leftWins },
          { side: right, accent: '#6366F1', wins: rightWins },
        ].map(({ side, accent, wins }, idx) => (
          <div
            key={`${side.company.id}-${idx}`}
            className="panel p-4 flex items-center justify-between gap-3"
            style={{ borderTop: `2px solid ${accent}` }}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[14px] font-semibold truncate text-[var(--text-primary)]">
                  {side.company.ticker}
                </span>
                <span className="text-[11px] text-[var(--text-muted)] truncate">
                  {side.company.name}
                </span>
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-1 font-num">
                Mkt Cap: {sym}
                {formatNumber(side.mcapConverted, fxCurrency)} {unitShort} · Rev: {sym}
                {formatNumber(side.revLatestConverted, fxCurrency)} {unitShort}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Metrics Won
              </div>
              <div
                className="text-[20px] font-semibold font-num leading-tight inline-flex items-center gap-1"
                style={{ color: accent }}
              >
                <Award className="w-4 h-4" />
                {wins}/{metrics.length}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Valuation & Profitability Multiples Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-3">
        {metrics.map((m) => {
          const valid = Number.isFinite(m.a) && Number.isFinite(m.b) && Math.abs(m.a - m.b) > 1e-4;
          const aWins =
            valid && (m.lowerWins ? m.a > 0 && (m.b <= 0 || m.a < m.b) : m.a > m.b);
          const bWins =
            valid && (m.lowerWins ? m.b > 0 && (m.a <= 0 || m.b < m.a) : m.b > m.a);
          return (
            <div key={m.label} className="panel p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10.5px] uppercase tracking-[0.06em] font-semibold text-[var(--text-muted)]">
                  {m.label}
                </span>
                <span className="text-[9.5px] text-[var(--text-muted)]">
                  {m.lowerWins ? 'lower' : 'higher'}
                </span>
              </div>
              <div className="space-y-1.5 font-num text-[12px]">
                <div
                  className={`flex items-center justify-between rounded-[4px] px-2 py-1 ${
                    aWins ? 'bg-emerald-500/12 border border-emerald-500/30 font-semibold' : ''
                  }`}
                >
                  <span className="text-[var(--text-secondary)] truncate mr-1">{leftCompany.ticker}</span>
                  <span className={aWins ? 'text-emerald-400' : 'text-[var(--text-primary)]'}>
                    {m.fmt(m.a)}
                    {aWins ? ' ★' : ''}
                  </span>
                </div>
                <div
                  className={`flex items-center justify-between rounded-[4px] px-2 py-1 ${
                    bWins ? 'bg-indigo-500/12 border border-indigo-500/30 font-semibold' : ''
                  }`}
                >
                  <span className="text-[var(--text-secondary)] truncate mr-1">{rightCompany.ticker}</span>
                  <span className={bWins ? 'text-indigo-400' : 'text-[var(--text-primary)]'}>
                    {m.fmt(m.b)}
                    {bWins ? ' ★' : ''}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Radar + Indexed Performance Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="panel lg:col-span-6">
          <div className="ph">
            Fundamental Profile Radar
            <span>0–100 normalized score</span>
          </div>
          <div className="p-3 h-[290px]">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData} outerRadius="72%">
                <PolarGrid stroke="var(--border-strong)" />
                <PolarAngleAxis
                  dataKey="axis"
                  tick={{ fontSize: 11, fill: 'var(--text-secondary)' }}
                />
                <PolarRadiusAxis
                  angle={90}
                  domain={[0, 100]}
                  tick={{ fontSize: 9, fill: 'var(--text-muted)' }}
                />
                <Radar
                  name={leftCompany.ticker}
                  dataKey="A"
                  stroke="#10B981"
                  fill="#10B981"
                  fillOpacity={0.24}
                  strokeWidth={2}
                />
                <Radar
                  name={rightCompany.ticker}
                  dataKey="B"
                  stroke="#6366F1"
                  fill="#6366F1"
                  fillOpacity={0.2}
                  strokeWidth={2}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Tooltip
                  contentStyle={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: '6px',
                    fontSize: '11px',
                  }}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel lg:col-span-6">
          <div className="ph">
            Indexed 5Y Revenue Trajectory
            <span>Base = 100 at Year 1 · normalized FX-neutral growth</span>
          </div>
          <div className="p-3 h-[290px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={indexedSeries} margin={{ top: 14, right: 20, left: 4, bottom: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                <XAxis
                  dataKey="year"
                  tick={{ fontSize: 11, fill: 'var(--chart-axis)' }}
                  stroke="var(--border-subtle)"
                />
                <YAxis
                  tick={{ fontSize: 11, fill: 'var(--chart-axis)' }}
                  stroke="var(--border-subtle)"
                  domain={['auto', 'auto']}
                />
                <Tooltip
                  formatter={(value: unknown) => (typeof value === 'number' ? value.toFixed(1) : '—')}
                  contentStyle={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: '6px',
                    fontSize: '11px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line
                  type="monotone"
                  dataKey="left"
                  name={leftCompany.ticker}
                  stroke="#10B981"
                  strokeWidth={2.5}
                  dot={{ r: 3.5 }}
                />
                <Line
                  type="monotone"
                  dataKey="right"
                  name={rightCompany.ticker}
                  stroke="#6366F1"
                  strokeWidth={2.5}
                  dot={{ r: 3.5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
