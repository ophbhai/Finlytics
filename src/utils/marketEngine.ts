import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FLAGSHIP_INSTRUMENTS, type FlagshipInstrumentMeta } from '../data/flagshipMarkets.ts';

export interface LiveQuote {
  id: string;
  ticker: string;
  price: number;
  prevClose: number;
  change: number;
  changePct: number;
  dayHigh: number;
  dayLow: number;
  direction: 'up' | 'down' | 'flat';
  sparkline: number[];
  tickSeq: number;
}

export type QuoteMap = Record<string, LiveQuote>;

function seededRand(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function buildInitialQuotes(instruments: FlagshipInstrumentMeta[] = FLAGSHIP_INSTRUMENTS): QuoteMap {
  const out: QuoteMap = {};
  for (const item of instruments) {
    const prevClose = Number((item.basePrice / (1 + item.baseChangePct / 100)).toFixed(2));
    const change = Number((item.basePrice - prevClose).toFixed(2));
    const dayLow = Number((prevClose * (1 + item.dayLowPct / 100)).toFixed(2));
    const dayHigh = Number((prevClose * (1 + item.dayHighPct / 100)).toFixed(2));
    const rand = seededRand(hashString(item.ticker) ^ 0x9e3779b9);

    const sparkline: number[] = [];
    let cursor = prevClose;
    const steps = 20;
    for (let i = 0; i < steps - 1; i++) {
      const drift = (item.basePrice - prevClose) / steps;
      const noise = (rand() - 0.5) * prevClose * 0.006;
      cursor = Math.max(prevClose * 0.94, Math.min(prevClose * 1.06, cursor + drift + noise));
      sparkline.push(Number(cursor.toFixed(2)));
    }
    sparkline.push(item.basePrice);

    out[item.id] = {
      id: item.id,
      ticker: item.ticker,
      price: item.basePrice,
      prevClose,
      change,
      changePct: Number(item.baseChangePct.toFixed(2)),
      dayHigh: Math.max(dayHigh, item.basePrice),
      dayLow: Math.min(dayLow, item.basePrice),
      direction: item.baseChangePct > 0 ? 'up' : item.baseChangePct < 0 ? 'down' : 'flat',
      sparkline,
      tickSeq: 0,
    };
  }
  return out;
}

/**
 * Pure micro-tick function (+/- 0.05% to 0.35% per tick) keeping drift bounded around prevClose.
 * Pass a custom rng in unit tests for deterministic assertions.
 */
export function tickQuotes(prev: QuoteMap, rng: () => number = Math.random, subsetRatio = 0.55): QuoteMap {
  const next: QuoteMap = { ...prev };
  const keys = Object.keys(prev);

  for (const id of keys) {
    // Tick roughly subsetRatio of assets each cycle so flashes feel natural and alive
    if (rng() > subsetRatio) continue;
    const q = prev[id];
    const mag = 0.0005 + rng() * 0.003; // 0.05% to 0.35%
    // Soft mean-reversion toward base prevClose ± 3%
    const deviation = (q.price - q.prevClose) / Math.max(1e-6, q.prevClose);
    const revertBias = Math.max(-0.22, Math.min(0.22, -deviation * 2.5));
    const dirSign = rng() < 0.5 + revertBias ? 1 : -1;

    const rawNext = q.price * (1 + dirSign * mag);
    const minBound = q.prevClose * 0.94;
    const maxBound = q.prevClose * 1.07;
    const price = Number(Math.max(minBound, Math.min(maxBound, rawNext)).toFixed(2));
    const change = Number((price - q.prevClose).toFixed(2));
    const changePct = Number(((change / Math.max(1e-6, q.prevClose)) * 100).toFixed(2));
    const direction: 'up' | 'down' | 'flat' =
      price > q.price ? 'up' : price < q.price ? 'down' : 'flat';

    const nextSpark = [...q.sparkline.slice(1), price];
    next[id] = {
      ...q,
      price,
      change,
      changePct,
      dayHigh: Math.max(q.dayHigh, price),
      dayLow: Math.min(q.dayLow, price),
      direction,
      sparkline: nextSpark,
      tickSeq: q.tickSeq + 1,
    };
  }
  return next;
}

export function formatIstClock(now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(now);
  } catch {
    return now.toTimeString().slice(0, 8);
  }
}

