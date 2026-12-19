import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Check,
  CheckCircle2,
  PanelRightClose,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import type { FinancialInputs } from '../finance/types.ts';
import type { AppMode } from '../navigation.ts';
import type { ProposedStatementChange } from './cfoCommandHelpers.ts';
import { DelayedTooltip } from './DelayedTooltip.tsx';
import { MarkdownMessage } from './MarkdownMessage.tsx';

export interface ChatMessage {
  id: string;
  role: 'u' | 'a';
  text: string;
  proposedChanges?: ProposedStatementChange[];
  changeStatus?: 'pending' | 'applied' | 'discarded' | 'undone';
  previousSnapshot?: FinancialInputs;
}

interface CopilotPanelProps {
  mode: AppMode;
  messages: ChatMessage[];
  onAsk: (question: string) => void;
  busy: boolean;
  onClose?: () => void;
  yearCount?: number;
  hasActiveCompany?: boolean;
  activeCompanyLabel?: string;
  onApplyChanges?: (messageId: string, changes: ProposedStatementChange[]) => void;
  onDiscardChanges?: (messageId: string) => void;
  onUndoChanges?: (messageId: string) => void;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
  highlightPulse?: boolean;
  scrollTargetMessageId?: string | null;
}

const MODE_1_QUICK_PROMPTS = [
  'What is my current P&L & net margin?',
  'Reduce FY24 opex by 10% & recalculate P&L',
  'Check Balance Sheet & Cash Flow ties',
  'Find cost-saving levers in my report',
];

