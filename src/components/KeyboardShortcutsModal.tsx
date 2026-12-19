import { useEffect } from 'react';
import { Compass, Keyboard, X } from 'lucide-react';

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
  onStartTour?: () => void;
}

const SHORTCUT_GROUPS: Array<{
  title: string;
  items: Array<{ keys: string[]; desc: string }>;
}> = [
  {
    title: 'Navigation',
    items: [
      { keys: ['Ctrl', 'K'], desc: 'Open Global Command Palette' },
      { keys: ['G', 'D'], desc: 'Jump to Dashboard' },
      { keys: ['G', 'S'], desc: 'Jump to Statements' },
      { keys: ['G', 'V'], desc: 'Jump to Valuation & DCF' },
    ],
  },
  {
    title: 'Modelling & AI',
    items: [
      { keys: ['1'], desc: 'Switch to Bear Case scenario' },
      { keys: ['2'], desc: 'Switch to Base Case scenario' },
      { keys: ['3'], desc: 'Switch to Bull Case scenario' },
      { keys: ['J'], desc: 'Toggle Gemini / CFO Assistant panel' },
    ],
  },
  {
    title: 'General',
    items: [
      { keys: ['?'], desc: 'Toggle this shortcuts reference' },
      { keys: ['Esc'], desc: 'Close active modal or palette' },
    ],
  },
];

export function KeyboardShortcutsModal({ open, onClose, onStartTour }: KeyboardShortcutsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="modal-enter w-full max-w-[460px] rounded-[12px] border shadow-2xl overflow-hidden"
        style={{
          background: 'var(--bg-elevated)',
          borderColor: 'var(--border-strong)',
          color: 'var(--text-primary)',
        }}
      >
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between gap-3"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4" style={{ color: 'var(--mode-accent-text)' }} aria-hidden="true" />
            <h3
              id="shortcuts-modal-title"
              className="font-editorial text-[19px] font-medium m-0 leading-none"
            >
              Keyboard Shortcuts
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts modal"
            className="btn h-[28px] w-[28px] p-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="space-y-2">
              <div
                className="text-[10.5px] font-semibold uppercase tracking-[0.08em]"
                style={{ color: 'var(--text-muted)' }}
              >
                {group.title}
              </div>
              <div className="space-y-1.5">
                {group.items.map((item) => (
                  <div
                    key={item.desc}
                    className="flex items-center justify-between gap-3 py-1.5 px-2.5 rounded-[6px] border"
                    style={{
                      background: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                      {item.desc}
                    </span>
                    <span className="inline-flex items-center gap-1 shrink-0">
                      {item.keys.map((k, idx) => (
                        <span key={`${k}-${idx}`} className="inline-flex items-center gap-1">
                          {idx > 0 && (
                            <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                              then
                            </span>
                          )}
                          <kbd
                            className="num text-[10.5px] font-medium px-1.5 py-0.5 rounded-[4px] border"
                            style={{
                              background: 'var(--bg-elevated)',
                              borderColor: 'var(--border-strong)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            {k}
                          </kbd>
                        </span>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {onStartTour && (
            <div
              className="pt-3 border-t flex items-center justify-between gap-2"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <span className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                New to Finlytics?
              </span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartTour();
                }}
                className="btn pri btn-shimmer text-xs py-1.5 px-3 inline-flex items-center gap-1.5"
              >
                <Compass className="w-3.5 h-3.5" /> Take a 60s Tour
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
