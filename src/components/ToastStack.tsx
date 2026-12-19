import { CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';

export type ToastTone = 'success' | 'info' | 'warning';

export interface ToastItem {
  id: string;
  tone: ToastTone;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
  position?: 'bottom-right' | 'top-center';
}

const TONE_META: Record<
  ToastTone,
  { accent: string; Icon: typeof CheckCircle2 }
> = {
  success: { accent: 'var(--sem-pos)', Icon: CheckCircle2 },
  info: { accent: 'var(--mode-accent)', Icon: Info },
  warning: { accent: 'var(--sem-warn)', Icon: AlertTriangle },
};

export function ToastStack({ toasts, onDismiss, position = 'bottom-right' }: ToastStackProps) {
  if (toasts.length === 0) return null;

  const posClass =
    position === 'top-center'
      ? 'fixed top-14 left-1/2 -translate-x-1/2 z-[96] flex flex-col gap-2 w-[min(360px,calc(100vw-2rem))] pointer-events-none'
      : 'fixed bottom-4 right-4 z-[90] flex flex-col gap-2 w-[min(360px,calc(100vw-2rem))] pointer-events-none';

  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      className={posClass}
    >
      {toasts.slice(-3).map((toast) => {
        const { accent, Icon } = TONE_META[toast.tone];
        return (
          <div
            key={toast.id}
            role="status"
            className="modal-enter pointer-events-auto relative overflow-hidden rounded-[8px] border shadow-2xl backdrop-blur-md px-3.5 py-2.5 flex items-start gap-2.5"
            style={{
              background: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <span
              aria-hidden="true"
              className="absolute left-0 top-0 bottom-0 w-[3px]"
              style={{ background: accent }}
            />
            <Icon
              className="w-4 h-4 shrink-0 mt-0.5"
              style={{ color: accent }}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="text-[12.5px] font-semibold leading-snug">
                {toast.title}
              </div>
              {toast.description && (
                <div
                  className="text-[11.5px] leading-snug"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {toast.description}
                </div>
              )}
              {toast.actionLabel && toast.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    toast.onAction?.();
                    onDismiss(toast.id);
                  }}
                  className="mt-1 inline-flex items-center text-[11px] font-semibold bg-transparent border-0 p-0 cursor-pointer underline underline-offset-2"
                  style={{ color: accent }}
                >
                  {toast.actionLabel}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="p-0.5 rounded-[4px] bg-transparent border-0 cursor-pointer opacity-60 hover:opacity-100 transition-opacity"
              style={{ color: 'var(--text-secondary)' }}
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
