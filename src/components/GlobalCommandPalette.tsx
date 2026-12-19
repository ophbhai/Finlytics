import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CornerDownLeft,
  Search,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  filterPaletteItems,
  groupPaletteItems,
  type PaletteGroup,
  type PaletteItem,
} from './commandPaletteHelpers.ts';

interface GlobalCommandPaletteProps {
  open: boolean;
  onClose: () => void;
  items: PaletteItem[];
  placeholder?: string;
  showExchangeFilters?: boolean;
}

const GROUP_ICONS: Record<PaletteGroup, typeof Building2> = {
  'Companies & Tickers': Building2,
  'Quick Actions': Zap,
  Navigation: ArrowRight,
};

export function GlobalCommandPalette({
  open,
  onClose,
  items,
  placeholder = 'Jump to a ticker, action, or workspace view…',
  showExchangeFilters = false,
}: GlobalCommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [exchangeFilter, setExchangeFilter] = useState<'ALL' | 'IN' | 'US'>('ALL');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const exchangeScopedItems = useMemo(() => {
    if (!showExchangeFilters || exchangeFilter === 'ALL') return items;
    return items.filter((item) => {
      if (item.group !== 'Companies & Tickers') return true;
      const hay = `${item.badge ?? ''} ${item.subtitle ?? ''} ${item.keywords ?? ''}`.toUpperCase();
      if (exchangeFilter === 'IN') {
        return hay.includes('NSE') || hay.includes('BSE') || hay.includes('INR') || hay.includes('.NS') || hay.includes('INDIA');
      }
      return hay.includes('NASDAQ') || hay.includes('NYSE') || hay.includes('USD') || hay.includes('US ') || hay.includes('SEC');
    });
  }, [items, showExchangeFilters, exchangeFilter]);

  const filtered = useMemo(
    () => filterPaletteItems(exchangeScopedItems, query),
    [exchangeScopedItems, query],
  );
  const grouped = useMemo(() => groupPaletteItems(filtered), [filtered]);
  const flatItems = useMemo(() => grouped.flatMap((g) => g.items), [grouped]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      const raf = window.requestAnimationFrame(() => inputRef.current?.focus());
      return () => window.cancelAnimationFrame(raf);
    }
  }, [open]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const activeEl = listRef.current?.querySelector(`[data-palette-idx="${activeIdx}"]`);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx, open]);

  if (!open) return null;

  const executeItem = (item: PaletteItem | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };

  let runningIndex = -1;

  return (
    <div
      className="fixed inset-0 z-[85] flex items-start justify-center pt-[12vh] px-4 bg-black/65 backdrop-blur-md"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global Command Palette"
        onClick={(e) => e.stopPropagation()}
        className="modal-enter w-full max-w-[580px] rounded-[12px] border shadow-2xl overflow-hidden flex flex-col max-h-[70vh]"
        style={{
          background: 'var(--bg-elevated)',
          borderColor: 'var(--border-strong)',
          color: 'var(--text-primary)',
        }}
      >
        {/* Search Header */}
        <div
          className="px-4 h-[52px] border-b flex items-center gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-surface)' }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--mode-accent-text)' }} aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="global-command-palette-list"
            placeholder={placeholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => (flatItems.length ? (i + 1) % flatItems.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => (flatItems.length ? (i - 1 + flatItems.length) % flatItems.length : 0));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                executeItem(flatItems[activeIdx]);
              }
            }}
            className="cmd-search-input flex-1 min-w-0 bg-transparent border-0 text-[13.5px] focus:outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
          <kbd
            className="num text-[10px] px-1.5 py-0.5 rounded-[4px] border shrink-0"
            style={{
              background: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            Esc
          </kbd>
        </div>

        {/* Lightweight Exchange Filter Chips */}
        {showExchangeFilters && (
          <div
            className="px-4 py-2 border-b flex items-center gap-1.5 shrink-0"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-surface)' }}
            role="group"
            aria-label="Exchange filter"
          >
            {(
              [
                ['ALL', 'All Markets'],
                ['IN', 'India (NSE/BSE)'],
                ['US', 'US (NYSE/NASDAQ)'],
              ] as const
            ).map(([code, lbl]) => {
              const active = exchangeFilter === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    setExchangeFilter(code);
                    setActiveIdx(0);
                  }}
                  className="px-2.5 py-1 rounded-[5px] text-[11px] font-medium border cursor-pointer transition-colors"
                  style={
                    active
                      ? {
                          background: 'var(--mode-accent-soft)',
                          borderColor: 'var(--mode-accent-border)',
                          color: 'var(--mode-accent-text)',
                        }
                      : {
                          background: 'transparent',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }
                  }
                >
                  {lbl}
                </button>
              );
            })}
          </div>
        )}

        {/* Grouped Results */}
        <div
          id="global-command-palette-list"
          ref={listRef}
          role="listbox"
          className="flex-1 overflow-y-auto p-2 space-y-3"
        >
          {grouped.length === 0 ? (
            <div className="py-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              No matching commands or tickers for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            grouped.map((section) => {
              const Icon = GROUP_ICONS[section.group];
              return (
                <div key={section.group} className="space-y-1">
                  <div
                    className="px-2.5 py-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.09em]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Icon className="w-3 h-3" aria-hidden="true" />
                    {section.group}
                  </div>
                  {section.items.map((item) => {
                    runningIndex += 1;
                    const idx = runningIndex;
                    const isActive = idx === activeIdx;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        data-palette-idx={idx}
                        onMouseEnter={() => setActiveIdx(idx)}
                        onClick={() => executeItem(item)}
                        className="w-full text-left px-3 py-2 rounded-[7px] border flex items-center justify-between gap-3 cursor-pointer transition-colors"
                        style={
                          isActive
                            ? {
                                background: 'var(--mode-accent-soft)',
                                borderColor: 'var(--mode-accent-border)',
                                color: 'var(--text-primary)',
                              }
                            : {
                                background: 'transparent',
                                borderColor: 'transparent',
                                color: 'var(--text-secondary)',
                              }
                        }
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className="text-[12.5px] font-medium truncate"
                              style={{ color: isActive ? 'var(--text-primary)' : undefined }}
                            >
                              {item.title}
                            </span>
                            {item.badge && (
                              <span
                                className="num text-[10px] px-1.5 py-[1px] rounded-[4px] border shrink-0"
                                style={{
                                  background: 'var(--bg-surface)',
                                  borderColor: 'var(--border-subtle)',
                                  color: 'var(--text-muted)',
                                }}
                              >
                                {item.badge}
                              </span>
                            )}
                          </div>
                          {item.subtitle && (
                            <div
                              className="text-[11px] truncate mt-0.5"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {item.subtitle}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {item.shortcut && (
                            <kbd
                              className="num text-[10px] px-1.5 py-0.5 rounded-[4px] border"
                              style={{
                                background: 'var(--bg-surface)',
                                borderColor: 'var(--border-subtle)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              {item.shortcut}
                            </kbd>
                          )}
                          {isActive && (
                            <CornerDownLeft
                              className="w-3.5 h-3.5"
                              style={{ color: 'var(--mode-accent-text)' }}
                              aria-hidden="true"
                            />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        {/* Footer Hints */}
        <div
          className="px-4 py-2 border-t flex flex-wrap items-center justify-between gap-2 text-[10.5px] shrink-0"
          style={{
            background: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-muted)',
          }}
        >
          <span className="inline-flex items-center gap-2">
            <span>↑↓ Navigate</span>
            <span>↵ Execute</span>
            <span>Esc Close</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <Sparkles className="w-3 h-3" style={{ color: 'var(--mode-accent-text)' }} aria-hidden="true" />
            Finlytics Terminal Command
          </span>
        </div>
      </div>
    </div>
  );
}
