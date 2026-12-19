import { useEffect, useRef, useState, type ReactNode } from 'react';

interface DelayedTooltipProps {
  label: string;
  shortcut?: string;
  delay?: number;
  side?: 'right' | 'top' | 'bottom';
  fullWidth?: boolean;
  disabled?: boolean;
  children: ReactNode;
}

/**
 * Lightweight hover/focus tooltip with configurable show delay (default 1800ms)
 * positioned via fixed viewport coordinates so it never clips inside scrollable sidebars.
 */
export function DelayedTooltip({
  label,
  shortcut,
  delay = 1800,
  side = 'right',
  fullWidth = false,
  disabled = false,
  children,
}: DelayedTooltipProps) {
  const [visible, setVisible] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const timerRef = useRef<number | null>(null);
  const triggerRef = useRef<HTMLSpanElement | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const computeCoords = () => {
    const el = triggerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (side === 'right') {
      return { top: rect.top + rect.height / 2, left: rect.right + 8 };
    }
    if (side === 'top') {
      return { top: rect.top - 6, left: rect.left + rect.width / 2 };
    }
    return { top: rect.bottom + 6, left: rect.left + rect.width / 2 };
  };

  const scheduleShow = () => {
    if (disabled) return;
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      const next = computeCoords();
      if (next) {
        setCoords(next);
        setVisible(true);
      }
    }, delay);
  };

  const hide = () => {
    clearTimer();
    setVisible(false);
  };

  useEffect(() => () => clearTimer(), []);

  useEffect(() => {
    if (disabled) hide();
  }, [disabled]);

  const transformClass =
    side === 'right'
      ? '-translate-y-1/2'
      : side === 'top'
        ? '-translate-x-1/2 -translate-y-full'
        : '-translate-x-1/2';

  return (
    <span
      ref={triggerRef}
      className={fullWidth ? 'relative flex w-full' : 'relative inline-flex'}
      onMouseEnter={scheduleShow}
      onMouseLeave={hide}
      onFocus={scheduleShow}
      onBlur={hide}
    >
      {children}
      {!disabled && visible && coords && (
        <span
          role="tooltip"
          className={`pointer-events-none fixed z-[80] ${transformClass} hidden md:inline-flex items-center gap-2 rounded-[6px] border px-2 py-1 text-[11px] font-medium whitespace-nowrap backdrop-blur-md shadow-xl`}
          style={{
            top: coords.top,
            left: coords.left,
            background: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          <span>{label}</span>
          {shortcut && (
            <kbd
              className="num text-[10px] px-1 py-0.5 rounded-[4px] border"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-muted)',
                background: 'var(--bg-surface)',
              }}
            >
              {shortcut}
            </kbd>
          )}
        </span>
      )}
    </span>
  );
}
