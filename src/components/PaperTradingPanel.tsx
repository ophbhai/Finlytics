import { useState } from 'react';
import { RotateCcw, TrendingDown, TrendingUp, X } from 'lucide-react';
import { formatNumber } from '../finance/engine.ts';

export type OrderSide = 'buy' | 'sell';
export type OrderType = 'market' | 'limit';

export interface PaperPosition {
  id: string;
  ticker: string;
  side: OrderSide;
  qty: number;
  entryPrice: number;
  stopLoss?: number;
  takeProfit?: number;
  currency: 'INR' | 'USD';
  openedAt: string;
}

export interface PaperPendingOrder {
  id: string;
  ticker: string;
  side: OrderSide;
  qty: number;
  limitPrice: number;
  stopLoss?: number;
  takeProfit?: number;
  currency: 'INR' | 'USD';
  createdAt: string;
}

export interface PaperClosedTrade {
  id: string;
  ticker: string;
  side: OrderSide;
  qty: number;
  entryPrice: number;
  exitPrice: number;
  pnl: number;
  pnlPct: number;
  currency: 'INR' | 'USD';
  closedAt: string;
}

export interface PaperAccountState {
  cashInr: number;
  cashUsd: number;
  positions: PaperPosition[];
  pendingOrders: PaperPendingOrder[];
  history: PaperClosedTrade[];
}

export const INITIAL_PAPER_STATE: PaperAccountState = {
  cashInr: 1_000_000,
  cashUsd: 100_000,
  positions: [],
  pendingOrders: [],
  history: [],
};

interface PaperTradingPanelProps {
  ticker: string;
  currency: 'INR' | 'USD';
  currencySymbol: string;
  spotPrice: number;
  account: PaperAccountState;
  onPlaceOrder: (order: {
    side: OrderSide;
    type: OrderType;
    qty: number;
    limitPrice?: number;
    stopLoss?: number;
    takeProfit?: number;
  }) => void;
  onClosePosition: (id: string, exitPrice: number) => void;
  onCancelOrder: (id: string) => void;
  onResetAccount: () => void;
}

