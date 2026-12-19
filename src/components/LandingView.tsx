import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  Compass,
  Scale,
  Search,
  TrendingUp,
} from 'lucide-react';
import type { AppMode } from '../navigation.ts';
import {
  ANALYST_CAPABILITIES,
  COMPANY_CAPABILITIES,
  CapabilityPreviewModal,
  type CapabilityDef,
} from './CapabilityPreviewModal.tsx';
import { LandingPreviewCard } from './LandingPreviewCard.tsx';
import { TeamDealRoomModal, type DealRoomConfig } from './TeamDealRoomModal.tsx';
import {
  PREVIEW_SECURITIES,
  TICKER_TAPE_ITEMS,
  type PreviewMarket,
} from './landingPreviewMath.ts';

interface LandingViewProps {
  onEnterWorkspace: (plan: 'trial' | 'pro' | 'team') => void;
  onEnterTeamDealRoom?: (config: DealRoomConfig) => void;
  onLaunchMode?: (mode: AppMode, initialTicker?: string) => void;
  onStartTour?: () => void;
  onSignIn: () => void;
  userEmail: string | null;
  authBusy: boolean;
}

const QUICK_TICKERS = ['RELIANCE.NS', 'TCS.NS', 'AAPL', 'NVDA'];

const HERO_IMG_URL = '/src/assets/images/hero_financial_architecture_1797624133327.jpg';
const TEAMS_IMG_URL = '/src/assets/images/teams_boardroom_editorial_1797624140523.jpg';

