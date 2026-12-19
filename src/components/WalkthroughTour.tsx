import { useEffect } from 'react';
import { ArrowRight, CheckCircle2, Compass, X } from 'lucide-react';

export const TOUR_STORAGE_KEY = 'finlytics_tour_completed_v1';

interface TourStep {
  title: string;
  targetHint: string;
  selector: string;
  body: string;
  position: 'top-left' | 'top-center' | 'left' | 'center' | 'right';
}

const TOUR_STEPS: TourStep[] = [
  {
    title: 'Dual-Mode Switcher',
    targetHint: 'Header · Top Left',
    selector: '[aria-label="Workspace mode switcher"]',
    body: 'Switch seamlessly between Company Studio (private-company CFO modeling in Indigo) and Analyst Forecast (public-market equity research in Emerald) with strictly isolated state.',
    position: 'top-left',
  },
  {
    title: 'Global Command Palette (Ctrl+K)',
    targetHint: 'Header · Center / Quick Actions',
    selector: '[aria-label="Open Global Command Palette"]',
    body: 'Press Ctrl+K / Cmd+K anywhere to jump across views, run actions, toggle scenarios, or switch companies. Use / to focus multi-horizon ticker search.',
    position: 'top-center',
  },
  {
    title: 'Linked 3-Statement Table & Audit Trail',
    targetHint: 'Sidebar · Statements',
    selector: 'nav[aria-label="Terminal sections"]',
    body: 'Edit any historical cell with Excel math shortcuts (+10%, -5%, *1.15). Every derived formula traces provenance and live Balance Sheet tie-checks stay balanced.',
    position: 'left',
  },
  {
    title: 'Valuation & DCF Sensitivity Heatmap',
    targetHint: 'Workspace · Valuation & DCF',
    selector: 'main',
    body: 'Click any cell in the 5×5 WACC × Terminal Growth heatmap to preview Enterprise Value and Upside vs. Spot, backed by Reverse-DCF implied growth.',
    position: 'center',
  },
  {
    title: 'Gemini Analyst Drawer (FACT vs. INTERPRETATION)',
    targetHint: 'Panel · Right Edge',
    selector: 'aside[aria-label="Gemini Financial Analyst"]',
    body: 'Every forensic red flag, earnings concall note, and verdict card feeds context directly into Gemini — grounded in your active statements and assumptions.',
    position: 'right',
  },
];

interface WalkthroughTourProps {
  open: boolean;
  stepIndex: number;
  onNext: () => void;
  onPrev: () => void;
  onSkip: () => void;
  onFinish: () => void;
  onSelectStepView?: (stepIdx: number) => void;
}

export function WalkthroughTour({
  open,
  stepIndex,
  onNext,
  onPrev,
  onSkip,
  onFinish,
  onSelectStepView,
}: WalkthroughTourProps) {
  useEffect(() => {
    if (!open) return;
    onSelectStepView?.(stepIndex);
  }, [open, stepIndex, onSelectStepView]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSkip();
      else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        if (stepIndex >= TOUR_STEPS.length - 1) onFinish();
        else onNext();
      } else if (e.key === 'ArrowLeft' && stepIndex > 0) {
        onPrev();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, stepIndex, onNext, onPrev, onSkip, onFinish]);

  if (!open) return null;

  const step = TOUR_STEPS[Math.max(0, Math.min(TOUR_STEPS.length - 1, stepIndex))];
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  const posClass: Record<TourStep['position'], string> = {
    'top-left': 'top-20 left-6',
    'top-center': 'top-20 left-1/2 -translate-x-1/2',
    left: 'top-1/2 -translate-y-1/2 left-6 lg:left-64',
    center: 'top-1/2 -translate-y-1/2 left-1/2 -translate-x-1/2',
    right: 'top-1/2 -translate-y-1/2 right-6',
  };

  return (
    <div
      className="fixed inset-0 z-[95] bg-black/55 backdrop-blur-[2px] transition-opacity"
      role="dialog"
      aria-modal="true"
      aria-label={`Interactive walkthrough step ${stepIndex + 1} of ${TOUR_STEPS.length}`}
    >
      {/* Floating glass popover */}
      <div
        className={`modal-enter fixed ${posClass[step.position]} w-[min(420px,calc(100vw-2rem))] rounded-xl border border-[var(--mode-accent)]/50 bg-[var(--bg-surface)]/95 backdrop-blur-xl shadow-2xl p-5`}
      >
        <div className="flex items-start justify-between gap-3 mb-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[var(--mode-accent-soft)] text-[var(--mode-accent)]">
              <Compass className="w-3.5 h-3.5" />
            </span>
            <div>
              <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--mode-accent)]">
                Step {stepIndex + 1} of {TOUR_STEPS.length} · {step.targetHint}
              </div>
              <h3 className="text-[15px] font-semibold text-[var(--text-primary)] leading-snug mt-0.5">
                {step.title}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onSkip}
            aria-label="Skip tour"
            className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-[12.5px] text-[var(--text-secondary)] leading-relaxed mb-4">
          {step.body}
        </p>

        {/* Step dots progress */}
        <div className="flex items-center gap-1.5 mb-4" aria-hidden="true">
          {TOUR_STEPS.map((s, idx) => (
            <span
              key={s.title}
              className={`h-1.5 rounded-full transition-all duration-200 ${
                idx === stepIndex
                  ? 'w-7 bg-[var(--mode-accent)]'
                  : idx < stepIndex
                    ? 'w-3 bg-emerald-500/70'
                    : 'w-2 bg-[var(--border-strong)]'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onSkip}
            className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            Skip tour
          </button>

          <div className="flex items-center gap-2">
            {stepIndex > 0 && (
              <button
                type="button"
                onClick={onPrev}
                className="btn text-xs py-1.5 px-3"
              >
                Back
              </button>
            )}
            {isLast ? (
              <button
                type="button"
                onClick={onFinish}
                className="btn pri btn-shimmer text-xs py-1.5 px-3.5 inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Finish
              </button>
            ) : (
              <button
                type="button"
                onClick={onNext}
                className="btn pri btn-shimmer btn-magnetic-arrow text-xs py-1.5 px-3.5 inline-flex items-center gap-1"
              >
                Next <ArrowRight className="w-3.5 h-3.5 btn-arrow" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