export function PaperTradingPanel({
  ticker,
  currency,
  currencySymbol,
  spotPrice,
  account,
  onPlaceOrder,
  onClosePosition,
  onCancelOrder,
  onResetAccount,
}: PaperTradingPanelProps) {
  const [subTab, setSubTab] = useState<'positions' | 'orders' | 'history'>('positions');
  const [side, setSide] = useState<OrderSide>('buy');
  const [orderType, setOrderType] = useState<OrderType>('market');
  const [qty, setQty] = useState<string>('10');
  const [limitPrice, setLimitPrice] = useState<string>(() => spotPrice.toFixed(2));
  const [slPrice, setSlPrice] = useState<string>('');
  const [tpPrice, setTpPrice] = useState<string>('');

  const cash = currency === 'USD' ? account.cashUsd : account.cashInr;
  const closedForCurr = account.history.filter((h) => h.currency === currency);
  const realizedPnl = closedForCurr.reduce((sum, h) => sum + h.pnl, 0);
  const wins = closedForCurr.filter((h) => h.pnl > 0).length;
  const winRate = closedForCurr.length > 0 ? (wins / closedForCurr.length) * 100 : 0;

  const submit = () => {
    const q = Math.max(1, Math.floor(Number(qty) || 0));
    const lim = orderType === 'limit' ? Number(limitPrice) || spotPrice : undefined;
    const sl = slPrice.trim() ? Number(slPrice) : undefined;
    const tp = tpPrice.trim() ? Number(tpPrice) : undefined;
    onPlaceOrder({
      side,
      type: orderType,
      qty: q,
      limitPrice: lim,
      stopLoss: sl && Number.isFinite(sl) && sl > 0 ? sl : undefined,
      takeProfit: tp && Number.isFinite(tp) && tp > 0 ? tp : undefined,
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 h-full text-xs">
      {/* Left: Order Ticket */}
      <div className="lg:col-span-4 rounded-lg border border-white/[0.08] bg-[#111114] p-2.5 space-y-2 obsidian-card">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className="font-mono font-bold text-[#F5F5F7]">{ticker}</span>
            <span className="font-mono tabular-nums text-[11px] text-[#A1A1AA]">
              {currencySymbol}{formatNumber(spotPrice, currency)}
            </span>
          </div>
          <button
            type="button"
            onClick={onResetAccount}
            className="inline-flex items-center gap-1 text-[10px] text-[#71717A] hover:text-[#F5F5F7] bg-transparent border-0 cursor-pointer btn-tactile"
            title="Reset virtual paper trading balance"
          >
            <RotateCcw className="w-3 h-3" /> Reset
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => setSide('buy')}
            className={`py-1 rounded text-[11px] font-semibold border cursor-pointer btn-tactile inline-flex items-center justify-center gap-1 ${
              side === 'buy'
                ? 'bg-[#089981]/20 border-[#089981] text-[#089981]'
                : 'bg-transparent border-white/10 text-[#A1A1AA]'
            }`}
          >
            <TrendingUp className="w-3 h-3" /> Buy
          </button>
          <button
            type="button"
            onClick={() => setSide('sell')}
            className={`py-1 rounded text-[11px] font-semibold border cursor-pointer btn-tactile inline-flex items-center justify-center gap-1 ${
              side === 'sell'
                ? 'bg-[#F23645]/20 border-[#F23645] text-[#F23645]'
                : 'bg-transparent border-white/10 text-[#A1A1AA]'
            }`}
          >
            <TrendingDown className="w-3 h-3" /> Sell
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5 font-mono tabular-nums">
          <div>
            <label className="block text-[9.5px] font-sans text-[#71717A] mb-0.5">Type</label>
            <select
              value={orderType}
              onChange={(e) => setOrderType(e.target.value as OrderType)}
              className="fs-input w-full text-[10.5px] py-0.5 px-1.5"
            >
              <option value="market">Market</option>
              <option value="limit">Limit</option>
            </select>
          </div>
          <div>
            <label className="block text-[9.5px] font-sans text-[#71717A] mb-0.5">Qty</label>
            <input
              type="number"
              min={1}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="fs-input w-full text-[10.5px] py-0.5 px-1.5"
            />
          </div>
          <div>
            <label className="block text-[9.5px] font-sans text-[#71717A] mb-0.5">
              {orderType === 'limit' ? 'Limit' : 'Est.'}
            </label>
            <input
              type="number"
              step="any"
              disabled={orderType === 'market'}
              value={orderType === 'limit' ? limitPrice : spotPrice.toFixed(2)}
              onChange={(e) => setLimitPrice(e.target.value)}
              className="fs-input w-full text-[10.5px] py-0.5 px-1.5 disabled:opacity-60"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 font-mono tabular-nums">
          <div>
            <label className="block text-[9.5px] font-sans text-[#71717A] mb-0.5">Stop-Loss</label>
            <input
              type="number"
              step="any"
              placeholder="Optional"
              value={slPrice}
              onChange={(e) => setSlPrice(e.target.value)}
              className="fs-input w-full text-[10.5px] py-0.5 px-1.5"
            />
          </div>
          <div>
            <label className="block text-[9.5px] font-sans text-[#71717A] mb-0.5">Take-Profit</label>
            <input
              type="number"
              step="any"
              placeholder="Optional"
              value={tpPrice}
              onChange={(e) => setTpPrice(e.target.value)}
              className="fs-input w-full text-[10.5px] py-0.5 px-1.5"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={submit}
          className="w-full py-1.5 rounded text-[11px] font-bold text-white border-0 cursor-pointer btn-tactile"
          style={{ background: side === 'buy' ? '#089981' : '#F23645' }}
        >
          {side === 'buy' ? 'Place Buy Order' : 'Place Sell Order'} · {qty || 1} {ticker}
        </button>
      </div>

      {/* Right: Account Strip + Positions / Orders / History */}
      <div className="lg:col-span-8 flex flex-col min-h-0 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-white/[0.08] bg-[#111114] font-mono tabular-nums text-[11px]">
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <span className="font-sans text-[#71717A] mr-1.5">Balance</span>
              <span className="font-semibold text-[#F5F5F7]">
                {currencySymbol}{formatNumber(cash, currency)}
              </span>
            </div>
            <div>
              <span className="font-sans text-[#71717A] mr-1.5">Realized P&amp;L</span>
              <span className={realizedPnl >= 0 ? 'text-[#089981] font-semibold' : 'text-[#F23645] font-semibold'}>
                {realizedPnl >= 0 ? '+' : ''}{currencySymbol}{formatNumber(realizedPnl, currency)}
              </span>
            </div>
            <div>
              <span className="font-sans text-[#71717A] mr-1.5">Win Rate</span>
              <span className="font-semibold text-[#F5F5F7]">{winRate.toFixed(0)}%</span>
            </div>
          </div>

          <div className="flex items-center gap-1 font-sans">
            {(
              [
                ['positions', `Positions (${account.positions.length})`],
                ['orders', `Orders (${account.pendingOrders.length})`],
                ['history', `History (${account.history.length})`],
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`px-2 py-0.5 rounded text-[10.5px] font-medium border-0 cursor-pointer btn-tactile ${
                  subTab === id ? 'bg-[#18181C] text-[#10B981]' : 'bg-transparent text-[#A1A1AA]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-auto rounded border border-white/[0.08] bg-[#0B0B0D]">
          {subTab === 'positions' &&
            (account.positions.length === 0 ? (
              <div className="h-full min-h-[84px] flex flex-col items-center justify-center text-[#71717A] text-[11px] gap-1">
                <span>No open paper positions yet.</span>
                <span className="text-[10px]">Use the Order Ticket or quick Buy/Sell buttons on the chart.</span>
              </div>
            ) : (
              <table className="fs-table num text-[11px] font-mono tabular-nums">
                <thead>
                  <tr>
                    <th className="font-sans">Symbol</th>
                    <th className="font-sans">Side</th>
                    <th>Qty</th>
                    <th>Entry</th>
                    <th>SL / TP</th>
                    <th>Unrealized P&amp;L</th>
                    <th className="font-sans">Close</th>
                  </tr>
                </thead>
                <tbody>
                  {account.positions.map((pos) => {
                    const mark = pos.ticker === ticker ? spotPrice : pos.entryPrice;
                    const diff = pos.side === 'buy' ? mark - pos.entryPrice : pos.entryPrice - mark;
                    const pnl = diff * pos.qty;
                    const pct = pos.entryPrice > 0 ? (diff / pos.entryPrice) * 100 : 0;
                    const s = pos.currency === 'USD' ? '$' : '₹';
                    return (
                      <tr key={pos.id}>
                        <td className="font-semibold text-[#F5F5F7]">{pos.ticker}</td>
                        <td className={`font-sans font-semibold uppercase ${pos.side === 'buy' ? 'text-[#089981]' : 'text-[#F23645]'}`}>{pos.side}</td>
                        <td>{pos.qty}</td>
                        <td>{s}{pos.entryPrice.toFixed(2)}</td>
                        <td className="text-[#71717A]">
                          {pos.stopLoss ? pos.stopLoss.toFixed(1) : '—'} / {pos.takeProfit ? pos.takeProfit.toFixed(1) : '—'}
                        </td>
                        <td className={pnl >= 0 ? 'text-[#089981] font-semibold' : 'text-[#F23645] font-semibold'}>
                          {pnl >= 0 ? '+' : ''}{s}{pnl.toFixed(0)} ({pct >= 0 ? '+' : ''}{pct.toFixed(2)}%)
                        </td>
                        <td>
                          <button
                            type="button"
                            onClick={() => onClosePosition(pos.id, mark)}
                            className="px-2 py-0.5 rounded bg-[#18181C] border border-white/10 text-[10px] font-sans text-[#F5F5F7] hover:border-[#F23645] hover:text-[#F23645] cursor-pointer btn-tactile"
                          >
                            Close
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ))}

          {subTab === 'orders' &&
            (account.pendingOrders.length === 0 ? (
              <div className="h-full min-h-[84px] flex items-center justify-center text-[#71717A] text-[11px]">
                No pending limit orders.
              </div>
            ) : (
              <table className="fs-table num text-[11px] font-mono tabular-nums">
                <thead>
                  <tr>
                    <th className="font-sans">Symbol</th>
                    <th className="font-sans">Side</th>
                    <th>Qty</th>
                    <th>Limit</th>
                    <th className="font-sans">Cancel</th>
                  </tr>
                </thead>
                <tbody>
                  {account.pendingOrders.map((ord) => (
                    <tr key={ord.id}>
                      <td className="font-semibold">{ord.ticker}</td>
                      <td className={`font-sans uppercase font-semibold ${ord.side === 'buy' ? 'text-[#089981]' : 'text-[#F23645]'}`}>{ord.side}</td>
                      <td>{ord.qty}</td>
                      <td>{ord.currency === 'USD' ? '$' : '₹'}{ord.limitPrice.toFixed(2)}</td>
                      <td>
                        <button
                          type="button"
                          onClick={() => onCancelOrder(ord.id)}
                          className="p-0.5 bg-transparent border-0 text-[#71717A] hover:text-[#F23645] cursor-pointer"
                          aria-label="Cancel order"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}

          {subTab === 'history' &&
            (account.history.length === 0 ? (
              <div className="h-full min-h-[84px] flex items-center justify-center text-[#71717A] text-[11px]">
                No closed trades yet.
              </div>
            ) : (
              <table className="fs-table num text-[11px] font-mono tabular-nums">
                <thead>
                  <tr>
                    <th className="font-sans">Symbol</th>
                    <th className="font-sans">Side</th>
                    <th>Qty</th>
                    <th>Entry → Exit</th>
                    <th>Realized P&amp;L</th>
                    <th className="font-sans">Closed</th>
                  </tr>
                </thead>
                <tbody>
                  {account.history.map((tr) => {
                    const s = tr.currency === 'USD' ? '$' : '₹';
                    return (
                      <tr key={tr.id}>
                        <td className="font-semibold">{tr.ticker}</td>
                        <td className={`font-sans uppercase font-semibold ${tr.side === 'buy' ? 'text-[#089981]' : 'text-[#F23645]'}`}>{tr.side}</td>
                        <td>{tr.qty}</td>
                        <td>{s}{tr.entryPrice.toFixed(1)} → {s}{tr.exitPrice.toFixed(1)}</td>
                        <td className={tr.pnl >= 0 ? 'text-[#089981] font-semibold' : 'text-[#F23645] font-semibold'}>
                          {tr.pnl >= 0 ? '+' : ''}{s}{tr.pnl.toFixed(0)} ({tr.pnlPct >= 0 ? '+' : ''}{tr.pnlPct.toFixed(2)}%)
                        </td>
                        <td className="font-sans text-[#71717A]">{tr.closedAt}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ))}
        </div>
      </div>
    </div>
  );
}
