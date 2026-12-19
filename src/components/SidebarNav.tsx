import { useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Building2,
  Calculator,
  ChevronRight,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  GitCompareArrows,
  LayoutDashboard,
  Menu,
  MessageSquareText,
  PanelLeftClose,
  PanelLeftOpen,
  PieChart,
  Scale,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Star,
  TrendingUp,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  getNavSectionsForMode,
  type AppMode,
  type NavKey,
  type SectionKey,
} from '../navigation.ts';
import { DelayedTooltip } from './DelayedTooltip.tsx';

interface SidebarNavProps {
  mode: AppMode;
  onChangeMode: (nextMode: AppMode) => void;
  activeView: NavKey;
  onSelectView: (key: NavKey) => void;
  expandedSections: Record<SectionKey, boolean>;
  onToggleSection: (section: SectionKey) => void;
  watchlistCount: number;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
}

const NAV_ICONS: Record<NavKey, typeof LayoutDashboard> = {
  dash: LayoutDashboard,
  up: Upload,
  hub: Search,
  filings: FileText,
  watchlist: Star,
  st: FileSpreadsheet,
  ratios: Activity,
  common: BarChart3,
  segments: PieChart,
  shareholding: Users,
  concall: MessageSquareText,
  fc: TrendingUp,
  val: Calculator,
  cmp: GitCompareArrows,
  outlook: Sparkles,
  risk: ShieldAlert,
  redflags: ShieldAlert,
  analyst: Sparkles,
  auditlog: FileCheck2,
  bi: BarChart3,
  templates: FileSpreadsheet,
  exp: Download,
  glossary: BookOpen,
  settings: Settings,
};

const MODE_CARDS: Array<{
  id: AppMode;
  kicker: string;
  title: string;
  desc: string;
  icon: typeof Building2;
}> = [
  {
    id: 'company',
    kicker: 'Mode 1',
    title: 'Company Studio',
    desc: 'Private reports, PDF/Excel uploads, CFO commands & audit ties.',
    icon: Building2,
  },
  {
    id: 'analysis',
    kicker: 'Mode 2',
    title: 'Analyst Forecast',
    desc: 'Public markets, DCF valuation, peer comps & AI outlook.',
    icon: TrendingUp,
  },
];

