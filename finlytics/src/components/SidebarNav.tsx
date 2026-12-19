import { useState } from 'react';
import { Building2, ChevronRight, Menu, TrendingUp, X } from 'lucide-react';
import {
  getNavSectionsForMode,
  type AppMode,
  type NavKey,
  type SectionKey,
} from '../navigation.ts';

interface SidebarNavProps {
  mode: AppMode;
  onChangeMode: (nextMode: AppMode) => void;
  activeView: NavKey;
  onSelectView: (key: NavKey) => void;
  expandedSections: Record<SectionKey, boolean>;
  onToggleSection: (section: SectionKey) => void;
  watchlistCount: number;
}

const MODE_CARDS: Array<{
  id: AppMode;
  kicker: string;
  title: string;
  desc: string;
  icon: typeof Building2;
  activeSurface: string;
  activeIcon: string;
}> = [
  {
    id: 'company',
    kicker: 'Mode 1',
    title: 'Company Studio',
    desc: 'Private reports, PDF/Excel uploads, CFO commands & audit ties.',
    icon: Building2,
    activeSurface: 'bg-[#171B27] border-[#6366F1]/55 text-[#F8FAFC]',
    activeIcon: 'text-[#818CF8]',
  },
  {
    id: 'analysis',
    kicker: 'Mode 2',
    title: 'Analyst Forecast',
    desc: 'Public markets, DCF valuation, peer comps & AI outlook.',
    icon: TrendingUp,
    activeSurface: 'bg-[#131C1B] border-[#10B981]/50 text-[#F8FAFC]',
    activeIcon: 'text-[#34D399]',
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
}: SidebarNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleSections = getNavSectionsForMode(mode);
  const activeLabel =
    visibleSections.flatMap((s) => s.items).find((i) => i.key === activeView)?.label ?? 'Dashboard';

  const topSections = visibleSections.filter((s) => !s.pinnedBottom);
  const bottomSections = visibleSections.filter((s) => s.pinnedBottom);

  const expandedHeaderClass =
    mode === 'company'
      ? 'bg-[#161A26] border-[#6366F1]/30 text-[#F8FAFC]'
      : 'bg-[#121B1A] border-[#10B981]/30 text-[#F8FAFC]';

  const renderSection = (section: (typeof visibleSections)[number]) => {
    const isExpanded = expandedSections[section.key];
    return (
      <div
        key={section.key}
        className={section.pinnedBottom ? 'pt-2.5 mt-auto border-t border-white/[0.07]' : 'mb-2.5'}
      >
        <button
          type="button"
          aria-expanded={isExpanded}
          onClick={() => onToggleSection(section.key)}
          className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[6px] border text-[10.5px] font-semibold uppercase tracking-[0.07em] transition-colors duration-150 cursor-pointer ${
            isExpanded
              ? expandedHeaderClass
              : 'bg-[#131720] border-white/[0.06] text-[#94A3B8] hover:border-white/[0.15] hover:text-[#F8FAFC]'
          }`}
        >
          <span className="truncate">{section.label}</span>
          <ChevronRight
            size={13}
            className={`shrink-0 transition-transform duration-150 ${
              isExpanded ? 'rotate-90 text-[#F8FAFC]' : 'text-[#64748B]'
            }`}
          />
        </button>

        {isExpanded && (
          <div className="mt-1 space-y-0.5 pl-0.5">
            {section.items.map((item) => {
              const isActive = activeView === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    onSelectView(item.key);
                    setMobileOpen(false);
                  }}
                  title={item.label}
                  className={`btn w-full justify-between text-xs py-1.5 px-2.5 ${
                    isActive
                      ? 'bg-[#191E2A] border-white/[0.2] text-[#F8FAFC] act'
                      : 'bg-transparent border-transparent text-[#94A3B8] hover:text-[#F8FAFC]'
                  }`}
                >
                  <span className="truncate">{item.label}</span>
                  {item.key === 'watchlist' && watchlistCount > 0 && (
                    <span className="num text-[10px] text-[#CBD5E1] shrink-0">{watchlistCount}</span>
                  )}
                  {mode === 'analysis' && item.analysisPrimary && !isActive && (
                    <span className="text-[9.5px] uppercase tracking-wider text-[#34D399] shrink-0">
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
      <div className="md:hidden border-b border-white/[0.07] bg-[#11141B] px-3.5 py-2.5 flex flex-col gap-2">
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
                className={`text-left rounded-[6px] border p-2.5 transition-colors duration-150 cursor-pointer ${
                  active
                    ? card.activeSurface
                    : 'bg-[#151922] border-white/[0.07] text-[#94A3B8]'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <Icon
                    size={13}
                    aria-hidden="true"
                    className={active ? card.activeIcon : 'text-[#64748B]'}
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

      {/* Desktop Sidebar with Prominent Two-Card Operating Mode Switch Box */}
      <nav
        aria-label="Terminal sections"
        className={`${
          mobileOpen ? 'flex' : 'hidden'
        } md:flex flex-col border-b md:border-b-0 md:border-r border-white/[0.07] bg-[#11141B] px-3.5 py-3.5 md:overflow-y-auto shrink-0 min-h-0`}
      >
        {/* Prominent Large Two-Card Operating Mode Switch Box */}
        <div
          className="hidden md:block mb-4 pb-3.5 border-b border-white/[0.07]"
          role="group"
          aria-label="Operating mode switcher"
        >
          <div className="flex items-center justify-between px-0.5 mb-2">
            <span className="text-[10px] uppercase tracking-[0.1em] text-[#7D8BA1] font-semibold">
              Operating Mode
            </span>
          </div>

          <div className="space-y-2 p-1.5 rounded-lg bg-[#0C0E12]/60 border border-white/[0.07]">
            {MODE_CARDS.map((card) => {
              const Icon = card.icon;
              const active = mode === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeMode(card.id)}
                  className={`w-full text-left rounded-[6px] border px-3 py-2.5 transition-all duration-150 cursor-pointer ${
                    active
                      ? card.activeSurface
                      : 'bg-transparent border-transparent text-[#94A3B8] hover:bg-white/[0.03] hover:border-white/[0.08] hover:text-[#F1F5F9]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <Icon
                        size={14}
                        aria-hidden="true"
                        className={`shrink-0 ${active ? card.activeIcon : 'text-[#64748B]'}`}
                      />
                      <span className="text-[12px] font-semibold truncate">
                        {card.kicker} · {card.title}
                      </span>
                    </span>
                    {active && (
                      <span className="text-[9.5px] font-medium uppercase tracking-[0.06em] text-[#F8FAFC] opacity-80 shrink-0">
                        Active
                      </span>
                    )}
                  </div>
                  <p
                    className={`text-[11px] leading-[1.45] mt-1.5 m-0 ${
                      active ? 'text-[#CBD5E1]' : 'text-[#6E7D94]'
                    }`}
                  >
                    {card.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 flex flex-col min-h-0">
          {topSections.map(renderSection)}
          {bottomSections.map(renderSection)}
        </div>
      </nav>
    </>
  );
}
