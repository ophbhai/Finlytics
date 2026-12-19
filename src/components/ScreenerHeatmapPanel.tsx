import { useMemo, useState } from 'react';
import { LayoutGrid, Table2 } from 'lucide-react';
import {
  computeMarketMultiples,
  formatMultiple,
  formatNumber,
  getCurrencySymbol,
} from '../finance/engine.ts';
import type { CompanyProfile } from '../finance/types.ts';
import {
  buildSparklinePath,
  computeRsi,
  computeTechnicalGauge,
  formatCompactVolume,
  generateSimulatedOhlcv,
} from '../utils/chartTerminalMath.ts';

type ScreenerPreset =
  | 'all'
  | 'gainers'
  | 'oversold'
  | 'breakout'
  | 'india_large'
  | 'us_tech';

const PRESETS: Array<{ id: ScreenerPreset; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'gainers', label: 'Top Gainers' },
  { id: 'oversold', label: 'Oversold (RSI < 30)' },
  { id: 'breakout', label: 'High Volume Breakout' },
  { id: 'india_large', label: 'Large Cap India' },
  { id: 'us_tech', label: 'US Tech Leaders' },
];

interface ScreenerHeatmapPanelProps {
  companies: CompanyProfile[];
  activeCompanyId: string;
  onSelectCompany: (id: string) => void;
}

