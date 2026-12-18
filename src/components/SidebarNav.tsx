import { useState } from 'react';
import { ChevronRight, Lock, Menu, X } from 'lucide-react';
import {
  NAV_SECTIONS,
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

  const activeLabel =
    NAV_SECTIONS.flatMap((s) => s.items).find((i) => i.key === activeView)?.label ?? 'Dashboard';

  const topSections = NAV_SECTIONS.filter((s) => !s.pinnedBottom);
  const bottomSections = NAV_SECTIONS.filter((s) => s.pinnedBottom);

  const renderSection = (section: (typeof NAV_SECTIONS)[number]) => {
    const isExpanded = expandedSections[section.key];
    return (
      <div key={section.key} className={section.pinnedBottom ? 'pt-2 mt-auto border-t border-[#1d1d24]' : 'mb-2'}>
        <button
          type="button"
          aria-expanded={isExpanded}
          onClick={() => onToggleSection(section.key)}
          className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[6px] border text-[10.5px] font-semibold uppercase tracking-[0.07em] transition-colors cursor-pointer ${
            isExpanded
              ? 'bg-[#141d32] border-[#4b5f94] text-[#f1f5f9]'
              : 'bg-[#0e1422]/90 border-[#28324d] text-[#9fb0ce] hover:border-[#3d4d75] hover:text-white'
          }`}
        >
          <span className="flex items-center gap-1.5 min-w-0 truncate">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 transition-colors ${
                isExpanded ? 'bg-[#818cf8]' : 'bg-[#475569]'
              }`}
            />
            <span className="truncate">{section.label}</span>
          </span>
          <ChevronRight
            size={13}
            className={`shrink-0 transition-transform duration-150 ${
              isExpanded ? 'rotate-90 text-[#c7d2fe]' : 'text-[#7b8ba8]'
            }`}
          />
        </button>

        {isExpanded && (
          <div className="mt-1 space-y-0.5 pl-1">
            {section.items.map((item) => {
              const isActive = activeView === item.key;
              const isLockedInAnalysis = mode === 'analysis' && item.companyOnly;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    onSelectView(item.key);
                    setMobileOpen(false);
                  }}
                  title={
                    isLockedInAnalysis
                      ? 'Company Mode primary feature — switch to Workspace to upload private filings'
                      : item.label
                  }
                  className={`btn w-full justify-between text-xs py-1.5 px-2.5 ${
                    isActive
                      ? 'bg-[#16161e] border-white/40 text-white act'
                      : isLockedInAnalysis
                        ? 'bg-transparent border-transparent text-[#646472] hover:text-[#9d9da8]'
                        : 'bg-transparent border-transparent text-[#a3a3af] hover:text-white'
                  }`}
                >
                  <span className="truncate">{item.label}</span>
                  {isLockedInAnalysis && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-[#787886] shrink-0">
                      <Lock size={10} />
                    </span>
                  )}
                  {item.key === 'watchlist' && watchlistCount > 0 && (
                    <span className="num text-[10px] text-[#d4d4dc] shrink-0">{watchlistCount}</span>
                  )}
                  {mode === 'analysis' && item.analysisPrimary && !isActive && (
                    <span className="text-[9.5px] uppercase tracking-wider text-[#9fb0ce] shrink-0">
                      Web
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
      {/* Mobile Compact Mode + Drawer Trigger Bar */}
      <div className="md:hidden border-b border-[#1d1d24] bg-[#07070a] px-3 py-2 flex items-center justify-between gap-2">
        <div className="seg" role="group" aria-label="Workspace mode">
          <button
            type="button"
            className={`btn text-[11px] py-1 px-2.5 ${mode === 'company' ? 'pri' : ''}`}
            onClick={() => onChangeMode('company')}
          >
            Workspace
          </button>
          <button
            type="button"
            className={`btn text-[11px] py-1 px-2.5 ${mode === 'analysis' ? 'pri' : ''}`}
            onClick={() => onChangeMode('analysis')}
          >
            Analysis
          </button>
        </div>

        <button
          type="button"
          className="btn text-xs py-1 px-2.5"
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((v) => !v)}
        >
          {mobileOpen ? <X size={14} /> : <Menu size={14} />}
          <span className="truncate max-w-[145px]">{activeLabel}</span>
        </button>
      </div>

      {/* Desktop Left Sidebar + Mobile Expandable Drawer */}
      <nav
        aria-label="Terminal sections"
        className={`${
          mobileOpen ? 'flex' : 'hidden'
        } md:flex flex-col border-b md:border-b-0 md:border-r border-[#1d1d24] bg-[#07070a] px-2.5 py-2.5 md:overflow-y-auto shrink-0 min-h-0`}
      >
        {/* Dual-Mode Switcher */}
        <div className="mb-3 pb-2.5 border-b border-[#1d1d24]">
          <div className="text-[10px] uppercase tracking-[0.08em] text-[#7c7c88] font-semibold mb-1.5 px-0.5">
            Operating Mode
          </div>
          <div className="grid grid-cols-2 gap-1 bg-[#0b0b10] p-1 rounded-[6px] border border-[#22222b]" role="group" aria-label="Operating mode switcher">
            <button
              type="button"
              onClick={() => onChangeMode('company')}
              className={`rounded-[4px] py-1 px-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                mode === 'company'
                  ? 'bg-white text-[#050507]'
                  : 'bg-transparent text-[#9d9da8] hover:text-white'
              }`}
            >
              Workspace
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('analysis')}
              className={`rounded-[4px] py-1 px-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                mode === 'analysis'
                  ? 'bg-white text-[#050507]'
                  : 'bg-transparent text-[#9d9da8] hover:text-white'
              }`}
            >
              Analysis
            </button>
          </div>
          <div className="text-[10.5px] text-[#8e8e9a] mt-1.5 px-0.5 leading-snug">
            {mode === 'company'
              ? 'Mode 1 · Private filings, Excel & Power BI hub'
              : 'Mode 2 · Public SEC & NSE/BSE equity research'}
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
