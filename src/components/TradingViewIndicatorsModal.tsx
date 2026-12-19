import { useMemo, useState } from 'react';
import { Activity, Search, X } from 'lucide-react';
import type { IndicatorToggles } from './TradingViewChartCanvas.tsx';

type IndicatorCategory = 'all' | 'trend' | 'oscillators' | 'volatility' | 'volume';

interface IndicatorDef {
  key: keyof IndicatorToggles;
  name: string;
  shortName: string;
  category: Exclude<IndicatorCategory, 'all'>;
  color: string;
  description: string;
  pane: 'Overlay' | 'Sub-Pane';
}

export const INDICATOR_CATALOG: IndicatorDef[] = [
  {
    key: 'sma20',
    name: 'Simple Moving Average (20)',
    shortName: 'SMA 20',
    category: 'trend',
    color: '#f59e0b',
    description: '20-period arithmetic mean price trend baseline.',
    pane: 'Overlay',
  },
  {
    key: 'ema20',
    name: 'Exponential Moving Average (20)',
    shortName: 'EMA 20',
    category: 'trend',
    color: '#10b981',
    description: 'Fast exponential trend weighting recent closes.',
    pane: 'Overlay',
  },
  {
    key: 'ema50',
    name: 'Exponential Moving Average (50)',
    shortName: 'EMA 50',
    category: 'trend',
    color: '#38bdf8',
    description: 'Intermediate exponential moving average support/resistance.',
    pane: 'Overlay',
  },
  {
    key: 'vwap',
    name: 'Volume Weighted Average Price',
    shortName: 'VWAP',
    category: 'trend',
    color: '#ec4899',
    description: 'Institutional cumulative volume-weighted fair execution level.',
    pane: 'Overlay',
  },
  {
    key: 'rsi14',
    name: 'Relative Strength Index (14)',
    shortName: 'RSI (14)',
    category: 'oscillators',
    color: '#a78bfa',
    description: 'Momentum oscillator highlighting 70/30 overbought/oversold zones.',
    pane: 'Sub-Pane',
  },
  {
    key: 'macd',
    name: 'MACD (12, 26, 9)',
    shortName: 'MACD',
    category: 'oscillators',
    color: '#38bdf8',
    description: 'Trend-following momentum convergence/divergence & histogram.',
    pane: 'Sub-Pane',
  },
  {
    key: 'stoch',
    name: 'Stochastic Oscillator (14, 3)',
    shortName: 'Stoch 14,3',
    category: 'oscillators',
    color: '#fb923c',
    description: 'Compares closing price to its high-low range over 14 bars.',
    pane: 'Sub-Pane',
  },
  {
    key: 'bb',
    name: 'Bollinger Bands (20, 2)',
    shortName: 'BB (20,2)',
    category: 'volatility',
    color: '#94a3b8',
    description: '2-standard-deviation volatility envelope around SMA 20.',
    pane: 'Overlay',
  },
  {
    key: 'atr14',
    name: 'Average True Range (14)',
    shortName: 'ATR (14)',
    category: 'volatility',
    color: '#eab308',
    description: 'Measures average candle volatility for stop-loss sizing.',
    pane: 'Sub-Pane',
  },
  {
    key: 'volume',
    name: 'Volume Histogram',
    shortName: 'Volume',
    category: 'volume',
    color: '#089981',
    description: 'Per-bar trading volume colored by bullish/bearish close.',
    pane: 'Overlay',
  },
];

interface TradingViewIndicatorsModalProps {
  open: boolean;
  onClose: () => void;
  indicators: IndicatorToggles;
  onToggleIndicator: (key: keyof IndicatorToggles) => void;
}

const CAT_LABELS: Array<{ id: IndicatorCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'trend', label: 'Trend' },
  { id: 'oscillators', label: 'Oscillators' },
  { id: 'volatility', label: 'Volatility' },
  { id: 'volume', label: 'Volume' },
];

export function TradingViewIndicatorsModal({
  open,
  onClose,
  indicators,
  onToggleIndicator,
}: TradingViewIndicatorsModalProps) {
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<IndicatorCategory>('all');

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return INDICATOR_CATALOG.filter((item) => {
      if (cat !== 'all' && item.category !== cat) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.shortName.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [query, cat]);

  if (!open) return null;

  const activeCount = Object.values(indicators).filter(Boolean).length;

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Technical Indicators"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-xl border border-white/15 bg-[#0B0B0D] text-[#F5F5F7] shadow-2xl overflow-hidden flex flex-col max-h-[75vh]"
      >
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#10B981]" />
            <h2 className="text-sm font-semibold">Indicators &amp; Technicals</h2>
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#10B981]/15 text-[#10B981]">
              {activeCount} active
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-md flex items-center justify-center bg-transparent border-0 text-[#A1A1AA] hover:text-[#F5F5F7] hover:bg-[#18181C] cursor-pointer"
            aria-label="Close indicators modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-2.5 border-b border-white/10 space-y-2.5 bg-[#050506]/60">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-white/10 bg-[#111114]">
            <Search className="w-3.5 h-3.5 text-[#71717A]" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search indicators (EMA, RSI, MACD, VWAP, ATR)..."
              className="flex-1 bg-transparent border-0 outline-none text-xs text-[#F5F5F7] placeholder:text-[#71717A]"
            />
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {CAT_LABELS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCat(c.id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer border whitespace-nowrap transition-colors ${
                  cat === c.id
                    ? 'bg-[#18181C] text-[#10B981] border-[#10B981]/40'
                    : 'bg-transparent text-[#A1A1AA] border-white/10 hover:text-[#F5F5F7]'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">
          {items.map((item) => {
            const on = indicators[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onToggleIndicator(item.key)}
                className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left bg-transparent border-0 hover:bg-[#111114] cursor-pointer transition-colors"
              >
                <div className="min-w-0 flex items-center gap-3">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ background: item.color }}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[12.5px] font-medium text-[#F5F5F7]">
                        {item.name}
                      </span>
                      <span className="text-[9.5px] font-mono px-1.5 py-0.2 rounded border border-white/10 text-[#71717A]">
                        {item.pane}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#71717A] truncate mt-0.5">
                      {item.description}
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 px-2.5 py-1 rounded text-[10.5px] font-medium border transition-colors ${
                    on
                      ? 'bg-[#10B981]/15 border-[#10B981]/45 text-[#10B981]'
                      : 'bg-[#111114] border-white/10 text-[#A1A1AA]'
                  }`}
                >
                  {on ? 'Active' : 'Add'}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