export function SidebarNav({
  mode,
  onChangeMode,
  activeView,
  onSelectView,
  expandedSections,
  onToggleSection,
  watchlistCount,
  collapsed = false,
  onToggleCollapsed,
}: SidebarNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleSections = getNavSectionsForMode(mode);
  const activeLabel =
    visibleSections.flatMap((s) => s.items).find((i) => i.key === activeView)?.label ?? 'Dashboard';

  const topSections = visibleSections.filter((s) => !s.pinnedBottom);
  const bottomSections = visibleSections.filter((s) => s.pinnedBottom);

  const renderSection = (section: (typeof visibleSections)[number]) => {
    const isExpanded = expandedSections[section.key];

    if (collapsed) {
      return (
        <div
          key={section.key}
          className={section.pinnedBottom ? 'pt-2 mt-auto border-t' : 'mb-2'}
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex flex-col items-center gap-1">
            {section.items.map((item) => {
              const Icon = NAV_ICONS[item.key] ?? Scale;
              const isActive = activeView === item.key;
              return (
                <DelayedTooltip key={item.key} label={item.label} delay={1800} side="right">
                  <button
                    type="button"
                    aria-label={item.label}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => onSelectView(item.key)}
                    className="relative w-9 h-9 mx-auto rounded-[6px] flex items-center justify-center border cursor-pointer transition-colors duration-150"
                    style={
                      isActive
                        ? {
                            background: 'var(--mode-accent-soft)',
                            borderColor: 'var(--mode-accent-border)',
                            color: 'var(--mode-accent-text)',
                          }
                        : {
                            background: 'transparent',
                            borderColor: 'transparent',
                            color: 'var(--text-secondary)',
                          }
                    }
                  >
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r-full"
                        style={{ background: 'var(--mode-accent)' }}
                      />
                    )}
                    <Icon size={15} />
                  </button>
                </DelayedTooltip>
              );
            })}
          </div>
        </div>
      );
    }

    return (
      <div
        key={section.key}
        className={section.pinnedBottom ? 'pt-2.5 mt-auto border-t' : 'mb-2.5'}
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <button
          type="button"
          aria-expanded={isExpanded}
          onClick={() => onToggleSection(section.key)}
          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[6px] border text-[10.5px] font-semibold uppercase tracking-[0.07em] transition-colors duration-150 cursor-pointer"
          style={
            isExpanded
              ? {
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--mode-accent-border)',
                  color: 'var(--tx-strong)',
                }
              : {
                  background: 'transparent',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }
          }
        >
          <span className="truncate">{section.label}</span>
          <ChevronRight
            size={13}
            className={`shrink-0 transition-transform duration-150 ${isExpanded ? 'rotate-90' : ''}`}
            style={{ color: isExpanded ? 'var(--mode-accent-text)' : 'var(--text-muted)' }}
          />
        </button>

        {isExpanded && (
          <div className="mt-1 space-y-0.5 pl-0.5">
            {section.items.map((item) => {
              const Icon = NAV_ICONS[item.key] ?? Scale;
              const isActive = activeView === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => {
                    onSelectView(item.key);
                    setMobileOpen(false);
                  }}
                  className="relative w-full flex items-center justify-between gap-2 text-xs py-1.5 pl-3 pr-2.5 rounded-[6px] border cursor-pointer transition-colors duration-150"
                  style={
                    isActive
                      ? {
                          background: 'var(--mode-accent-soft)',
                          borderColor: 'var(--mode-accent-border)',
                          color: 'var(--tx-strong)',
                          fontWeight: 500,
                        }
                      : {
                          background: 'transparent',
                          borderColor: 'transparent',
                          color: 'var(--text-secondary)',
                        }
                  }
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r-full"
                      style={{ background: 'var(--mode-accent)' }}
                    />
                  )}
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Icon
                      size={14}
                      className="shrink-0"
                      style={{ color: isActive ? 'var(--mode-accent-text)' : 'var(--text-muted)' }}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.key === 'watchlist' && watchlistCount > 0 && (
                    <span
                      className="num text-[10px] shrink-0 px-1.5 py-0.5 rounded-[4px] border"
                      style={{
                        color: 'var(--text-primary)',
                        borderColor: 'var(--border-subtle)',
                        background: 'var(--bg-surface)',
                      }}
                    >
                      {watchlistCount}
                    </span>
                  )}
                  {mode === 'analysis' && item.analysisPrimary && !isActive && (
                    <span
                      className="text-[9.5px] uppercase tracking-wider shrink-0 font-medium"
                      style={{ color: 'var(--sem-pos)' }}
                    >
                      Live
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Mobile Compact Operating Mode Strip */}
      <div
        className="md:hidden border-b px-3.5 py-2.5 flex flex-col gap-2"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Operating mode">
          {MODE_CARDS.map((card) => {
            const Icon = card.icon;
            const active = mode === card.id;
            return (
              <button
                key={card.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeMode(card.id)}
                className="text-left rounded-[6px] border p-2.5 transition-colors duration-150 cursor-pointer"
                style={
                  active
                    ? {
                        background: 'var(--mode-accent-soft)',
                        borderColor: 'var(--mode-accent-border)',
                        color: 'var(--tx-strong)',
                      }
                    : {
                        background: 'var(--bg-elevated)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }
                }
              >
                <div className="flex items-center gap-1.5">
                  <Icon
                    size={13}
                    aria-hidden="true"
                    style={{ color: active ? 'var(--mode-accent-text)' : 'var(--text-muted)' }}
                  />
                  <span className="text-[10px] font-medium uppercase tracking-[0.06em] opacity-80">
                    {card.kicker}
                  </span>
                </div>
                <div className="text-xs font-semibold mt-0.5 truncate">{card.title}</div>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="btn w-full justify-between text-xs py-1.5 px-3"
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((v) => !v)}
        >
          <span className="truncate">{activeLabel}</span>
          {mobileOpen ? <X size={14} /> : <Menu size={14} />}
        </button>
      </div>

      {/* Desktop Collapsible Sidebar */}
      <nav
        aria-label="Terminal sections"
        className={`${
          mobileOpen ? 'flex' : 'hidden'
        } md:flex flex-col border-b md:border-b-0 md:border-r md:overflow-y-auto shrink-0 min-h-0 transition-[padding] duration-200 ${
          collapsed ? 'px-2 py-3' : 'px-3 py-3'
        }`}
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
      >
        {/* Operating Mode Header + Collapse Control */}
        <div
          className={`hidden md:block mb-3.5 pb-3 border-b`}
          style={{ borderColor: 'var(--border-subtle)' }}
          role="group"
          aria-label="Operating mode switcher"
        >
          <div className={`flex items-center ${collapsed ? 'justify-center' : 'justify-between px-0.5'} mb-2`}>
            {!collapsed && (
              <span
                className="text-[10px] uppercase tracking-[0.1em] font-semibold"
                style={{ color: 'var(--text-muted)' }}
              >
                Operating Mode
              </span>
            )}
            {onToggleCollapsed && (
              <DelayedTooltip
                label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                delay={1800}
                side="right"
              >
                <button
                  type="button"
                  aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                  onClick={onToggleCollapsed}
                  className="p-1 rounded-[5px] border bg-transparent cursor-pointer transition-colors"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  {collapsed ? <PanelLeftOpen size={13} /> : <PanelLeftClose size={13} />}
                </button>
              </DelayedTooltip>
            )}
          </div>

          {collapsed ? (
            <div className="flex flex-col items-center gap-1.5">
              {MODE_CARDS.map((card) => {
                const Icon = card.icon;
                const active = mode === card.id;
                return (
                  <DelayedTooltip key={card.id} label={`${card.kicker} · ${card.title}`} delay={1800} side="right">
                    <button
                      type="button"
                      aria-label={`${card.kicker} · ${card.title}`}
                      aria-pressed={active}
                      onClick={() => onChangeMode(card.id)}
                      className="w-9 h-9 mx-auto rounded-[6px] border flex items-center justify-center cursor-pointer transition-colors"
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
                              color: 'var(--text-muted)',
                            }
                      }
                    >
                      <Icon size={15} />
                    </button>
                  </DelayedTooltip>
                );
              })}
            </div>
          ) : (
            <div
              className="space-y-1.5 p-1.5 rounded-lg border"
              style={{ background: 'var(--bg-base)', borderColor: 'var(--border-subtle)' }}
            >
              {MODE_CARDS.map((card) => {
                const Icon = card.icon;
                const active = mode === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeMode(card.id)}
                    className="w-full text-left rounded-[6px] border px-2.5 py-2 transition-colors duration-150 cursor-pointer"
                    style={
                      active
                        ? {
                            background: 'var(--mode-accent-soft)',
                            borderColor: 'var(--mode-accent-border)',
                            color: 'var(--tx-strong)',
                          }
                        : {
                            background: 'transparent',
                            borderColor: 'transparent',
                            color: 'var(--text-secondary)',
                          }
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <Icon
                          size={13.5}
                          aria-hidden="true"
                          className="shrink-0"
                          style={{ color: active ? 'var(--mode-accent-text)' : 'var(--text-muted)' }}
                        />
                        <span className="text-[11.5px] font-semibold truncate">
                          {card.kicker} · {card.title}
                        </span>
                      </span>
                      {active && (
                        <span
                          className="text-[9px] font-semibold uppercase tracking-[0.06em] shrink-0"
                          style={{ color: 'var(--mode-accent-text)' }}
                        >
                          Active
                        </span>
                      )}
                    </div>
                    <p
                      className="text-[10.5px] leading-[1.4] mt-1 m-0"
                      style={{ color: active ? 'var(--text-secondary)' : 'var(--text-muted)' }}
                    >
                      {card.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex-1 flex flex-col min-h-0">
          {topSections.map(renderSection)}
          {bottomSections.map(renderSection)}
        </div>
      </nav>
    </>
  );
}
