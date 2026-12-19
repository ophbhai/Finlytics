import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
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
      className={`rounded-[12px] border my-4 overflow-hidden verdict-card-shell ${
        isMinimizing ? 'verdict-card-minimizing' : ''
      }`}
      style={{
        borderColor: tone ? tone.border : 'var(--mode-accent-border)',
        background: 'var(--bg-elevated)',
      }}
    >
      {/* Editorial Header */}
      <div
        className="px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-2"
        style={{
          borderColor: 'var(--border-subtle)',
          background: 'var(--bg-surface)',
        }}
      >
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span
            className="w-6 h-6 rounded-[6px] border inline-flex items-center justify-center shrink-0"
            style={{
              background: 'var(--mode-accent-soft)',
              borderColor: 'var(--mode-accent-border)',
              color: 'var(--mode-accent-text)',
            }}
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
          <h3
            className="font-editorial text-[19px] font-medium leading-none m-0"
            style={{ color: 'var(--text-primary)' }}
          >
            Gemini Investment Verdict
          </h3>
          <span
            className="text-[10.5px] font-medium px-2 py-0.5 rounded-full border num"
            style={{
              borderColor: 'var(--border-subtle)',
              background: 'var(--bg-elevated)',
              color: 'var(--text-muted)',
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
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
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
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="p-5 space-y-4">
        {loading && !brief && (
          <div className="space-y-3" aria-live="polite">
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Synthesising {companyName} ({ticker}) fundamentals and 3–5Y outlook…
            </div>
            <div className="skeleton-line w-48" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div className="skeleton-line w-full" />
              <div className="skeleton-line w-11/12" />
            </div>
          </div>
        )}

        {error && !brief && !loading && (
          <div
            className="rounded-[8px] border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
            style={{
              borderColor: 'var(--sem-neg-border)',
              background: 'var(--sem-neg-bg)',
            }}
          >
            <div className="flex items-center gap-2" style={{ color: 'var(--sem-neg)' }}>
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Gemini brief unavailable: {error}</span>
            </div>
            <button type="button" className="btn text-[11px] py-0.5 px-2" onClick={onRefresh}>
              Retry
            </button>
          </div>
        )}

        {brief && tone && (
          <>
            {/* Stance Badge + Thesis */}
            <div className="flex flex-wrap items-baseline gap-2.5">
              <span
                className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-tight whitespace-nowrap shrink-0"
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
              <span
                className="text-[13px] font-medium leading-snug"
                style={{ color: 'var(--text-primary)' }}
              >
                {brief.stanceReason}
              </span>
            </div>

            {/* 2-Column Bull / Bear Case */}
            <div
              className="grid grid-cols-1 md:grid-cols-2 gap-3.5"
            >
              <div
                className="rounded-[8px] border p-3.5 space-y-2"
                style={{
                  background: 'var(--bg-surface)',
                  borderColor: 'var(--sem-pos-border)',
                }}
              >
                <div
                  className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em]"
                  style={{ color: 'var(--sem-pos)' }}
                >
                  <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                  Bull Case
                </div>
                <ul className="space-y-1.5 m-0 p-0 list-none">
                  {brief.bullCase.slice(0, 2).map((pt, idx) => (
                    <li
                      key={`bull-${idx}`}
                      className="flex items-start gap-2 text-[12px] leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <span
                        className="mt-1 w-3.5 h-3.5 rounded-full inline-flex items-center justify-center shrink-0"
                        style={{
                          background: 'var(--sem-pos-bg)',
                          color: 'var(--sem-pos)',
                        }}
                      >
                        <Check className="w-2.5 h-2.5" aria-hidden="true" />
                      </span>
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div
                className="rounded-[8px] border p-3.5 space-y-2"
                style={{
                  background: 'var(--bg-surface)',
                  borderColor: 'var(--sem-neg-border)',
                }}
              >
                <div
                  className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em]"
                  style={{ color: 'var(--sem-neg)' }}
                >
                  <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
                  Bear Case
                </div>
                <ul className="space-y-1.5 m-0 p-0 list-none">
                  {brief.bearCase.slice(0, 2).map((pt, idx) => (
                    <li
                      key={`bear-${idx}`}
                      className="flex items-start gap-2 text-[12px] leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <span
                        className="mt-[7px] w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ background: 'var(--sem-neg)' }}
                        aria-hidden="true"
                      />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* 3-5Y Outlook */}
            <div
              className="pt-3 border-t"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div
                className="text-[10.5px] font-semibold uppercase tracking-[0.08em] mb-1"
                style={{ color: 'var(--mode-accent-text)' }}
              >
                3–5Y Outlook
              </div>
              <p
                className="text-[12.5px] leading-relaxed m-0 line-clamp-2"
                style={{ color: 'var(--text-secondary)' }}
              >
                {brief.futureOutlook}
              </p>
            </div>
          </>
        )}
      </div>

      {/* Subtle Surface Footer */}
      {brief && tone && (
        <div
          className="px-5 py-3 border-t flex flex-wrap items-center justify-between gap-3"
          style={{
            borderColor: 'var(--border-subtle)',
            background: 'var(--bg-surface)',
          }}
        >
          <span className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
            {brief.disclaimer || BRIEF_DISCLAIMER}
          </span>

          {onContinueAnalysis && (
            <button
              type="button"
              onClick={() => handleContinueClick(brief)}
              className="btn pri text-xs py-1.5 px-3"
            >
              Continue Analysis in Gemini
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </section>
  );
}