export function CopilotPanel({
  mode,
  messages,
  onAsk,
  busy,
  onClose,
  yearCount = 5,
  hasActiveCompany = true,
  activeCompanyLabel,
  onApplyChanges,
  onDiscardChanges,
  onUndoChanges,
  inputRef,
  highlightPulse = false,
  scrollTargetMessageId = null,
}: CopilotPanelProps) {
  const quickPrompts =
    mode === 'company'
      ? MODE_1_QUICK_PROMPTS
      : [
          `Summarise ${yearCount} years`,
          'Why did margins change?',
          'Biggest risks?',
          'Explain the debt position',
        ];
  const [draft, setDraft] = useState('');
  const messageRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const localTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  const assignTextareaRef = (el: HTMLTextAreaElement | null) => {
    localTextareaRef.current = el;
    if (inputRef && 'current' in inputRef) {
      inputRef.current = el;
    }
  };

  useEffect(() => {
    if (scrollTargetMessageId) {
      const raf = window.requestAnimationFrame(() => {
        const targetEl = messageRefs.current.get(scrollTargetMessageId);
        if (targetEl) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      });
      return () => window.cancelAnimationFrame(raf);
    }
  }, [scrollTargetMessageId, messages.length]);

  useEffect(() => {
    if (scrollTargetMessageId) return;
    if (messages.length > 1) {
      feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, busy, scrollTargetMessageId]);

  useEffect(() => {
    const el = localTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const next = Math.min(Math.max(el.scrollHeight, 38), 112);
    el.style.height = `${next}px`;
  }, [draft]);

  const submitQuestion = () => {
    const q = draft.trim();
    if (!q || busy) return;
    setDraft('');
    onAsk(q);
  };

  const panelTitle = mode === 'company' ? 'CFO Assistant' : 'Gemini Analyst';
  const modelBadge = mode === 'company' ? 'Flash' : 'Flash';
  const placeholder =
    mode === 'company'
      ? hasActiveCompany
        ? 'Ask CFO or command (e.g. cut FY24 opex 10%)'
        : 'Upload a report to run CFO commands'
      : 'Ask Gemini about this ticker…';

  const composerDisabled = mode === 'company' && !hasActiveCompany;

  return (
    <aside
      className="flex flex-col border-l min-h-0 h-full"
      style={{
        background: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
      aria-label="Gemini Financial Analyst"
    >
      {/* Header */}
      <div
        className={`h-[52px] px-3.5 border-b flex items-center justify-between gap-2 shrink-0 transition-all ${
          highlightPulse ? 'gemini-panel-pulse ring-1 ring-emerald-400/50' : ''
        }`}
        style={{
          borderColor: 'var(--border-subtle)',
          background: 'var(--bg-surface)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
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
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-1.5">
              <span
                className="text-[12.5px] font-semibold tracking-tight truncate"
                style={{ color: 'var(--text-primary)' }}
              >
                {panelTitle}
              </span>
              <span
                className="inline-flex items-center rounded-full border px-1.5 py-[1px] text-[9.5px] font-semibold uppercase tracking-[0.06em] shrink-0"
                style={{
                  background: 'var(--mode-accent-soft)',
                  borderColor: 'var(--mode-accent-border)',
                  color: 'var(--mode-accent-text)',
                }}
                aria-label={`Active model: ${panelTitle} · ${modelBadge}`}
              >
                {modelBadge}
              </span>
            </div>
            {activeCompanyLabel && (
              <div
                className="text-[10.5px] num truncate"
                style={{ color: 'var(--text-muted)' }}
              >
                Context: {activeCompanyLabel}
              </div>
            )}
          </div>
        </div>

        {onClose && (
          <DelayedTooltip label="Collapse panel" side="bottom" delay={900}>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Gemini panel"
              className="w-7 h-7 rounded-[6px] border border-transparent inline-flex items-center justify-center cursor-pointer transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-muted)', background: 'transparent' }}
            >
              <PanelRightClose className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </DelayedTooltip>
        )}
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3.5 space-y-3" aria-live="polite">
        {messages.map((m) => (
          <div
            key={m.id}
            ref={(el) => {
              if (el) {
                messageRefs.current.set(m.id, el);
              } else {
                messageRefs.current.delete(m.id);
              }
            }}
            data-message-id={m.id}
            className="space-y-2"
          >
            {m.role === 'u' ? (
              <div
                className="px-3 py-2.5 rounded-[10px] rounded-tr-[3px] ml-6 text-[12.5px] leading-relaxed border"
                style={{
                  background: 'var(--mode-accent-soft)',
                  borderColor: 'var(--mode-accent-border)',
                  color: 'var(--text-primary)',
                }}
              >
                {m.text}
              </div>
            ) : (
              <div
                className="px-3.5 py-3 rounded-[10px] rounded-tl-[3px] border"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <MarkdownMessage text={m.text} />
              </div>
            )}

            {/* Mode 1 Interactive CFO Proposed Changes Review Card */}
            {m.proposedChanges && m.proposedChanges.length > 0 && (
              <div
                className="rounded-[10px] border overflow-hidden"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor:
                    m.changeStatus === 'applied'
                      ? 'var(--sem-pos-border)'
                      : m.changeStatus === 'discarded' || m.changeStatus === 'undone'
                        ? 'var(--border-subtle)'
                        : 'var(--sem-warn-border)',
                }}
                aria-label="Proposed Statement Changes"
              >
                {/* Review Header Bar */}
                <div
                  className="px-3 py-2 border-b flex items-center justify-between gap-2"
                  style={{
                    background:
                      m.changeStatus === 'applied'
                        ? 'var(--sem-pos-bg)'
                        : m.changeStatus === 'discarded' || m.changeStatus === 'undone'
                          ? 'var(--bg-surface)'
                          : 'var(--sem-warn-bg)',
                    borderColor:
                      m.changeStatus === 'applied'
                        ? 'var(--sem-pos-border)'
                        : m.changeStatus === 'discarded' || m.changeStatus === 'undone'
                          ? 'var(--border-subtle)'
                          : 'var(--sem-warn-border)',
                  }}
                >
                  <span
                    className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.07em]"
                    style={{
                      color:
                        m.changeStatus === 'applied'
                          ? 'var(--sem-pos)'
                          : m.changeStatus === 'discarded' || m.changeStatus === 'undone'
                            ? 'var(--text-muted)'
                            : 'var(--sem-warn)',
                    }}
                  >
                    {m.changeStatus === 'applied' ? (
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    {m.changeStatus === 'applied'
                      ? 'Changes Applied'
                      : m.changeStatus === 'discarded'
                        ? 'Changes Discarded'
                        : m.changeStatus === 'undone'
                          ? 'Changes Undone'
                          : `Review Proposed Changes (${m.proposedChanges.length})`}
                  </span>
                  {m.changeStatus && m.changeStatus !== 'pending' && (
                    <span
                      className="text-[10px] font-medium capitalize px-1.5 py-0.5 rounded-[4px] border"
                      style={{
                        color: 'var(--text-secondary)',
                        borderColor: 'var(--border-subtle)',
                        background: 'var(--bg-elevated)',
                      }}
                    >
                      {m.changeStatus}
                    </span>
                  )}
                </div>

                {/* Structured Diff Table */}
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[11.5px]">
                    <thead>
                      <tr
                        className="border-b text-[9.5px] uppercase tracking-[0.06em]"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        <th className="text-left font-semibold py-1.5 pl-3 pr-2">Line Item</th>
                        <th className="text-center font-semibold py-1.5 px-1.5">Year</th>
                        <th className="text-right font-semibold py-1.5 pl-1.5 pr-3">Old → New</th>
                      </tr>
                    </thead>
                    <tbody>
                      {m.proposedChanges.map((chg) => (
                        <tr
                          key={chg.id}
                          className="border-b last:border-b-0 align-top"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <td className="py-2 pl-3 pr-2">
                            <div
                              className="font-medium leading-tight"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {chg.label}
                            </div>
                            <div
                              className="text-[10.5px] leading-snug mt-0.5"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {chg.reason}
                            </div>
                          </td>
                          <td
                            className="py-2 px-1.5 text-center num whitespace-nowrap"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {chg.yearLabel}
                          </td>
                          <td className="py-2 pl-1.5 pr-3 text-right num whitespace-nowrap">
                            <div className="leading-tight">
                              <span
                                className="line-through text-[10.5px]"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {chg.oldValue.toLocaleString()}
                              </span>
                              <span
                                className="mx-1 text-[10.5px]"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                →
                              </span>
                              <span
                                className="font-semibold"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                {chg.newValue.toLocaleString()}
                              </span>
                            </div>
                            <span
                              className={`inline-block mt-1 px-1.5 py-[1px] rounded-[4px] text-[10px] font-semibold ${
                                chg.deltaPct <= 0 ? 'delta-pill-pos' : 'delta-pill-warn'
                              }`}
                            >
                              {chg.deltaPct > 0 ? '+' : ''}
                              {chg.deltaPct}%
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Action Footer */}
                <div
                  className="px-3 py-2 border-t flex flex-wrap items-center justify-end gap-1.5"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    background: 'var(--bg-surface)',
                  }}
                >
                  {(!m.changeStatus || m.changeStatus === 'pending') && (
                    <>
                      <button
                        type="button"
                        className="btn text-[11px] py-1 px-2.5"
                        style={{
                          background: 'transparent',
                          borderColor: 'transparent',
                          color: 'var(--text-secondary)',
                        }}
                        onClick={() => onDiscardChanges?.(m.id)}
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                        Discard
                      </button>
                      <button
                        type="button"
                        className="btn pri text-[11px] py-1 px-2.5"
                        onClick={() => onApplyChanges?.(m.id, m.proposedChanges!)}
                      >
                        <Check className="w-3 h-3" aria-hidden="true" />
                        Apply Changes
                      </button>
                    </>
                  )}
                  {m.changeStatus === 'applied' && (
                    <button
                      type="button"
                      className="btn text-[11px] py-1 px-2.5"
                      onClick={() => onUndoChanges?.(m.id)}
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      Undo Changes
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}

        {busy && (
          <div
            className="px-3.5 py-2.5 rounded-[10px] border space-y-1.5"
            style={{
              background: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="skeleton-line w-28" />
            <div className="skeleton-line w-full" />
            <div className="skeleton-line w-3/4" />
          </div>
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Sticky Bottom Composer */}
      <div
        className="shrink-0 border-t px-3.5 pt-2.5 pb-3 space-y-2.5"
        style={{
          borderColor: 'var(--border-subtle)',
          background: 'var(--bg-surface)',
        }}
      >
        {/* Horizontal-scroll quick prompt rail */}
        <div className="relative">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pr-6 pb-0.5">
            {quickPrompts.map((qp) => (
              <button
                key={qp}
                type="button"
                className="shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] disabled:opacity-45 disabled:cursor-not-allowed"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
                disabled={busy || composerDisabled}
                onClick={() => onAsk(qp)}
              >
                {qp}
              </button>
            ))}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 right-0 bottom-0 w-7"
            style={{
              background: 'linear-gradient(to left, var(--bg-surface), transparent)',
            }}
          />
        </div>

        {/* Auto-growing textarea + send button */}
        <div
          className="flex items-end gap-1.5 rounded-[10px] border p-1.5 pl-3 transition-colors focus-within:border-[var(--mode-accent)]"
          style={{
            background: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
          }}
        >
          <textarea
            ref={assignTextareaRef}
            rows={1}
            aria-label={mode === 'company' ? 'Ask CFO Assistant' : 'Ask Gemini about the company'}
            placeholder={placeholder}
            value={draft}
            disabled={composerDisabled}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submitQuestion();
              }
            }}
            className="flex-1 min-w-0 resize-none bg-transparent border-0 outline-none text-[12.5px] leading-relaxed py-1 max-h-[112px] disabled:opacity-50 placeholder:text-[var(--text-muted)]"
            style={{ color: 'var(--text-primary)' }}
          />
          <button
            type="button"
            aria-label="Send message"
            onClick={submitQuestion}
            disabled={busy || !draft.trim() || composerDisabled}
            className="w-8 h-8 rounded-[7px] border-0 inline-flex items-center justify-center shrink-0 cursor-pointer transition-all disabled:opacity-35 disabled:cursor-not-allowed"
            style={{
              background: 'var(--mode-accent)',
              color: '#ffffff',
            }}
          >
            <ArrowUp className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div
          className="flex items-center justify-between text-[10px] px-0.5"
          style={{ color: 'var(--text-muted)' }}
        >
          <span>Enter to send · Shift+Enter newline</span>
          <span>Model output may err</span>
        </div>
      </div>
    </aside>
  );
}
