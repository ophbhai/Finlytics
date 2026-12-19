import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  RefreshCw,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  BRIEF_DISCLAIMER,
  getStanceTone,
  type InvestmentBrief,
} from './investmentBriefHelpers.ts';

interface GeminiInvestmentBriefCardProps {
  companyName: string;
  ticker: string;
  brief: InvestmentBrief | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onDismiss?: () => void;
  onContinueAnalysis?: (brief: InvestmentBrief) => void;
}

export function GeminiInvestmentBriefCard({
  companyName,
  ticker,
  brief,
  loading,
  error,
  onRefresh,
  onDismiss,
  onContinueAnalysis,
}: GeminiInvestmentBriefCardProps) {
  const tone = brief ? getStanceTone(brief.stance) : null;
  const [isMinimizing, setIsMinimizing] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setIsMinimizing(false);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [ticker]);

  const handleContinueClick = (activeBrief: InvestmentBrief) => {
    if (isMinimizing) return;
    // Immediately open/pulse/scroll the right-side Gemini chat panel
    onContinueAnalysis?.(activeBrief);
    // Glide & scale the verdict card smoothly into the chatbox
    setIsMinimizing(true);
    timerRef.current = window.setTimeout(() => {
      onDismiss?.();
      setIsMinimizing(false);
    }, 350);
  };

  return (
    <section
      aria-label="Gemini AI Investment Verdict and Future Outlook"
      className={`panel my-4 overflow-hidden verdict-card-shell ${
        isMinimizing ? 'verdict-card-minimizing' : ''
      }`}
      style={{
        borderColor: tone ? tone.border : 'var(--mode-accent-border)',
        background: 'var(--panel)',
      }}
    >
      {/* Compact Header */}
      <div
        className="px-5 py-3 border-b flex flex-wrap items-center justify-between gap-2"
        style={{ borderColor: 'var(--line)', background: 'var(--surface)' }}
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--mode-accent-text)' }} />
          <span className="text-[12.5px] font-semibold tracking-tight" style={{ color: 'var(--tx-strong)' }}>
            Gemini Investment Verdict
          </span>
          <span
            className="text-[10.5px] font-medium px-2 py-0.5 rounded-[5px] border num"
            style={{
              borderColor: 'var(--line)',
              background: 'var(--panel)',
              color: 'var(--mut)',
            }}
          >
            {ticker} · Flash
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className="btn text-[11px] py-1 px-2.5"
            disabled={loading || isMinimizing}
            onClick={onRefresh}
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Analysing…' : brief ? 'Refresh Brief' : 'Generate Brief'}
          </button>

          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              disabled={isMinimizing}
              aria-label="Dismiss verdict card"
              title="Close verdict card"
              className="btn h-[28px] w-[28px]"
              style={{ padding: 0 }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Concise, Scannable Body */}
      <div className="p-5 space-y-3.5">
        {loading && !brief && (
          <div className="space-y-2.5" aria-live="polite">
            <div className="text-xs" style={{ color: 'var(--mut)' }}>
              Synthesising {companyName} ({ticker}) fundamentals and 3–5Y outlook…
            </div>
            <div className="skeleton-line w-44" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div className="skeleton-line w-full" />
              <div className="skeleton-line w-11/12" />
            </div>
          </div>
        )}

        {error && !brief && !loading && (
          <div
            className="rounded-[6px] border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
            style={{ borderColor: 'rgba(248,113,113,0.35)', background: 'rgba(248,113,113,0.08)' }}
          >
            <div className="flex items-center gap-2 text-[#f87171]">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Gemini brief unavailable: {error}</span>
            </div>
            <button type="button" className="btn text-[11px] py-0.5 px-2" onClick={onRefresh}>
              Retry
            </button>
          </div>
        )}

        {brief && tone && (
          <>
            {/* Stance + 1-line thesis */}
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className="inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1 text-[11.5px] font-semibold tracking-tight whitespace-nowrap shrink-0"
                style={{
                  background: tone.bg,
                  borderColor: tone.border,
                  color: tone.text,
                }}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ background: tone.dot }}
                  aria-hidden="true"
                />
                {brief.stance}
              </span>
              <span className="text-[12.5px] leading-snug line-clamp-1" style={{ color: 'var(--tx-strong)' }}>
                {brief.stanceReason}
              </span>
            </div>

            {/* Max 2 Bull / 2 Bear bullets */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1 border-t" style={{ borderColor: 'var(--line)' }}>
              <div className="space-y-1.5 pt-2.5">
                <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[#10b981]">
                  <TrendingUp className="w-3.5 h-3.5" />
                  Bull Case
                </div>
                <ul className="space-y-1 m-0 p-0 list-none">
                  {brief.bullCase.slice(0, 2).map((pt, idx) => (
                    <li
                      key={`bull-${idx}`}
                      className="flex items-start gap-2 text-xs leading-relaxed"
                      style={{ color: 'var(--tx)' }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#10b981] shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-1.5 pt-2.5">
                <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[#f87171]">
                  <TrendingDown className="w-3.5 h-3.5" />
                  Bear Case
                </div>
                <ul className="space-y-1 m-0 p-0 list-none">
                  {brief.bearCase.slice(0, 2).map((pt, idx) => (
                    <li
                      key={`bear-${idx}`}
                      className="flex items-start gap-2 text-xs leading-relaxed"
                      style={{ color: 'var(--tx)' }}
                    >
                      <AlertTriangle className="w-3.5 h-3.5 text-[#f87171] shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* 2-line Future Outlook */}
            <div className="pt-2.5 border-t" style={{ borderColor: 'var(--line)' }}>
              <div
                className="text-[10.5px] font-semibold uppercase tracking-[0.07em] mb-1"
                style={{ color: 'var(--mode-accent-text)' }}
              >
                3–5Y Outlook
              </div>
              <p className="text-xs leading-relaxed m-0 line-clamp-2" style={{ color: 'var(--tx)' }}>
                {brief.futureOutlook}
              </p>
            </div>

            {/* Footer Action Bar */}
            <div
              className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t"
              style={{ borderColor: 'var(--line)' }}
            >
              <span className="text-[10.5px]" style={{ color: 'var(--mut)' }}>
                {brief.disclaimer || BRIEF_DISCLAIMER}
              </span>

              {onContinueAnalysis && (
                <button
                  type="button"
                  onClick={() => handleContinueClick(brief)}
                  className="btn pri text-xs py-1.5 px-3"
                >
                  Continue Analysis in Gemini
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
