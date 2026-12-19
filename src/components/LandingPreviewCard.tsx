import { useMemo, useState } from 'react';
import { ArrowUpRight, FileText, Globe2, TrendingUp } from 'lucide-react';
import {
  CROSS_BORDER_PEERS,
  computePreviewDcf,
  formatConvertedRevenue,
  type PreviewSecurity,
  type PreviewTimeframe,
} from './landingPreviewMath.ts';

type PreviewTab = 'dcf' | 'statements' | 'fx';

interface LandingPreviewCardProps {
  security: PreviewSecurity;
  onOpenSecurityInTerminal: (ticker: string) => void;
}

const TIMEFRAMES: PreviewTimeframe[] = ['1D', '1M', '1Y', '5Y'];

export function LandingPreviewCard({
  security,
  onOpenSecurityInTerminal,
}: LandingPreviewCardProps) {
  const [activeTab, setActiveTab] = useState<PreviewTab>('dcf');
  const [timeframe, setTimeframe] = useState<PreviewTimeframe>('1Y');
  const [growthPct, setGrowthPct] = useState<number>(security.defaultGrowth);
  const [waccPct, setWaccPct] = useState<number>(security.defaultWacc);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [selectedCitationIdx, setSelectedCitationIdx] = useState<number>(0);
  const [fxCurrency, setFxCurrency] = useState<'INR' | 'USD'>(
    security.market === 'US' ? 'USD' : 'INR',
  );
  const [usdInrRate, setUsdInrRate] = useState<number>(86);
  const [syncedTicker, setSyncedTicker] = useState<string>(security.ticker);

  // Sync slider defaults whenever the user selects a different preview security
  if (syncedTicker !== security.ticker) {
    setSyncedTicker(security.ticker);
    setGrowthPct(security.defaultGrowth);
    setWaccPct(security.defaultWacc);
    setSelectedCitationIdx(0);
    setHoveredIdx(null);
    setFxCurrency(security.market === 'US' ? 'USD' : 'INR');
  }

  const dcf = useMemo(
    () => computePreviewDcf(security, growthPct, waccPct),
    [security, growthPct, waccPct],
  );

  const series = security.seriesByTimeframe[timeframe];
  const chartWidth = 460;
  const chartHeight = 148;
  const padX = 12;
  const padY = 18;
  const values = series.map((p) => p.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const valRange = Math.max(maxVal - minVal, 1);

  const points = series.map((p, idx) => {
    const x =
      padX + (series.length <= 1 ? 0 : (idx / (series.length - 1)) * (chartWidth - padX * 2));
    const y = padY + (1 - (p.value - minVal) / valRange) * (chartHeight - padY * 2);
    return { ...p, x, y };
  });

  const linePath = points
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(
    chartHeight - 6
  ).toFixed(1)} L ${points[0].x.toFixed(1)} ${(chartHeight - 6).toFixed(1)} Z`;

  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : points[points.length - 1];
  const periodChangePct =
    series.length > 1 && series[0].value > 0
      ? ((series[series.length - 1].value - series[0].value) / series[0].value) * 100
      : security.changePct;

  const isUpside = dcf.upsidePct >= 0;
  const fmtEv =
    security.currencyCode === 'INR'
      ? `₹${Math.round(dcf.enterpriseValue).toLocaleString('en-IN')} cr`
      : `$${(dcf.enterpriseValue / 1000).toFixed(1)}B`;
  const fmtEq =
    security.currencyCode === 'INR'
      ? `₹${Math.round(dcf.equityValue).toLocaleString('en-IN')} cr`
      : `$${(dcf.equityValue / 1000).toFixed(1)}B`;
  const fmtImpliedPx = `${security.currencySymbol}${dcf.impliedPrice.toLocaleString(
    security.currencyCode === 'INR' ? 'en-IN' : 'en-US',
    { minimumFractionDigits: 2, maximumFractionDigits: 2 },
  )}`;

  const selectedStatement = security.statements[selectedCitationIdx] ?? security.statements[0];

  return (
    <div className="h-full flex flex-col rounded-xl bg-[#0b0b0d]/95 border border-white/[0.1] backdrop-blur-sm overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.45)]">
      {/* Subtle Terminal Window Chrome */}
      <div className="px-4 py-2 border-b border-white/[0.05] bg-[#050506] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5" aria-hidden="true">
          <span className="w-2.5 h-2.5 rounded-full bg-white/[0.14]" />
          <span className="w-2.5 h-2.5 rounded-full bg-white/[0.14]" />
          <span className="w-2.5 h-2.5 rounded-full bg-white/[0.14]" />
        </div>
        <span className="text-[10px] font-mono text-[#64748B] tracking-wide truncate">
          finlytics.terminal / {security.ticker.toLowerCase()}
        </span>
        <span className="w-10" aria-hidden="true" />
      </div>

      {/* Preview Card Header */}
      <div className="px-5 pt-4 pb-3.5 border-b border-white/[0.06] flex items-start justify-between gap-4 bg-[#111114]/60">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <span className="num text-base font-semibold text-[#F4F5F7] tracking-tight">
              {security.ticker}
            </span>
            <span className="text-xs text-[#94A3B8] truncate">{security.name}</span>
          </div>
          <div className="text-[11px] text-[#7D8BA1] mt-0.5 flex items-center gap-1.5">
            <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-65" />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
            </span>
            <span>{security.exchange} · Delayed / Simulated Feed</span>
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="num text-base font-semibold text-[#F4F5F7]">
            {security.currencySymbol}
            {security.price.toLocaleString(security.currencyCode === 'INR' ? 'en-IN' : 'en-US', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </div>
          <div
            className={`num text-[11px] mt-0.5 ${
              security.changePct >= 0 ? 'text-[#5EA88A]' : 'text-[#D47A7A]'
            }`}
          >
            {security.changePct >= 0 ? '+' : ''}
            {security.changePct.toFixed(2)}% today
          </div>
        </div>
      </div>

      {/* Working Preview Tabs */}
      <div
        role="tablist"
        aria-label="Terminal preview modules"
        className="flex items-center gap-1 px-4 py-2 border-b border-white/[0.08] bg-[#0b0b0d] overflow-x-auto"
      >
        {[
          { id: 'dcf' as PreviewTab, label: 'Live DCF Model', icon: TrendingUp },
          { id: 'statements' as PreviewTab, label: 'Statement & Source', icon: FileText },
          { id: 'fx' as PreviewTab, label: 'Cross-Border FX', icon: Globe2 },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[5px] text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
                active
                  ? 'bg-[#18181c] text-[#F4F5F7] border border-white/[0.12]'
                  : 'bg-transparent text-[#94A3B8] border border-transparent hover:text-[#F4F5F7] hover:bg-white/[0.04]'
              }`}
            >
              <Icon size={13} aria-hidden="true" className={active ? 'text-[#7FA6C9]' : ''} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
        {activeTab === 'dcf' && (
          <>
            <div>
              {/* Chart header + Timeframe toggles */}
              <div className="flex items-center justify-between gap-3 mb-2">
                <div>
                  <span className="text-[11px] uppercase tracking-[0.06em] text-[#94A3B8]">
                    {timeframe} Price Trend
                  </span>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <span className="num text-sm font-medium text-[#F4F5F7]">
                      {activePoint.label}: {security.currencySymbol}
                      {activePoint.value.toFixed(2)}
                    </span>
                    <span
                      className={`num text-[11px] ${
                        periodChangePct >= 0 ? 'text-[#5EA88A]' : 'text-[#D47A7A]'
                      }`}
                    >
                      {periodChangePct >= 0 ? '+' : ''}
                      {periodChangePct.toFixed(1)}% ({timeframe})
                    </span>
                  </div>
                </div>
                <div
                  className="inline-flex rounded-[5px] border border-white/[0.08] bg-[#0b0b0d] p-0.5 shrink-0"
                  role="group"
                  aria-label="Preview chart timeframe"
                >
                  {TIMEFRAMES.map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => {
                        setTimeframe(tf);
                        setHoveredIdx(null);
                      }}
                      className={`px-2 py-1 text-[11px] font-medium rounded-[4px] cursor-pointer transition-colors duration-150 ${
                        timeframe === tf
                          ? 'bg-[#212A3A] text-[#F4F5F7]'
                          : 'text-[#8B99AE] hover:text-[#F4F5F7]'
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                </div>
              </div>

              {/* Interactive SVG Sparkline with Hover Tooltips */}
              <div className="relative rounded-md bg-[#050506] border border-white/[0.06] px-2 py-1.5">
                <svg
                  viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                  className="w-full h-[138px] block overflow-visible"
                  role="img"
                  aria-label={`${security.ticker} ${timeframe} price series`}
                  onMouseLeave={() => setHoveredIdx(null)}
                >
                  <defs>
                    <linearGradient id="fsPreviewArea" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor="#7FA6C9" stopOpacity="0.22" />
                      <stop offset="100%" stopColor="#7FA6C9" stopOpacity="0" />
                    </linearGradient>
                  </defs>

                  {[0.25, 0.5, 0.75].map((ratio) => {
                    const gy = padY + ratio * (chartHeight - padY * 2);
                    return (
                      <line
                        key={ratio}
                        x1={padX}
                        x2={chartWidth - padX}
                        y1={gy}
                        y2={gy}
                        stroke="rgba(255,255,255,0.06)"
                        strokeDasharray="2 4"
                      />
                    );
                  })}

                  <path d={areaPath} fill="url(#fsPreviewArea)" />
                  <path
                    d={linePath}
                    fill="none"
                    stroke="#7FA6C9"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />

                  {hoveredIdx !== null && (
                    <line
                      x1={activePoint.x}
                      x2={activePoint.x}
                      y1={padY - 4}
                      y2={chartHeight - 6}
                      stroke="rgba(255,255,255,0.18)"
                      strokeDasharray="2 3"
                    />
                  )}

                  <circle
                    cx={activePoint.x}
                    cy={activePoint.y}
                    r="4"
                    fill="#F4F5F7"
                    stroke="#050506"
                    strokeWidth="2"
                  />

                  {points.map((pt, idx) => {
                    const segW = chartWidth / points.length;
                    return (
                      <rect
                        key={pt.label}
                        x={Math.max(0, pt.x - segW / 2)}
                        y={0}
                        width={segW}
                        height={chartHeight}
                        fill="transparent"
                        className="cursor-crosshair"
                        onMouseEnter={() => setHoveredIdx(idx)}
                      />
                    );
                  })}
                </svg>

                {hoveredIdx !== null && (
                  <div
                    className="pointer-events-none absolute top-2 right-3 px-2.5 py-1 rounded bg-[#111114] border border-white/[0.14] text-[11px] text-[#F4F5F7] shadow-lg"
                  >
                    <span className="text-[#94A3B8] mr-1.5">{activePoint.label}</span>
                    <span className="num font-semibold">
                      {security.currencySymbol}
                      {activePoint.value.toFixed(2)}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between px-2 pt-0.5 text-[10px] num text-[#7A879C]">
                  <span>{series[0]?.label}</span>
                  <span>{series[Math.floor(series.length / 2)]?.label}</span>
                  <span>{series[series.length - 1]?.label}</span>
                </div>
              </div>
            </div>

            {/* Interactive Growth / WACC Sliders */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <label className="block">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-[#94A3B8]">5Y Revenue Growth</span>
                  <span className="num font-medium text-[#F4F5F7]">{growthPct.toFixed(1)}%</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={28}
                  step={0.5}
                  value={growthPct}
                  onChange={(e) => setGrowthPct(Number(e.target.value))}
                  aria-label="5Y revenue growth assumption"
                  className="w-full finlytics-slider"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-[#94A3B8]">WACC Discount Rate</span>
                  <span className="num font-medium text-[#F4F5F7]">{waccPct.toFixed(1)}%</span>
                </div>
                <input
                  type="range"
                  min={7}
                  max={16}
                  step={0.2}
                  value={waccPct}
                  onChange={(e) => setWaccPct(Number(e.target.value))}
                  aria-label="WACC discount rate assumption"
                  className="w-full finlytics-slider"
                />
              </label>
            </div>

            {/* Live Valuation Output Strip */}
            <div className="grid grid-cols-3 gap-3 pt-3 border-t border-white/[0.08]">
              <div>
                <div className="text-[11px] text-[#8B99AE]">Enterprise Value</div>
                <div className="num text-sm font-semibold text-[#F4F5F7] mt-0.5">{fmtEv}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#8B99AE]">Equity Value</div>
                <div className="num text-sm font-semibold text-[#F4F5F7] mt-0.5">{fmtEq}</div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-[#8B99AE]">Implied Price</div>
                <div className="num text-sm font-semibold text-[#F4F5F7] mt-0.5">
                  {fmtImpliedPx}
                </div>
                <div
                  className={`num text-[11px] ${
                    isUpside ? 'text-[#5EA88A]' : 'text-[#D47A7A]'
                  }`}
                >
                  {isUpside ? '+' : ''}
                  {dcf.upsidePct.toFixed(1)}% vs spot
                </div>
              </div>
            </div>
          </>
        )}

        {activeTab === 'statements' && (
          <>
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#94A3B8]">
                  Units: {security.currencyCode} {security.unitLabel} · Click any line item to view citation
                </span>
              </div>

              <div className="overflow-x-auto border border-white/[0.08] rounded-md bg-[#0C0F15]">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[#8B99AE]">
                      <th className="text-left font-medium py-2 px-3">Line Item</th>
                      <th className="text-right font-medium py-2 px-2.5 num">FY22</th>
                      <th className="text-right font-medium py-2 px-2.5 num">FY23</th>
                      <th className="text-right font-medium py-2 px-3 num">FY24</th>
                    </tr>
                  </thead>
                  <tbody>
                    {security.statements.map((row, idx) => {
                      const active = idx === selectedCitationIdx;
                      return (
                        <tr
                          key={row.label}
                          onClick={() => setSelectedCitationIdx(idx)}
                          className={`border-b border-white/[0.06] last:border-b-0 cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#18181c] text-[#F4F5F7]'
                              : 'text-[#CBD5E1] hover:bg-white/[0.03]'
                          }`}
                        >
                          <td className={`py-2 px-3 ${row.bold ? 'font-semibold text-[#F4F5F7]' : ''}`}>
                            {row.label}
                          </td>
                          <td className="py-2 px-2.5 text-right num">
                            {row.fy22.toLocaleString(security.currencyCode === 'INR' ? 'en-IN' : 'en-US')}
                          </td>
                          <td className="py-2 px-2.5 text-right num">
                            {row.fy23.toLocaleString(security.currencyCode === 'INR' ? 'en-IN' : 'en-US')}
                          </td>
                          <td className={`py-2 px-3 text-right num ${row.bold ? 'font-semibold text-[#F4F5F7]' : ''}`}>
                            {row.fy24.toLocaleString(security.currencyCode === 'INR' ? 'en-IN' : 'en-US')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="rounded-md bg-[#050506] border border-white/[0.08] px-3.5 py-2.5">
                <div className="text-[11px] uppercase tracking-[0.06em] text-[#7FA6C9] font-medium">
                  Source Audit Trail
                </div>
                <div className="text-xs text-[#F4F5F7] mt-1 font-medium">
                  {selectedStatement.label} — {selectedStatement.citation}
                </div>
                <div className="text-[11px] text-[#8B99AE] mt-0.5">{security.sourceDoc}</div>
              </div>
            </div>
          </>
        )}

        {activeTab === 'fx' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                className="inline-flex rounded-[5px] border border-white/[0.08] bg-[#0b0b0d] p-0.5"
                role="group"
                aria-label="Normalized display currency"
              >
                <button
                  type="button"
                  onClick={() => setFxCurrency('INR')}
                  className={`px-3 py-1 text-xs font-medium rounded-[4px] cursor-pointer transition-colors ${
                    fxCurrency === 'INR'
                      ? 'bg-[#212A3A] text-[#F4F5F7]'
                      : 'text-[#8B99AE] hover:text-[#F4F5F7]'
                  }`}
                >
                  INR (₹ cr)
                </button>
                <button
                  type="button"
                  onClick={() => setFxCurrency('USD')}
                  className={`px-3 py-1 text-xs font-medium rounded-[4px] cursor-pointer transition-colors ${
                    fxCurrency === 'USD'
                      ? 'bg-[#212A3A] text-[#F4F5F7]'
                      : 'text-[#8B99AE] hover:text-[#F4F5F7]'
                  }`}
                >
                  USD ($ B/M)
                </button>
              </div>
              <div className="text-xs text-[#94A3B8]">
                USD / INR:{' '}
                <span className="num font-semibold text-[#F4F5F7]">₹{usdInrRate.toFixed(1)}</span>
              </div>
            </div>

            <label className="block">
              <input
                type="range"
                min={78}
                max={96}
                step={0.5}
                value={usdInrRate}
                onChange={(e) => setUsdInrRate(Number(e.target.value))}
                aria-label="USD to INR exchange rate"
                className="w-full finlytics-slider"
              />
            </label>

            <div className="overflow-x-auto border border-white/[0.08] rounded-md bg-[#0C0F15]">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[#8B99AE]">
                    <th className="text-left font-medium py-2 px-3">Company</th>
                    <th className="text-right font-medium py-2 px-2.5">FY24 Rev</th>
                    <th className="text-right font-medium py-2 px-2.5 num">EV/EBITDA</th>
                    <th className="text-right font-medium py-2 px-2.5 num">P/E</th>
                    <th className="text-right font-medium py-2 px-3 num">ROE</th>
                  </tr>
                </thead>
                <tbody>
                  {CROSS_BORDER_PEERS.map((row) => (
                    <tr
                      key={row.ticker}
                      className="border-b border-white/[0.06] last:border-b-0 text-[#CBD5E1] hover:bg-white/[0.03]"
                    >
                      <td className="py-2.5 px-3">
                        <div className="num font-semibold text-[#F4F5F7]">{row.ticker}</div>
                        <div className="text-[11px] text-[#7D8BA1]">{row.market === 'IN' ? 'NSE' : 'NASDAQ'}</div>
                      </td>
                      <td className="py-2.5 px-2.5 text-right num text-[#F4F5F7]">
                        {formatConvertedRevenue(row.revenueInrCr, fxCurrency, usdInrRate)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right num">{row.evEbitda.toFixed(1)}x</td>
                      <td className="py-2.5 px-2.5 text-right num">{row.peRatio.toFixed(1)}x</td>
                      <td className="py-2.5 px-3 text-right num text-[#5EA88A]">
                        {row.roePct.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Footer Action */}
        <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between gap-3">
          <span className="text-[11px] text-[#7D8BA1]">
            Interactive preview · Full engine inside terminal
          </span>
          <button
            type="button"
            onClick={() => onOpenSecurityInTerminal(security.ticker)}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#7FA6C9] hover:text-[#F4F5F7] transition-colors cursor-pointer whitespace-nowrap shrink-0 bg-transparent border-0 p-0"
          >
            Model {security.ticker}
            <ArrowUpRight size={13} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