export function getMarketStatus(now: Date = new Date()): {
  nseLabel: 'NSE LIVE' | 'NSE CLOSED';
  nseLive: boolean;
  usLabel: 'US LIVE' | 'US PRE-MKT' | 'US CLOSED';
  usLive: boolean;
  primaryBadge: string;
  primaryTone: 'emerald' | 'amber';
} {
  // Compute IST hour/minute from UTC offset +5:30
  const utcMin = now.getUTCHours() * 60 + now.getUTCMinutes();
  const istTotal = (utcMin + 330) % 1440;
  const dayIst = new Date(now.getTime() + 330 * 60 * 1000).getUTCDay();
  const isWeekday = dayIst >= 1 && dayIst <= 5;
  const nseLive = isWeekday && istTotal >= 9 * 60 + 15 && istTotal <= 15 * 60 + 30;

  // US regular session: approx 20:00 IST to 02:30 IST (simplified EST window)
  const usLive = isWeekday && (istTotal >= 20 * 60 || istTotal <= 2 * 60 + 30);
  const usPre = isWeekday && istTotal >= 14 * 60 + 30 && istTotal < 20 * 60;

  const nseLabel: 'NSE LIVE' | 'NSE CLOSED' = nseLive ? 'NSE LIVE' : 'NSE CLOSED';
  const usLabel: 'US LIVE' | 'US PRE-MKT' | 'US CLOSED' = usLive
    ? 'US LIVE'
    : usPre
      ? 'US PRE-MKT'
      : 'US CLOSED';

  if (nseLive) {
    return { nseLabel, nseLive, usLabel, usLive, primaryBadge: 'NSE LIVE', primaryTone: 'emerald' };
  }
  if (usLive) {
    return { nseLabel, nseLive, usLabel, usLive, primaryBadge: 'US LIVE', primaryTone: 'emerald' };
  }
  return {
    nseLabel,
    nseLive,
    usLabel,
    usLive,
    primaryBadge: usPre ? 'US PRE-MKT' : 'SIM LIVE',
    primaryTone: 'amber',
  };
}

export function buildOverviewSeries(
  quote: LiveQuote,
  timeframe: '1D' | '1W' | '1M' | '6M' | '1Y' | 'ALL',
): Array<{ label: string; price: number }> {
  const counts: Record<typeof timeframe, number> = {
    '1D': 48,
    '1W': 42,
    '1M': 30,
    '6M': 36,
    '1Y': 52,
    ALL: 60,
  };
  const spreads: Record<typeof timeframe, number> = {
    '1D': 0.012,
    '1W': 0.032,
    '1M': 0.068,
    '6M': 0.16,
    '1Y': 0.24,
    ALL: 0.42,
  };
  const n = counts[timeframe];
  const spread = spreads[timeframe];
  const rand = seededRand(hashString(`${quote.ticker}:${timeframe}`));
  const startPrice =
    timeframe === '1D'
      ? quote.prevClose
      : Number((quote.price / (1 + (quote.changePct >= 0 ? 1 : -1) * spread * 0.55)).toFixed(2));

  const points: Array<{ label: string; price: number }> = [];
  let cursor = startPrice;
  for (let i = 0; i < n; i++) {
    const progress = i / (n - 1);
    const target = startPrice + (quote.price - startPrice) * progress;
    const wave = (rand() - 0.48) * quote.price * (spread * 0.14);
    cursor = i === n - 1 ? quote.price : cursor * 0.4 + target * 0.6 + wave;

    let label = '';
    if (timeframe === '1D') {
      const mins = 9 * 60 + 15 + Math.round(progress * 375);
      label = `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
    } else if (timeframe === '1W') {
      const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
      label = `${days[Math.min(4, Math.floor(progress * 5))]} ${String(9 + Math.floor((i % 8) * 1)).padStart(2, '0')}:00`;
    } else if (timeframe === '1M') {
      label = `Day ${i + 1}`;
    } else if (timeframe === '6M') {
      label = `W${i + 1}`;
    } else if (timeframe === '1Y') {
      label = `Wk ${i + 1}`;
    } else {
      const yr = 2021 + Math.floor(progress * 5);
      const q = (Math.floor(progress * 20) % 4) + 1;
      label = `${yr} Q${q}`;
    }
    points.push({ label, price: Number(Math.max(1, cursor).toFixed(2)) });
  }
  return points;
}

export function useMarketEngine(active: boolean, intervalMs = 2000) {
  const [quotes, setQuotes] = useState<QuoteMap>(() => buildInitialQuotes(FLAGSHIP_INSTRUMENTS));
  const [paused, setPaused] = useState(false);
  const [clock, setClock] = useState<string>(() => formatIstClock());
  const lastSeqRef = useRef<Record<string, number>>({});

  useEffect(() => {
    if (!active) return;
    const clockTimer = window.setInterval(() => setClock(formatIstClock()), 1000);
    return () => window.clearInterval(clockTimer);
  }, [active]);

  useEffect(() => {
    if (!active || paused) return;
    const timer = window.setInterval(() => {
      setQuotes((prev) => tickQuotes(prev));
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [active, paused, intervalMs]);

  const togglePaused = useCallback(() => setPaused((p) => !p), []);
  const marketStatus = useMemo(() => getMarketStatus(), [clock]);

  // Track which IDs changed since last render for flash animation keys
  const flashIds = useMemo(() => {
    const changed: Record<string, 'up' | 'down' | null> = {};
    for (const [id, q] of Object.entries(quotes)) {
      const prevSeq = lastSeqRef.current[id] ?? 0;
      if (q.tickSeq > prevSeq && q.direction !== 'flat') {
        changed[id] = q.direction;
        lastSeqRef.current[id] = q.tickSeq;
      } else {
        changed[id] = null;
      }
    }
    return changed;
  }, [quotes]);

  return {
    quotes,
    paused,
    togglePaused,
    clock,
    marketStatus,
    flashIds,
  };
}
