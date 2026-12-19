import { useEffect, useRef, useState, type RefObject } from 'react';
import { Check, RotateCcw, Sparkles, X } from 'lucide-react';
import type { FinancialInputs } from '../finance/types.ts';
import type { AppMode } from '../navigation.ts';
import type { ProposedStatementChange } from './cfoCommandHelpers.ts';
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
  onApplyChanges?: (messageId: string, changes: ProposedStatementChange[]) => void;
  onDiscardChanges?: (messageId: string) => void;
  onUndoChanges?: (messageId: string) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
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

  useEffect(() => {
    if (!scrollTargetMessageId) return;
    const raf = window.requestAnimationFrame(() => {
      const targetEl = messageRefs.current.get(scrollTargetMessageId);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [scrollTargetMessageId, messages.length]);

  const submitQuestion = () => {
    const q = draft.trim();
    if (!q || busy) return;
    setDraft('');
    onAsk(q);
  };

  const panelTitle = mode === 'company' ? 'CFO Assistant' : 'Gemini';
  const modelBadge = mode === 'company' ? 'CFO Assistant · Flash' : 'Gemini · Flash';
  const placeholder =
    mode === 'company'
      ? hasActiveCompany
        ? 'Ask CFO or give a command (e.g. cut FY24 opex 10%)'
        : 'Upload a report to run CFO commands'
      : 'Ask Gemini about this ticker…';

  return (
    <aside
      className="flex flex-col border-l min-h-0 h-full"
      style={{
        background: 'var(--surface)',
        borderColor: 'var(--line)',
      }}
      aria-label="Gemini Financial Analyst"
    >
      <div
        className={`ph transition-all ${highlightPulse ? 'gemini-panel-pulse ring-1 ring-emerald-400/50' : ''}`}
      >
        <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: 'var(--tx-strong)' }}>
          <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--mode-accent-text)' }} />
          {panelTitle}
        </span>
        <div className="flex items-center gap-1.5">
          <span
            className="inline-flex items-center rounded-[5px] border px-2 py-0.5 text-[10.5px] font-medium tracking-tight"
            style={{
              background: 'var(--mode-accent-soft)',
              borderColor: 'var(--mode-accent-border)',
              color: 'var(--mode-accent-text)',
            }}
            aria-label={`Active model: ${modelBadge}`}
          >
            {modelBadge}
          </span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Gemini panel"
              className="btn xl:hidden text-xs py-0.5 px-2"
            >
              ×
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-auto p-3.5 space-y-3" aria-live="polite">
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
                className="p-3 rounded-[8px] ml-6 text-[12.5px] leading-relaxed border"
                style={{
                  background: 'var(--panel)',
                  borderColor: 'var(--mode-accent-border)',
                  color: 'var(--tx-strong)',
                }}
              >
                {m.text}
              </div>
            ) : (
              <div
                className="p-3.5 rounded-[8px] border"
                style={{
                  background: 'var(--panel)',
                  borderColor: 'var(--line)',
                  color: 'var(--tx)',
                }}
              >
                <MarkdownMessage text={m.text} />
              </div>
            )}

            {/* Mode 1 Interactive CFO Proposed Changes Card */}
            {m.proposedChanges && m.proposedChanges.length > 0 && (
              <div
                className="rounded-[8px] border p-3.5 space-y-2.5"
                style={{
                  background: 'var(--panel)',
                  borderColor:
                    m.changeStatus === 'applied'
                      ? 'rgba(16,185,129,0.4)'
                      : m.changeStatus === 'discarded'
                        ? 'var(--line)'
                        : 'var(--mode-accent-border)',
                }}
                aria-label="Proposed Statement Changes"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[10.5px] font-semibold uppercase tracking-[0.07em]"
                    style={{
                      color:
                        m.changeStatus === 'applied'
                          ? '#10b981'
                          : 'var(--mode-accent-text)',
                    }}
                  >
                    Proposed Changes ({m.proposedChanges.length})
                  </span>
                  {m.changeStatus && m.changeStatus !== 'pending' && (
                    <span className="text-[10.5px] font-medium capitalize" style={{ color: 'var(--mut)' }}>
                      {m.changeStatus}
                    </span>
                  )}
                </div>

                <div className="space-y-1.5">
                  {m.proposedChanges.map((chg) => (
                    <div
                      key={chg.id}
                      className="rounded-[6px] border px-2.5 py-2 text-xs space-y-0.5"
                      style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium" style={{ color: 'var(--tx-strong)' }}>
                          {chg.label} ({chg.yearLabel})
                        </span>
                        <span
                          className={`num text-[11px] font-medium ${
                            chg.deltaPct < 0 ? 'text-[#34d399]' : 'text-[#818cf8]'
                          }`}
                        >
                          {chg.deltaPct > 0 ? '+' : ''}
                          {chg.deltaPct}%
                        </span>
                      </div>
                      <div className="num text-[11.5px]" style={{ color: 'var(--mut)' }}>
                        {chg.oldValue.toLocaleString()} →{' '}
                        <span style={{ color: 'var(--tx-strong)' }}>
                          {chg.newValue.toLocaleString()}
                        </span>
                      </div>
                      <div className="text-[11px] leading-snug" style={{ color: 'var(--mut)' }}>
                        {chg.reason}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {(!m.changeStatus || m.changeStatus === 'pending') && (
                    <>
                      <button
                        type="button"
                        className="btn pri text-[11px] py-1 px-2.5"
                        onClick={() => onApplyChanges?.(m.id, m.proposedChanges!)}
                      >
                        <Check className="w-3 h-3" />
                        Apply to Statement
                      </button>
                      <button
                        type="button"
                        className="btn text-[11px] py-1 px-2.5"
                        onClick={() => onDiscardChanges?.(m.id)}
                      >
                        <X className="w-3 h-3" />
                        Discard
                      </button>
                    </>
                  )}
                  {m.changeStatus === 'applied' && (
                    <button
                      type="button"
                      className="btn text-[11px] py-1 px-2.5"
                      onClick={() => onUndoChanges?.(m.id)}
                    >
                      <RotateCcw className="w-3 h-3" />
                      Undo Changes
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="p-3.5 border-t space-y-2.5" style={{ borderColor: 'var(--line)' }}>
        <div className="flex flex-wrap gap-1.5">
          {quickPrompts.map((qp) => (
            <button
              key={qp}
              type="button"
              className="btn text-[11px] py-1 px-2"
              disabled={busy || (mode === 'company' && !hasActiveCompany)}
              onClick={() => onAsk(qp)}
            >
              {qp}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5">
          <input
            ref={inputRef}
            type="text"
            aria-label={mode === 'company' ? 'Ask CFO Assistant' : 'Ask Gemini about the company'}
            placeholder={placeholder}
            value={draft}
            disabled={mode === 'company' && !hasActiveCompany}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submitQuestion()}
            className="fs-input flex-1 min-w-0 text-xs"
          />
          <button
            type="button"
            className="btn pri text-xs"
            onClick={submitQuestion}
            disabled={busy || !draft.trim() || (mode === 'company' && !hasActiveCompany)}
          >
            {busy ? '…' : 'Ask'}
          </button>
        </div>
      </div>
    </aside>
  );
}