export function ScreenerHeatmapPanel({
  companies,
  activeCompanyId,
  onSelectCompany,
}: ScreenerHeatmapPanelProps) {
  const [preset, setPreset] = useState<ScreenerPreset>('all');
  const [viewMode, setViewMode] = useState<'table' | 'heatmap'>('table');

  const rows = useMemo(() => {
    return companies.map((c) => {
      const candles = generateSimulatedOhlcv(c.ticker, c.assumptions.px, '1D', 90);
      const closes = candles.map((x) => x.close);
      const last = candles[candles.length - 1];
      const prev = candles[candles.length - 2] ?? last;
      const chgPct = last && prev && prev.close > 0 ? ((last.close - prev.close) / prev.close) * 100 : 0;
      const avgVol = candles.slice(-20).reduce((s, x) => s + x.volume, 0) / 20;
      const rsiArr = computeRsi(closes, 14);
      const rsi = rsiArr[rsiArr.length - 1] ?? 50;
      const multiples = computeMarketMultiples(c.inputs, c.assumptions, Math.max(0, c.years.length - 1));
      const gauge = computeTechnicalGauge(candles);
      const sparkPath = buildSparklinePath(closes.slice(-18), 48, 18);
      const market = c.market ?? (c.currency.toUpperCase() === 'USD' ? 'US' : 'IN');
      return {
        company: c,
        market,
        price: last?.close ?? c.assumptions.px,
        chgPct,
        volume: last?.volume ?? 0,
        volRatio: avgVol > 0 ? (last?.volume ?? 0) / avgVol : 1,
        marketCap: Math.max(1, multiples.marketCap),
        pe: multiples.peRatio,
        rsi,
        rating: gauge.label,
        sparkPath,
      };
    });
  }, [companies]);

  const filtered = useMemo(() => {
    let out = [...rows];
    if (preset === 'gainers') out = out.sort((a, b) => b.chgPct - a.chgPct);
    else if (preset === 'oversold') out = out.filter((r) => r.rsi < 45).sort((a, b) => a.rsi - b.rsi);
    else if (preset === 'breakout') out = out.filter((r) => r.volRatio >= 0.9).sort((a, b) => b.volRatio - a.volRatio);
    else if (preset === 'india_large') out = out.filter((r) => r.market === 'IN').sort((a, b) => b.marketCap - a.marketCap);
    else if (preset === 'us_tech') out = out.filter((r) => r.market === 'US');
    return out;
  }, [rows, preset]);

  const maxCap = Math.max(1, ...filtered.map((r) => r.marketCap));

  return (
    <div className="flex flex-col h-full gap-2 text-xs">
      {/* Preset Filters + Table/Heatmap Toggle */}
      <div className="flex items-center justify-between gap-2 shrink-0 flex-wrap">
        <div className="flex items-center gap-1 overflow-x-auto">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPreset(p.id)}
              className={`px-2 py-0.5 rounded-full text-[10.5px] font-medium whitespace-nowrap border cursor-pointer btn-tactile ${
                preset === p.id
                  ? 'bg-[#18181C] border-[#10B981]/45 text-[#10B981]'
                  : 'bg-transparent border-white/10 text-[#A1A1AA] hover:text-[#F5F5F7]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-0.5 rounded border border-white/10 p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] border-0 cursor-pointer btn-tactile ${
              viewMode === 'table' ? 'bg-[#18181C] text-[#10B981]' : 'bg-transparent text-[#A1A1AA]'
            }`}
          >
            <Table2 className="w-3 h-3" /> Table
          </button>
          <button
            type="button"
            onClick={() => setViewMode('heatmap')}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] border-0 cursor-pointer btn-tactile ${
              viewMode === 'heatmap' ? 'bg-[#18181C] text-[#10B981]' : 'bg-transparent text-[#A1A1AA]'
            }`}
          >
            <LayoutGrid className="w-3 h-3" /> Heatmap
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-auto">
        {filtered.length === 0 ? (
          <div className="h-full min-h-[90px] flex items-center justify-center text-[#71717A] text-[11px]">
            No equities match this preset right now. Switch back to &ldquo;All&rdquo;.
          </div>
        ) : viewMode === 'table' ? (
          <table className="fs-table num text-[11px] font-mono tabular-nums">
            <thead>
              <tr>
                <th className="font-sans">Symbol</th>
                <th className="font-sans">Trend</th>
                <th>Price</th>
                <th>Chg %</th>
                <th>Volume</th>
                <th>P/E</th>
                <th>RSI (14)</th>
                <th className="font-sans">Technical Rating</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const up = r.chgPct >= 0;
                const active = r.company.id === activeCompanyId;
                const sym = getCurrencySymbol(r.company.currency);
                const rColor = r.rating.includes('Buy')
                  ? '#089981'
                  : r.rating.includes('Sell')
                    ? '#F23645'
                    : '#A1A1AA';
                return (
                  <tr
                    key={r.company.id}
                    onClick={() => onSelectCompany(r.company.id)}
                    className={`cursor-pointer ${active ? 'bg-[#18181C]/70' : ''}`}
                  >
                    <td>
                      <span className={`font-semibold ${active ? 'text-[#10B981]' : 'text-[#F5F5F7]'}`}>
                        {r.company.ticker}
                      </span>
                      <span className="font-sans text-[10px] text-[#71717A] ml-1.5 hidden md:inline">
                        {r.company.exchange ?? r.market}
                      </span>
                    </td>
                    <td>
                      <svg width="48" height="18" viewBox="0 0 48 18" className="inline-block align-middle">
                        <path d={r.sparkPath} fill="none" stroke={up ? '#089981' : '#F23645'} strokeWidth="1.4" />
                      </svg>
                    </td>
                    <td>{sym}{formatNumber(r.price, r.company.currency)}</td>
                    <td className={up ? 'text-[#089981] font-semibold' : 'text-[#F23645] font-semibold'}>
                      {up ? '+' : ''}{r.chgPct.toFixed(2)}%
                    </td>
                    <td className="text-[#A1A1AA]">{formatCompactVolume(r.volume)}</td>
                    <td>{formatMultiple(r.pe)}</td>
                    <td className={r.rsi < 30 ? 'text-[#089981] font-semibold' : r.rsi > 70 ? 'text-[#F23645] font-semibold' : 'text-[#F5F5F7]'}>
                      {r.rsi.toFixed(1)}
                    </td>
                    <td className="font-sans font-semibold" style={{ color: rColor }}>
                      {r.rating}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div className="flex flex-wrap gap-1.5 p-0.5">
            {filtered.map((r) => {
              const up = r.chgPct >= 0;
              const intensity = Math.min(0.75, Math.max(0.18, Math.abs(r.chgPct) / 4));
              const bg = up
                ? `rgba(8, 153, 129, ${intensity})`
                : `rgba(242, 54, 69, ${intensity})`;
              const flexBasis = Math.max(120, Math.round(120 + (r.marketCap / maxCap) * 140));
              return (
                <button
                  key={r.company.id}
                  type="button"
                  onClick={() => onSelectCompany(r.company.id)}
                  className="rounded-md border border-white/15 px-3 py-2.5 text-left cursor-pointer btn-tactile flex-grow flex flex-col justify-between min-h-[68px]"
                  style={{ backgroundColor: bg, flexBasis: `${flexBasis}px` }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[12px] font-bold text-white">{r.company.ticker}</span>
                    <span className="text-[9.5px] font-mono text-white/80">{r.company.exchange ?? r.market}</span>
                  </div>
                  <div className="font-mono tabular-nums mt-1">
                    <span className="text-[13px] font-bold text-white">
                      {up ? '+' : ''}{r.chgPct.toFixed(2)}%
                    </span>
                    <span className="text-[10px] text-white/85 ml-2">
                      {getCurrencySymbol(r.company.currency)}{formatNumber(r.price, r.company.currency)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