export function LandingView({
  onEnterWorkspace,
  onEnterTeamDealRoom,
  onLaunchMode,
  onStartTour,
  onSignIn,
  userEmail,
  authBusy,
}: LandingViewProps) {
  const [market, setMarket] = useState<PreviewMarket>('IN');
  const [selectedTicker, setSelectedTicker] = useState<string>('RELIANCE.NS');
  const [jumpInput, setJumpInput] = useState<string>('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [teamsImgFailed, setTeamsImgFailed] = useState(false);
  const [selectedCapability, setSelectedCapability] = useState<CapabilityDef | null>(null);
  const [dealRoomModalOpen, setDealRoomModalOpen] = useState(false);

  const activeSecurity =
    PREVIEW_SECURITIES.find((s) => s.ticker === selectedTicker) ??
    PREVIEW_SECURITIES.find((s) => s.market === market) ??
    PREVIEW_SECURITIES[0];

  const handleSelectMarket = (nextMarket: PreviewMarket) => {
    setMarket(nextMarket);
    const matching = PREVIEW_SECURITIES.find((s) => s.market === nextMarket);
    if (matching) {
      setSelectedTicker(matching.ticker);
    }
  };

  const handleSelectTicker = (rawTicker: string) => {
    const clean = rawTicker.trim().toUpperCase();
    const match = PREVIEW_SECURITIES.find(
      (s) => s.ticker === clean || s.ticker.startsWith(clean),
    );
    if (match) {
      setMarket(match.market);
      setSelectedTicker(match.ticker);
    }
  };

  const handleLaunchMode = (mode: AppMode, ticker?: string) => {
    if (onLaunchMode) {
      onLaunchMode(mode, ticker);
    } else {
      onEnterWorkspace('pro');
    }
  };

  const handleJumpSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = jumpInput.trim().toUpperCase();
    if (!q) return;
    const previewMatch = PREVIEW_SECURITIES.find(
      (s) => s.ticker === q || s.ticker.replace('.NS', '') === q,
    );
    if (previewMatch) {
      setMarket(previewMatch.market);
      setSelectedTicker(previewMatch.ticker);
      setJumpInput('');
      return;
    }
    handleLaunchMode('analysis', q);
  };

  return (
    <div className="min-h-screen bg-[var(--bg-base)] text-[var(--text-primary)] selection:bg-[#6366f1]/25 selection:text-white">
      {/* Sticky Top Navigation Bar */}
      <header className="sticky top-0 z-40 h-[60px] border-b border-[var(--border-subtle)] bg-[var(--bg-base)]/88 backdrop-blur-md">
        <div className="max-w-[1280px] mx-auto h-full px-6 flex items-center justify-between gap-6">
          {/* Left: Geometric Mark + Wordmark + institutional divider */}
          <a
            href="#platform"
            className="flex items-center gap-2.5 min-w-0 whitespace-nowrap shrink-0 no-underline"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
              <rect x="2" y="2" width="20" height="20" rx="5" fill="rgba(99,102,241,0.14)" stroke="rgba(99,102,241,0.38)" strokeWidth="1.25" />
              <path d="M7 15.5L10.5 11.5L13.5 13.5L17 8.5" stroke="#818CF8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="17" cy="8.5" r="1.4" fill="#10B981" />
            </svg>
            <span className="font-editorial text-[21px] font-semibold text-[#F3F4F6] tracking-[-0.025em]">
              Finlytics
            </span>
            <span
              aria-hidden="true"
              className="hidden sm:block h-4 w-px bg-white/[0.12] shrink-0 ml-1"
            />
            <span className="hidden sm:inline text-xs text-[var(--text-secondary)] tracking-[0.01em] truncate">
              Institutional Research &amp; Modelling
            </span>
          </a>

          {/* Center: Smooth-scroll links */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-7 text-[13px] font-medium text-[var(--text-secondary)]"
          >
            <a
              href="#platform"
              className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 py-1 border-b border-transparent hover:border-[var(--border-strong)] no-underline text-inherit"
            >
              Platform
            </a>
            <a
              href="#capabilities"
              className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 py-1 border-b border-transparent hover:border-[var(--border-strong)] no-underline text-inherit"
            >
              Capabilities
            </a>
            <a
              href="#plans"
              className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 py-1 border-b border-transparent hover:border-[var(--border-strong)] no-underline text-inherit"
            >
              Plans
            </a>
            <a
              href="#teams"
              className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 py-1 border-b border-transparent hover:border-[var(--border-strong)] no-underline text-inherit"
            >
              For Teams
            </a>
          </nav>

          {/* Right: Auth + Launch CTA */}
          <div className="flex items-center gap-2.5 shrink-0">
            {userEmail ? (
              <button
                type="button"
                onClick={() => onEnterWorkspace('pro')}
                title={`Signed in as ${userEmail}`}
                className="px-4 py-2 rounded-[6px] bg-[var(--text-primary)] text-[var(--bg-base)] text-xs font-semibold hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer border-0"
              >
                Open Terminal
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={authBusy}
                  className="hidden sm:inline-flex items-center px-3.5 py-2 rounded-[6px] border border-[var(--border-strong)] bg-transparent text-[var(--text-primary)] text-xs font-medium hover:bg-[var(--bg-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {authBusy ? 'Signing in…' : 'Sign in with Google'}
                </button>
                <button
                  type="button"
                  onClick={() => onEnterWorkspace('pro')}
                  className="px-4 py-2 rounded-[6px] bg-[var(--text-primary)] text-[var(--bg-base)] text-xs font-semibold hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer border-0"
                >
                  Launch Terminal
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Section 1: Hero + Interactive Terminal Preview */}
      <section
        id="platform"
        className="scroll-mt-20 relative overflow-hidden border-b border-white/[0.08]"
      >
        {/* Subtle Desaturated Institutional Architectural Background */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none bg-gradient-to-br from-[#0b0b0d] via-[#050506] to-[#050506]"
        >
          {!heroImgFailed && (
            <img
              src={HERO_IMG_URL}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="w-full h-full object-cover object-right opacity-[0.28] grayscale-[45%]"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[var(--bg-base)] via-[var(--bg-base)]/90 to-[var(--bg-base)]/60" />
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--bg-base)] via-transparent to-[var(--bg-base)]/50" />
          <div className="absolute inset-0 hero-dot-grid opacity-70" />
        </div>

        {/* Market Switcher + Quick Jump + Pause-on-Hover Ticker Tape */}
        <div className="relative z-10 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 backdrop-blur-sm">
          <div className="max-w-[1280px] mx-auto px-6 py-2.5 flex flex-col lg:flex-row lg:items-center gap-3 lg:gap-5">
            {/* Market Switcher */}
            <div className="flex items-center gap-3 shrink-0 flex-wrap">
              <div
                role="group"
                aria-label="Market switcher"
                className="inline-flex rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-base)] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => handleSelectMarket('IN')}
                  className={`px-3 py-1 rounded-[4px] text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    market === 'IN'
                      ? 'bg-[var(--text-primary)] text-[var(--bg-base)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  India NSE/BSE
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectMarket('US')}
                  className={`px-3 py-1 rounded-[4px] text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    market === 'US'
                      ? 'bg-[var(--text-primary)] text-[var(--bg-base)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  US NYSE/NASDAQ
                </button>
              </div>

              {/* Quick Ticker Jump Input */}
              <form onSubmit={handleJumpSubmit} className="flex items-center gap-1.5">
                <div className="relative">
                  <Search
                    size={12}
                    aria-hidden="true"
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
                  />
                  <input
                    type="text"
                    value={jumpInput}
                    onChange={(e) => setJumpInput(e.target.value)}
                    placeholder="Jump ticker…"
                    aria-label="Quick ticker jump"
                    className="w-[138px] pl-7 pr-2.5 py-1 rounded-[6px] bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#6366f1]"
                  />
                </div>
                <div className="hidden xl:flex items-center gap-1">
                  {QUICK_TICKERS.map((tk) => (
                    <button
                      key={tk}
                      type="button"
                      onClick={() => handleSelectTicker(tk)}
                      className={`num px-2 py-1 rounded-[4px] text-[11px] cursor-pointer transition-colors border ${
                        selectedTicker === tk
                          ? 'border-[#6366f1]/45 text-[var(--text-primary)] bg-[#6366f1]/12'
                          : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {tk.replace('.NS', '')}
                    </button>
                  ))}
                </div>
              </form>
            </div>

            {/* Continuous Right-to-Left Ticker Marquee (Pause on Hover) */}
            <div className="flex items-center gap-3 min-w-0 flex-1 border-l border-[var(--border-subtle)] pl-2">
              <div className="finlytics-marquee-viewport flex-1 min-w-0 overflow-hidden mx-3">
                <div className="finlytics-marquee-track flex items-center gap-6 pr-6">
                  {[0, 1].flatMap((dup) =>
                    TICKER_TAPE_ITEMS.map((item) => (
                      <button
                        key={`${dup}-${item.ticker}`}
                        type="button"
                        aria-hidden={dup === 1 ? true : undefined}
                        tabIndex={dup === 1 ? -1 : undefined}
                        onClick={() => handleSelectTicker(item.ticker)}
                        className="shrink-0 inline-flex items-center gap-2 text-xs whitespace-nowrap bg-transparent border-0 p-0 cursor-pointer hover:opacity-100 opacity-85 transition-opacity"
                      >
                        <span className="num font-medium text-[var(--text-primary)]">{item.ticker}</span>
                        <span className="num text-[var(--text-secondary)]">{item.price}</span>
                        <span
                          className="num"
                          style={{ color: item.up ? 'var(--sem-pos)' : 'var(--sem-neg)' }}
                        >
                          {item.delta}
                        </span>
                      </button>
                    )),
                  )}
                </div>
              </div>
              <span className="hidden sm:inline text-[11px] text-[var(--text-muted)] whitespace-nowrap shrink-0">
                Delayed / Simulated Feed
              </span>
            </div>
          </div>
        </div>

        {/* Hero Two-Column Split */}
        <div className="relative z-10 max-w-[1280px] mx-auto px-6 py-14 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            {/* Left Editorial Column */}
            <div className="lg:col-span-6 flex flex-col justify-between py-1">
              <div>
                <p className="num text-[11px] font-medium tracking-[0.14em] uppercase text-[var(--text-secondary)] mb-5">
                  Equity Research · Financial Modelling · Cross-Border Comps
                </p>

                <h1 className="font-editorial text-[clamp(2.45rem,4.5vw,3.95rem)] leading-[1.07] tracking-[-0.025em] font-medium text-[var(--text-primary)] text-balance">
                  Audited filings in. Banker-grade models out.
                </h1>

                <p className="text-[15.5px] leading-[1.7] text-[var(--text-secondary)] max-w-[54ch] mt-6">
                  Retrieve up to 10+ years of Ind AS and US GAAP financial statements directly from live filings or annual reports. Edit schedules with live formula integrity, benchmark cross-border sector peers in INR or USD, and export Excel models, Power BI datasets, and research PDFs.
                </p>

                {/* Two Clear Mode Entry CTAs */}
                <div className="mt-8 flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleLaunchMode('company')}
                    className="btn-shimmer btn-magnetic-arrow inline-flex items-center justify-center gap-2 px-5 py-3 rounded-[6px] bg-[#6366f1] text-white text-sm font-semibold hover:bg-[#4f46e5] transition-colors cursor-pointer whitespace-nowrap border-0"
                  >
                    <Building2 size={15} aria-hidden="true" />
                    Mode 1: Company Studio
                    <ArrowRight size={14} aria-hidden="true" className="btn-arrow" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLaunchMode('analysis', activeSecurity.ticker)}
                    className="btn-tactile-press btn-magnetic-arrow inline-flex items-center justify-center gap-2 px-5 py-3 rounded-[6px] bg-[var(--bg-elevated)] border border-[#10b981]/35 text-[var(--text-primary)] text-sm font-semibold hover:bg-[var(--bg-hover)] hover:border-[#10b981]/60 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <TrendingUp size={15} aria-hidden="true" style={{ color: 'var(--sem-pos)' }} />
                    Mode 2: Analyst Forecast
                  </button>
                  {onStartTour && (
                    <button
                      type="button"
                      onClick={onStartTour}
                      className="btn-magnetic-arrow inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-transparent border-0 cursor-pointer whitespace-nowrap"
                    >
                      <Compass size={14} aria-hidden="true" />
                      Take a 60s Tour
                      <span className="btn-arrow">→</span>
                    </button>
                  )}
                </div>

                {/* Direct Google Sign-in Option */}
                <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--text-secondary)]">
                  {userEmail ? (
                    <span>
                      Signed in as <strong className="text-[var(--text-primary)] font-medium">{userEmail}</strong>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={onSignIn}
                      disabled={authBusy}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] hover:text-white underline underline-offset-4 decoration-[var(--border-strong)] hover:decoration-white transition-colors bg-transparent border-0 p-0 cursor-pointer disabled:opacity-50"
                    >
                      {authBusy ? 'Signing in with Google…' : 'Sign in with Google'}
                    </button>
                  )}
                  <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                  <span>Private Cloud SQL workspace &amp; saved audit trails</span>
                </div>
              </div>

              {/* Clean Institutional Standards Strip */}
              <div className="mt-12 pt-6 border-t border-[var(--border-subtle)] grid grid-cols-3 gap-6">
                <div>
                  <div className="num text-lg font-semibold text-[var(--text-primary)]">10Y+</div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">Historical filings depth</div>
                </div>
                <div>
                  <div className="num text-lg font-semibold text-[var(--text-primary)]">Ind AS &amp; GAAP</div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">India &amp; US standards</div>
                </div>
                <div>
                  <div className="num text-lg font-semibold text-[var(--text-primary)]">3 Formats</div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">Excel, Power BI, PDF</div>
                </div>
              </div>
            </div>

            {/* Right Interactive Terminal Preview Card with restrained atmospheric glow */}
            <div className="lg:col-span-6 relative">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-6 rounded-full opacity-60 blur-3xl"
                style={{
                  background:
                    'radial-gradient(closest-side, rgba(99, 102, 241, 0.14), rgba(16, 185, 129, 0.06) 55%, transparent 100%)',
                }}
              />
              <div className="relative h-full">
                <LandingPreviewCard
                  security={activeSecurity}
                  onOpenSecurityInTerminal={(ticker) => handleLaunchMode('analysis', ticker)}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Who It's Built For — Split Capabilities with Interactive Preview Modals */}
      <section
        id="capabilities"
        className="scroll-mt-20 border-b border-[var(--border-subtle)] bg-[var(--bg-base)]"
      >
        <div className="max-w-[1280px] mx-auto px-6 py-24 lg:py-28">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-12">
            <div className="max-w-2xl">
              <p className="num text-[11px] font-medium tracking-[0.14em] uppercase text-[#818cf8] mb-3">
                Who It&apos;s Built For · Platform Capabilities
              </p>
              <h2 className="font-editorial text-[clamp(1.85rem,3vw,2.65rem)] leading-[1.12] font-medium text-[var(--text-primary)] text-balance">
                Two dedicated workflows on one reconciled financial ledger.
              </h2>
            </div>
            <p className="text-sm text-[var(--text-secondary)] max-w-[44ch] leading-relaxed">
              Select any capability below to launch a live interactive preview before entering the terminal.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Column 1: For Your Own Company */}
            <div className="space-y-4">
              <div className="pb-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Building2 size={17} aria-hidden="true" className="text-[#818cf8]" />
                  <div>
                    <h3 className="text-[15px] font-semibold text-[var(--text-primary)] m-0">
                      For Your Own Company
                    </h3>
                    <div className="text-xs text-[var(--text-secondary)]">
                      Mode 1 · Company Studio
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleLaunchMode('company')}
                  className="text-xs font-medium text-[#818cf8] hover:text-[var(--text-primary)] transition-colors bg-transparent border-0 p-0 cursor-pointer whitespace-nowrap"
                >
                  Launch Mode 1 →
                </button>
              </div>

              <div className="space-y-3">
                {COMPANY_CAPABILITIES.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedCapability(item)}
                      className="group w-full text-left p-5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[#6366f1]/45 hover:bg-[var(--bg-elevated)] transition-all duration-150 cursor-pointer flex items-start gap-4"
                    >
                      <div className="p-2.5 rounded-[6px] bg-[var(--bg-base)] border border-[var(--border-subtle)] text-[#818cf8] shrink-0 mt-0.5">
                        <Icon size={17} aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-[15px] font-semibold text-[var(--text-primary)]">
                            {item.title}
                          </span>
                          <span className="num text-[11px] text-[var(--text-muted)] shrink-0">
                            {item.code}
                          </span>
                        </div>
                        <p className="text-[13px] leading-[1.6] text-[var(--text-secondary)] mt-1.5 mb-2.5">
                          {item.desc}
                        </p>
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#818cf8] group-hover:text-[var(--text-primary)] transition-colors">
                          {item.previewHint}
                          <ArrowRight size={12} aria-hidden="true" />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Column 2: For Analysts & Investors */}
            <div className="space-y-4">
              <div className="pb-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <TrendingUp size={17} aria-hidden="true" className="text-[#34d399]" />
                  <div>
                    <h3 className="text-[15px] font-semibold text-[var(--text-primary)] m-0">
                      For Analysts &amp; Investors
                    </h3>
                    <div className="text-xs text-[var(--text-secondary)]">
                      Mode 2 · Analyst Forecast
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleLaunchMode('analysis', activeSecurity.ticker)}
                  className="text-xs font-medium text-[#34d399] hover:text-[var(--text-primary)] transition-colors bg-transparent border-0 p-0 cursor-pointer whitespace-nowrap"
                >
                  Launch Mode 2 →
                </button>
              </div>

              <div className="space-y-3">
                {ANALYST_CAPABILITIES.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedCapability(item)}
                      className="group w-full text-left p-5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[#10b981]/45 hover:bg-[var(--bg-elevated)] transition-all duration-150 cursor-pointer flex items-start gap-4"
                    >
                      <div className="p-2.5 rounded-[6px] bg-[var(--bg-base)] border border-[var(--border-subtle)] text-[#34d399] shrink-0 mt-0.5">
                        <Icon size={17} aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-[15px] font-semibold text-[var(--text-primary)]">
                            {item.title}
                          </span>
                          <span className="num text-[11px] text-[var(--text-muted)] shrink-0">
                            {item.code}
                          </span>
                        </div>
                        <p className="text-[13px] leading-[1.6] text-[var(--text-secondary)] mt-1.5 mb-2.5">
                          {item.desc}
                        </p>
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#34d399] group-hover:text-[var(--text-primary)] transition-colors">
                          {item.previewHint}
                          <ArrowRight size={12} aria-hidden="true" />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Plans (2-col Main Row + Dedicated Full-Width For Teams Banner) */}
      <section
        id="plans"
        className="scroll-mt-20 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/50"
      >
        <div className="max-w-[1280px] mx-auto px-6 py-24 lg:py-28">
          <div className="max-w-2xl mb-12">
            <p className="num text-[11px] font-medium tracking-[0.14em] uppercase text-[#818cf8] mb-3">
              Access &amp; Licensing
            </p>
            <h2 className="font-editorial text-[clamp(1.85rem,3vw,2.65rem)] leading-[1.12] font-medium text-[var(--text-primary)]">
              Plans
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mt-3 leading-relaxed">
              Start immediately with full terminal benchmarks, or scale into private team deal rooms backed by Cloud SQL persistence.
            </p>
          </div>

          {/* Main Row: 2-Column Side-by-Side (Trial & Pro) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Trial Card */}
            <div className="p-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex flex-col justify-between gap-8">
              <div>
                <div className="text-xs font-medium text-[var(--text-secondary)] mb-2">
                  Individual Evaluation · 7 Days
                </div>
                <h3 className="font-editorial text-3xl font-medium text-[var(--text-primary)]">Trial</h3>
                <p className="text-sm text-[var(--text-secondary)] mt-3 leading-relaxed max-w-[46ch]">
                  Explore the complete modelling workspace with illustrative Indian benchmarks, interactive three-statement schedules, and core DCF outputs.
                </p>

                <ul className="mt-6 pt-6 border-t border-[var(--border-subtle)] space-y-2.5 text-[13.5px] text-[var(--text-secondary)] list-none p-0 m-0">
                  {[
                    'Single private workspace (7-day evaluation)',
                    'Full three-statement & ratio terminal preview',
                    'Illustrative Ind AS benchmark companies',
                    'Interactive DCF sensitivity & forecast drivers',
                  ].map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5">
                      <Check size={15} aria-hidden="true" className="text-[var(--text-muted)] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => onEnterWorkspace('trial')}
                className="w-full py-3 px-5 rounded-[6px] border border-[var(--border-strong)] bg-transparent text-[var(--text-primary)] text-sm font-semibold hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              >
                Open terminal
              </button>
            </div>

            {/* Pro Card — Recommended */}
            <div className="p-8 rounded-lg bg-[var(--bg-elevated)] border border-[#6366f1]/45 flex flex-col justify-between gap-8">
              <div>
                <div className="flex items-center justify-between gap-3 mb-2">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    Analysts &amp; Associates
                  </span>
                  <span className="text-xs font-medium text-[#818cf8]">
                    Recommended
                  </span>
                </div>
                <h3 className="font-editorial text-3xl font-medium text-[var(--text-primary)]">Pro</h3>
                <p className="text-sm text-[var(--text-secondary)] mt-3 leading-relaxed max-w-[46ch]">
                  Designed for equity analysts, associates, and independent researchers covering both NSE/BSE and NYSE/NASDAQ equities across extended cycles.
                </p>

                <ul className="mt-6 pt-6 border-t border-[var(--border-subtle)] space-y-2.5 text-[13.5px] text-[var(--text-primary)] list-none p-0 m-0">
                  {[
                    'Unlimited India & US listed equities',
                    'Custom 10Y+ historical timelines & filings library',
                    'Automated cross-border sector peer ingestion',
                    'Live Excel, Power BI star schema & PDF research exports',
                  ].map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5">
                      <Check size={15} aria-hidden="true" className="text-[#34d399] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => onEnterWorkspace('pro')}
                className="w-full py-3 px-5 rounded-[6px] bg-[var(--text-primary)] text-[var(--bg-base)] text-sm font-semibold hover:bg-white transition-colors cursor-pointer border-0"
              >
                Launch Pro workspace
              </button>
            </div>
          </div>

          {/* Dedicated Full-Width Banner — For Teams & Research Desks */}
          <div
            id="teams"
            className="scroll-mt-20 mt-8 relative overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)]"
          >
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none bg-gradient-to-r from-[var(--bg-base)] via-[var(--bg-surface)] to-[var(--bg-elevated)]"
            >
              {!teamsImgFailed && (
                <img
                  src={TEAMS_IMG_URL}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setTeamsImgFailed(true)}
                  className="w-full h-full object-cover object-center opacity-[0.26] grayscale-[35%]"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-r from-[var(--bg-base)]/95 via-[var(--bg-base)]/85 to-[var(--bg-base)]/65" />
            </div>

            <div className="relative z-10 p-8 lg:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
              <div className="max-w-2xl">
                <div className="flex items-center gap-2 num text-[11px] font-medium tracking-[0.12em] uppercase text-[#818cf8] mb-3">
                  <Scale size={14} aria-hidden="true" />
                  For Teams &amp; Research Desks
                </div>
                <h3 className="font-editorial text-[clamp(1.65rem,2.6vw,2.25rem)] leading-[1.15] font-medium text-[var(--text-primary)]">
                  Collaborative deal rooms with institutional governance.
                </h3>
                <p className="text-sm text-[var(--text-secondary)] mt-3 leading-relaxed max-w-[60ch]">
                  Coordinate equity coverage and M&amp;A diligence across shared Cloud SQL workspaces with full provenance, reviewer sign-off workflows, and immutable export logs.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-3 mt-6 text-xs text-[var(--text-primary)]">
                  {[
                    'Shared Cloud SQL workspaces',
                    'Cell-level analyst annotations',
                    'Export & formula audit logs',
                    'Private confidential deal rooms',
                  ].map((item) => (
                    <div key={item} className="flex items-center gap-2">
                      <Check size={14} aria-hidden="true" className="text-[#34d399] shrink-0" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="shrink-0">
                <button
                  type="button"
                  onClick={() => setDealRoomModalOpen(true)}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-[6px] bg-[var(--text-primary)] text-[var(--bg-base)] text-sm font-semibold hover:bg-white transition-colors cursor-pointer whitespace-nowrap border-0"
                >
                  Enter Team workspace
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Minimal Institutional Footer */}
      <footer className="bg-[var(--bg-base)] border-t border-[var(--border-subtle)]">
        <div className="max-w-[1280px] mx-auto px-6 py-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-3">
              <span className="font-editorial text-lg font-semibold text-[var(--text-primary)]">
                Finlytics
              </span>
              <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
              <span className="text-xs text-[var(--text-muted)]">
                Ind AS &amp; US GAAP Financial Research Terminal
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed m-0">
              Preview market figures and simulated quotes are strictly illustrative and provided for educational modelling purposes only. Nothing on this platform constitutes investment advice or a solicitation to buy or sell any security.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs text-[var(--text-secondary)] shrink-0">
            <a href="#platform" className="hover:text-[var(--text-primary)] transition-colors no-underline text-inherit">
              Platform
            </a>
            <a href="#capabilities" className="hover:text-[var(--text-primary)] transition-colors no-underline text-inherit">
              Capabilities
            </a>
            <a href="#plans" className="hover:text-[var(--text-primary)] transition-colors no-underline text-inherit">
              Plans
            </a>
            <a href="#teams" className="hover:text-[var(--text-primary)] transition-colors no-underline text-inherit">
              For Teams
            </a>
            <span className="text-[var(--text-muted)]">© {new Date().getFullYear()} Finlytics</span>
          </div>
        </div>
      </footer>

      <CapabilityPreviewModal
        capability={selectedCapability}
        onClose={() => setSelectedCapability(null)}
        onLaunch={(nextMode) => handleLaunchMode(nextMode, nextMode === 'analysis' ? activeSecurity.ticker : undefined)}
      />

      <TeamDealRoomModal
        open={dealRoomModalOpen}
        onClose={() => setDealRoomModalOpen(false)}
        onCreate={(config) => {
          setDealRoomModalOpen(false);
          if (onEnterTeamDealRoom) {
            onEnterTeamDealRoom(config);
          } else {
            onEnterWorkspace('team');
          }
        }}
      />
    </div>
  );
}
