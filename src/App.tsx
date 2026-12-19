import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, FileSpreadsheet, Keyboard, Rows3, Search, ShieldAlert, Upload } from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  SCENARIO_LABELS,
  SCENARIO_PRESETS,
  buildForecast,
  computeDcf,
  getCurrencySymbol,
  getSeries,
} from './finance/engine.ts';
import { DEMO_COMPANIES } from './finance/demoData.ts';
import {
  FLAGSHIP_COMPANIES,
  FLAGSHIP_DEFAULT_WATCHLIST_IDS,
  isDummyDemoCompany,
} from './data/flagshipMarkets.ts';
import { useMarketEngine } from './utils/marketEngine.ts';
import {
  POWER_BI_DAX_GUIDE,
  buildCsvSummary,
  buildExcelModelBytes,
  buildExecutiveSummaryMarkdown,
  buildPowerBiWorkbookBytes,
  triggerBrowserDownload,
} from './finance/exports.ts';
import { buildEquityResearchPdfBytes } from './finance/pdfReport.ts';
import type {
  Assumptions,
  CompanyProfile,
  FinancialInputs,
  InputSeriesKey,
  ScenarioKey,
} from './finance/types.ts';
import {
  DEFAULT_USER_SETTINGS,
  VALID_NAV_KEYS,
  getDefaultViewForMode,
  getSectionForNavKey,
  isViewAllowedInMode,
  type AppMode,
  type NavKey,
  type PlanTier,
  type SectionKey,
  type UserSettings,
} from './navigation.ts';
import { auth, authFetch, logOut, optionalAuthHeaders, signInWithGoogle } from './lib/firebase.ts';
import { LandingView } from './components/LandingView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { UploadView } from './components/UploadView.tsx';
import { StatementsView } from './components/StatementsView.tsx';
import { ForecastView } from './components/ForecastView.tsx';
import { ValuationView } from './components/ValuationView.tsx';
import { CompareView } from './components/CompareView.tsx';
import { RiskView } from './components/RiskView.tsx';
import { PowerBiView } from './components/PowerBiView.tsx';
import { ExportView } from './components/ExportView.tsx';
import { CopilotPanel, type ChatMessage } from './components/CopilotPanel.tsx';
import { MarketSearchBar } from './components/MarketSearchBar.tsx';
import { ResearchReportModal } from './components/ResearchReportModal.tsx';
import { SidebarNav } from './components/SidebarNav.tsx';
import { MarketSnapshotStrip } from './components/MarketSnapshotStrip.tsx';
import { OutlookView } from './components/OutlookView.tsx';
import { ThemeSliderToggle } from './components/ThemeSliderToggle.tsx';
import { ToastStack, type ToastItem, type ToastTone } from './components/ToastStack.tsx';
import { GlobalCommandPalette } from './components/GlobalCommandPalette.tsx';
import { MarketsHome } from './components/MarketsHome.tsx';
import { TradingViewTerminal } from './components/TradingViewTerminal.tsx';
import { ExportStudioModal } from './components/ExportStudioModal.tsx';
import { ExecutiveTearSheetModal } from './components/ExecutiveTearSheetModal.tsx';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal.tsx';
import { WalkthroughTour, TOUR_STORAGE_KEY } from './components/WalkthroughTour.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { fetchWithResilience, formatApiErrorMessage } from './lib/apiClient.ts';
import { safeReadJson, safeReadStorage, safeRemoveStorage, safeWriteJson, safeWriteStorage } from './lib/safeStorage.ts';
import type { PaletteItem } from './components/commandPaletteHelpers.ts';
import type { DealRoomConfig } from './components/TeamDealRoomModal.tsx';
import {
  applyProposedChangesToInputs,
  computeAuditStatus,
  isPrivateStudioCompany,
  type ProposedStatementChange,
} from './components/cfoCommandHelpers.ts';
import {
  buildBriefCacheKey,
  formatBriefForCopilotChat,
  type InvestmentBrief,
} from './components/investmentBriefHelpers.ts';
import {
  FilingsLibraryView,
  TickerHubView,
  WatchlistView,
} from './components/TickerHubView.tsx';
import {
  CommonSizeView,
  EarningsConcallView,
  RatiosKpiView,
  SegmentBreakdownView,
  ShareholdingView,
} from './components/AnalysisModulesView.tsx';
import {
  AiAnalystView,
  ExcelTemplatesView,
  FormulaAuditLogView,
  RedFlagsAuditView,
} from './components/IntelligenceViews.tsx';
import { GlossaryGuideView, SettingsView } from './components/SystemViews.tsx';

const LS_MODE_KEY = 'finlytics_mode_v1';
const LS_SECTIONS_KEY = 'finlytics_sections_v1';
const LS_WATCHLIST_KEY = 'finlytics_watchlist_v1';
const LS_SETTINGS_KEY = 'finlytics_settings_v1';
const LS_PLAN_KEY = 'finlytics_plan_v1';
const LS_THEME_KEY = 'finlytics_theme_v1';
const LS_COMPANY_ACTIVE_KEY = 'finlytics_company_mode_active_v1';
const LS_ANALYST_ACTIVE_KEY = 'finlytics_analyst_mode_active_v1';
const LS_SIDEBAR_COLLAPSED_KEY = 'finlytics_sidebar_collapsed_v1';
const LS_SCENARIO_KEY = 'finlytics_scenario_v1';
const LS_DEAL_ROOM_KEY = 'finlytics_deal_room_v1';
const SS_NOTICE_DISMISSED_KEY = 'finlytics_notice_dismissed_v1';

function readInitialTheme(): 'dark' | 'light' {
  const saved = safeReadStorage(LS_THEME_KEY);
  return saved === 'light' ? 'light' : 'dark';
}

function readInitialSidebarCollapsed(): boolean {
  return safeReadStorage(LS_SIDEBAR_COLLAPSED_KEY) === '1';
}

function readInitialPlan(): PlanTier {
  const saved = safeReadStorage(LS_PLAN_KEY);
  return saved === 'trial' || saved === 'pro' || saved === 'team' ? saved : 'pro';
}

function readInitialScenario(): ScenarioKey | null {
  const saved = safeReadStorage(LS_SCENARIO_KEY);
  return saved === 'bear' || saved === 'base' || saved === 'bull' ? saved : null;
}

function readInitialCompanyModeActiveId(): string | null {
  const saved = safeReadStorage(LS_COMPANY_ACTIVE_KEY);
  return saved && saved.trim() ? saved : null;
}

function readInitialAnalystModeActiveId(): string {
  const saved = safeReadStorage(LS_ANALYST_ACTIVE_KEY);
  return saved && saved.trim() ? saved : DEMO_COMPANIES[0].id;
}

function buildInitialBaselines(list: CompanyProfile[]): Record<string, FinancialInputs> {
  const map: Record<string, FinancialInputs> = {};
  for (const c of list) {
    map[c.id] = structuredClone(c.inputs);
  }
  return map;
}

const INITIAL_COMPANY_CHAT: ChatMessage[] = [
  {
    id: 'cfo-welcome',
    role: 'a',
    text: '### Private CFO Assistant\nI work exclusively on your **own private company reports** — never public stock tickers.\n\n- Ask for P&L, margin, cash-flow, or Balance Sheet tie-out checks\n- Issue modeling commands like *"Reduce FY24 opex by 10% & recalculate P&L"* to preview and apply changes directly',
  },
];

const INITIAL_ANALYST_CHAT: ChatMessage[] = [
  {
    id: 'analyst-welcome',
    role: 'a',
    text: '### Gemini Equity Analyst\nAsk about public tickers, margins, DCF valuation, leverage, or risk sensitivities. I will separate grounded filing figures (**FACT**) from analytical synthesis (**INTERPRETATION**).',
  },
];

function readInitialSettings(): UserSettings {
  const parsed = safeReadJson<Partial<UserSettings>>(LS_SETTINGS_KEY, DEFAULT_USER_SETTINGS);
  return { ...DEFAULT_USER_SETTINGS, ...parsed };
}

function readInitialMode(defaultMode: AppMode): AppMode {
  const saved = safeReadStorage(LS_MODE_KEY);
  return saved === 'analysis' || saved === 'company' ? saved : defaultMode;
}

function readInitialExpandedSections(mode: AppMode): Record<SectionKey, boolean> {
  const parsed = safeReadJson<Partial<Record<SectionKey, boolean>> | null>(LS_SECTIONS_KEY, null);
  if (parsed) {
    return {
      workspace: parsed.workspace ?? mode === 'company',
      analysis: parsed.analysis ?? mode === 'analysis',
      intelligence: parsed.intelligence ?? mode === 'analysis',
      system: parsed.system ?? false,
    };
  }
  return {
    workspace: mode === 'company',
    analysis: mode === 'analysis',
    intelligence: mode === 'analysis',
    system: false,
  };
}

function readInitialWatchlist(): string[] {
  const parsed = safeReadJson<unknown>(LS_WATCHLIST_KEY, []);
  return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
}

export default function App() {
  const [userSettings, setUserSettings] = useState<UserSettings>(() => readInitialSettings());
  const [theme, setTheme] = useState<'dark' | 'light'>(() => readInitialTheme());
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => readInitialSidebarCollapsed());
  const [headerScrolled, setHeaderScrolled] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<PlanTier>(() => readInitialPlan());
  const [mode, setMode] = useState<AppMode>(() => readInitialMode(readInitialSettings().defaultMode));
  const [expandedSections, setExpandedSections] = useState<Record<SectionKey, boolean>>(() =>
    readInitialExpandedSections(readInitialMode(readInitialSettings().defaultMode)),
  );
  const [watchlistIds, setWatchlistIds] = useState<string[]>(() => readInitialWatchlist());

  const [entered, setEntered] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1' || window.location.hash.length > 1;
  });
  const [activeView, setActiveView] = useState<NavKey>(() => {
    if (typeof window === 'undefined') return 'dash';
    const hash = window.location.hash.slice(1) as NavKey;
    return VALID_NAV_KEYS.includes(hash) ? hash : 'dash';
  });
  const [copilotOpen, setCopilotOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true,
  );

  const [companies, setCompanies] = useState<CompanyProfile[]>(() => structuredClone(DEMO_COMPANIES));
  const [baselineInputsMap, setBaselineInputsMap] = useState<Record<string, FinancialInputs>>(() =>
    buildInitialBaselines(DEMO_COMPANIES),
  );
  const [companyModeActiveId, setCompanyModeActiveId] = useState<string | null>(() =>
    readInitialCompanyModeActiveId(),
  );
  const [analystModeActiveId, setAnalystModeActiveId] = useState<string>(() =>
    readInitialAnalystModeActiveId(),
  );
  const [marketStage, setMarketStage] = useState<'markets' | 'chart'>('markets');
  const [mode2WatchlistIds, setMode2WatchlistIds] = useState<string[]>(() => {
    const saved = safeReadJson<string[]>('finlytics_mode2_watchlist_v2', FLAGSHIP_DEFAULT_WATCHLIST_IDS);
    return Array.isArray(saved) && saved.length > 0 ? saved : FLAGSHIP_DEFAULT_WATCHLIST_IDS;
  });
  const [editedMap, setEditedMap] = useState<Record<string, Set<string>>>({});
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [comments, setComments] = useState<
    Array<{ id: number; companyId: number; targetRef: string; body: string; authorEmail: string; createdAt: string }>
  >([]);
  const [exportHistory, setExportHistory] = useState<
    Array<{ id: number; exportType: string; fileName: string; createdAt: string }>
  >([]);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [workspaceNotice, setWorkspaceNotice] = useState<string | null>(null);
  const [noticeDismissed, setNoticeDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem(SS_NOTICE_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [exportStudioOpen, setExportStudioOpen] = useState(false);
  const [tearSheetOpen, setTearSheetOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStep, setTourStep] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const gChordRef = useRef<boolean>(false);
  const gChordTimerRef = useRef<number | null>(null);
  const resetNoticeTimerRef = useRef<number | null>(null);
  const scrollTargetTimerRef = useRef<number | null>(null);

  const [copilotWidth, setCopilotWidth] = useState<number>(() => {
    const saved = Number(safeReadStorage('finlytics_copilot_width_v1') ?? '396');
    return Number.isFinite(saved) && saved >= 340 && saved <= 640 ? saved : 396;
  });
  const [resizingCopilot, setResizingCopilot] = useState(false);
  const [isXlViewport, setIsXlViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1280px)').matches : true,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1280px)');
    const onChange = (e: MediaQueryListEvent) => setIsXlViewport(e.matches);
    setIsXlViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!resizingCopilot) return;
    const onMove = (e: PointerEvent) => {
      const next = Math.max(340, Math.min(640, window.innerWidth - e.clientX));
      setCopilotWidth(next);
    };
    const onUp = () => {
      setResizingCopilot(false);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
  }, [resizingCopilot]);

  useEffect(() => {
    safeWriteStorage('finlytics_copilot_width_v1', String(Math.round(copilotWidth)));
  }, [copilotWidth]);

  const [companyChatMessages, setCompanyChatMessages] = useState<ChatMessage[]>(INITIAL_COMPANY_CHAT);
  const [analystChatMessages, setAnalystChatMessages] = useState<ChatMessage[]>(INITIAL_ANALYST_CHAT);
  const [chatBusy, setChatBusy] = useState(false);

  const [briefCache, setBriefCache] = useState<Record<string, InvestmentBrief>>({});
  const [briefLoadingMap, setBriefLoadingMap] = useState<Record<string, boolean>>({});
  const [briefErrorMap, setBriefErrorMap] = useState<Record<string, string | null>>({});
  const [dismissedBriefKeys, setDismissedBriefKeys] = useState<Record<string, boolean>>({});
  const syncedBriefChatKeysRef = useRef<Set<string>>(new Set());
  const autoBriefTriggeredRef = useRef<Set<string>>(new Set());
  const copilotInputRef = useRef<HTMLTextAreaElement | null>(null);
  const [geminiPulse, setGeminiPulse] = useState(false);
  const [scrollTargetMessageId, setScrollTargetMessageId] = useState<string | null>(null);
  const pulseTimerRef = useRef<number | null>(null);

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (
      tone: ToastTone,
      title: string,
      description?: string,
      actionLabel?: string,
      onAction?: () => void,
      durationMs = 3500,
    ) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => {
        const next = [...prev, { id, tone, title, description, actionLabel, onAction }];
        return next.length > 3 ? next.slice(next.length - 3) : next;
      });
      const timer = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
      toastTimersRef.current.set(id, timer);
    },
    [],
  );

  const showWorkspaceNotice = useCallback((msg: string | null) => {
    setWorkspaceNotice(msg);
    if (msg !== null) {
      setNoticeDismissed(false);
      try {
        window.sessionStorage.removeItem(SS_NOTICE_DISMISSED_KEY);
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  const dismissWorkspaceNotice = useCallback(() => {
    setWorkspaceNotice(null);
    setNoticeDismissed(true);
    try {
      window.sessionStorage.setItem(SS_NOTICE_DISMISSED_KEY, '1');
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
      if (gChordTimerRef.current !== null) {
        window.clearTimeout(gChordTimerRef.current);
      }
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const mode2Companies = useMemo<CompanyProfile[]>(() => {
    const realLoaded = companies.filter(
      (c) => !isDummyDemoCompany(c) && !FLAGSHIP_COMPANIES.some((f) => f.id === c.id),
    );
    return [...FLAGSHIP_COMPANIES, ...realLoaded];
  }, [companies]);

  const activeMode2Entity =
    mode2Companies.find((c) => c.id === analystModeActiveId) ?? FLAGSHIP_COMPANIES[0];

  const marketEngine = useMarketEngine(entered && mode === 'analysis', 2000);

  const privateCompanies = companies.filter(isPrivateStudioCompany);
  const activeCompanyModeEntity = companyModeActiveId
    ? privateCompanies.find((c) => c.id === companyModeActiveId) ?? null
    : null;
  const activeAnalystEntity =
    mode === 'analysis'
      ? activeMode2Entity
      : companies.find((c) => c.id === analystModeActiveId) ?? companies[0];

  const activeCompany: CompanyProfile =
    mode === 'company' ? activeCompanyModeEntity ?? companies[0] : activeAnalystEntity;
  const hasModeCompany = mode === 'company' ? Boolean(activeCompanyModeEntity) : Boolean(activeAnalystEntity);
  const auditStatus = computeAuditStatus(activeCompanyModeEntity);
  const activeChatMessages = mode === 'company' ? companyChatMessages : analystChatMessages;

  const setActiveCompanyId = useCallback(
    (id: string) => {
      if (mode === 'company') {
        setCompanyModeActiveId(id);
      } else {
        setAnalystModeActiveId(id);
      }
    },
    [mode],
  );

  const activeEdits = editedMap[activeCompany.id] ?? new Set<string>();
  const activeBriefKey = buildBriefCacheKey(activeAnalystEntity.ticker, activeAnalystEntity.assumptions.sc);
  const activeBrief = briefCache[activeBriefKey] ?? null;
  const activeBriefLoading = Boolean(briefLoadingMap[activeBriefKey]);
  const activeBriefError = briefErrorMap[activeBriefKey] ?? null;
  const activeBriefDismissed = Boolean(dismissedBriefKeys[activeBriefKey]);

  // Global pointer spotlight coordinates on all .btn elements (rAF-throttled to avoid layout thrashing)
  useEffect(() => {
    let rafId: number | null = null;
    let lastEvent: PointerEvent | null = null;
    const onPointerMove = (e: PointerEvent) => {
      lastEvent = e;
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        const ev = lastEvent;
        if (!ev) return;
        const target = ev.target as HTMLElement | null;
        const btn = target?.closest?.('.btn') as HTMLElement | null;
        if (!btn) return;
        const rect = btn.getBoundingClientRect();
        btn.style.setProperty('--x', `${ev.clientX - rect.left}px`);
        btn.style.setProperty('--y', `${ev.clientY - rect.top}px`);
      });
    };
    document.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      document.removeEventListener('pointermove', onPointerMove);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  // Sync URL hash
  useEffect(() => {
    if (entered && typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${activeView}`);
    }
  }, [activeView, entered]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onHashChange = () => {
      const hash = window.location.hash.slice(1) as NavKey;
      if (VALID_NAV_KEYS.includes(hash)) {
        setActiveView(hash);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Collapse overlay Gemini drawer automatically when viewport narrows below xl
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 1279px)');
    const onChange = (e: MediaQueryListEvent) => {
      if (e.matches) setCopilotOpen(false);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Persist mode, expanded accordion sections, watchlist, settings, and density
  useEffect(() => {
    safeWriteJson(LS_SECTIONS_KEY, expandedSections);
  }, [expandedSections]);

  useEffect(() => {
    safeWriteJson(LS_WATCHLIST_KEY, watchlistIds);
  }, [watchlistIds]);

  useEffect(() => {
    safeWriteJson(LS_SETTINGS_KEY, userSettings);
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.density = userSettings.density ?? 'comfortable';
    }
  }, [userSettings]);

  useEffect(() => {
    safeWriteStorage(LS_PLAN_KEY, selectedPlan);
  }, [selectedPlan]);

  useEffect(() => {
    if (companyModeActiveId) {
      safeWriteStorage(LS_COMPANY_ACTIVE_KEY, companyModeActiveId);
    } else {
      safeRemoveStorage(LS_COMPANY_ACTIVE_KEY);
    }
  }, [companyModeActiveId]);

  useEffect(() => {
    safeWriteStorage(LS_ANALYST_ACTIVE_KEY, analystModeActiveId);
  }, [analystModeActiveId]);

  // Sync theme and operating mode CSS variables + classes across document
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.classList.toggle('dark', theme === 'dark');
    root.classList.toggle('light', theme === 'light');
    safeWriteStorage(LS_THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    safeWriteStorage(LS_SIDEBAR_COLLAPSED_KEY, sidebarCollapsed ? '1' : '0');
  }, [sidebarCollapsed]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.mode = mode;
    safeWriteStorage(LS_MODE_KEY, mode);
  }, [mode]);

  // Restore saved active scenario preset on initial mount
  useEffect(() => {
    const savedScenario = readInitialScenario();
    if (!savedScenario) return;
    setCompanies((prev) =>
      prev.map((c) => ({
        ...c,
        assumptions: { ...c.assumptions, ...SCENARIO_PRESETS[savedScenario], sc: savedScenario },
      })),
    );
  }, []);

  // Clean up transient timers on unmount
  useEffect(() => {
    return () => {
      if (resetNoticeTimerRef.current !== null) window.clearTimeout(resetNoticeTimerRef.current);
      if (scrollTargetTimerRef.current !== null) window.clearTimeout(scrollTargetTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onScroll = () => setHeaderScrolled(window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Firebase Auth state & PostgreSQL workspace hydration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      if (!user) return;
      try {
        const resp = await authFetch('/api/workspace');
        if (!resp.ok) return;
        const data = await resp.json();
        if (Array.isArray(data.companies) && data.companies.length > 0) {
          setCompanies(data.companies);
          setBaselineInputsMap((prev) => ({ ...prev, ...buildInitialBaselines(data.companies) }));
          const firstPrivate = (data.companies as CompanyProfile[]).find(isPrivateStudioCompany);
          if (firstPrivate) setCompanyModeActiveId((prev) => prev ?? firstPrivate.id);
          setAnalystModeActiveId((prev) =>
            (data.companies as CompanyProfile[]).some((c) => c.id === prev) ? prev : data.companies[0].id,
          );
          const nextEdits: Record<string, Set<string>> = {};
          for (const c of data.companies) {
            nextEdits[c.id] = new Set<string>(c.editedKeys ?? []);
          }
          setEditedMap(nextEdits);
          setComments(data.comments ?? []);
          setExportHistory(data.exports ?? []);
        }
      } catch (err) {
        console.error('Failed to hydrate workspace:', err);
      }
    });
    return () => unsub();
  }, []);

  const navigateToView = useCallback((nextView: NavKey) => {
    const parentSection = getSectionForNavKey(nextView);
    setActiveView(nextView);
    setExpandedSections((prev) => (prev[parentSection] ? prev : { ...prev, [parentSection]: true }));
  }, []);

  const handleChangeMode = useCallback((nextMode: AppMode) => {
    setMode(nextMode);
    setExpandedSections({
      workspace: true,
      analysis: true,
      intelligence: true,
      system: false,
    });
    if (nextMode === 'analysis') {
      // Switching Mode 1 -> Mode 2 ALWAYS opens Stage 1: Markets Home
      setMarketStage('markets');
      navigateToView('dash');
    } else if (!isViewAllowedInMode(activeView, nextMode)) {
      navigateToView(getDefaultViewForMode(nextMode));
    }
    const label =
      nextMode === 'company'
        ? 'Mode 1 · Company Reporting Studio active (Upload reports, Statements, Power BI & Excel).'
        : 'Mode 2 · Analyst Forecast Mode active (Live Markets, DCF Valuation, Peers & AI Outlook).';
    showWorkspaceNotice(label);
    pushToast(
      'info',
      nextMode === 'company' ? 'Switched to Company Studio' : 'Switched to Analyst Forecast',
      nextMode === 'company'
        ? 'Isolated private reporting workspace'
        : 'Public markets, DCF & Gemini analyst',
      undefined,
      undefined,
      2000,
    );
  }, [activeView, navigateToView, pushToast, showWorkspaceNotice]);

  const handleToggleSection = (section: SectionKey) => {
    setExpandedSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const handleToggleMode2Watchlist = useCallback((id: string) => {
    const target = mode2Companies.find((c) => c.id === id);
    setMode2WatchlistIds((prev) => {
      const removing = prev.includes(id);
      const next = removing ? prev.filter((x) => x !== id) : [id, ...prev];
      safeWriteJson('finlytics_mode2_watchlist_v2', next);
      if (target) {
        pushToast(
          removing ? 'info' : 'success',
          removing ? `Removed ${target.ticker} from Watchlist` : `Pinned ${target.ticker} to Watchlist`,
          undefined,
          undefined,
          undefined,
          2000,
        );
      }
      return next;
    });
  }, [mode2Companies, pushToast]);

  const handleToggleWatchlist = (id: string) => {
    const target = companies.find((c) => c.id === id);
    setWatchlistIds((prev) => {
      const removing = prev.includes(id);
      if (target) {
        pushToast(
          removing ? 'info' : 'success',
          removing ? `Removed ${target.ticker} from Watchlist` : `Pinned ${target.ticker} to Watchlist`,
          removing ? 'Snapshot strip updated' : 'Synced with Market Snapshot Strip',
        );
      }
      return removing ? prev.filter((item) => item !== id) : [id, ...prev];
    });
  };

  const handleSignIn = async () => {
    setAuthBusy(true);
    try {
      await signInWithGoogle();
      setEntered(true);
    } catch (err) {
      setWorkspaceNotice(err instanceof Error ? err.message : 'Sign-in cancelled.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setCompanies(structuredClone(DEMO_COMPANIES));
    setBaselineInputsMap(buildInitialBaselines(DEMO_COMPANIES));
    setCompanyModeActiveId(null);
    setAnalystModeActiveId(DEMO_COMPANIES[0].id);
    setEditedMap({});
    setComments([]);
    setExportHistory([]);
  };

  const handleCellChange = (key: InputSeriesKey, yearIndex: number, value: number) => {
    setResetNotice(null);
    setCompanies((prev) =>
      prev.map((c) => {
        if (c.id !== activeCompany.id) return c;
        const nextInputs = {
          ...c.inputs,
          [key]: c.inputs[key].map((v, i) => (i === yearIndex ? value : v)),
        };
        return { ...c, inputs: nextInputs };
      }),
    );

    const baselineSeries =
      baselineInputsMap[activeCompany.id]?.[key] ??
      DEMO_COMPANIES.find((d) => d.ticker === activeCompany.ticker)?.inputs[key];
    const origVal = baselineSeries?.[yearIndex];
    setEditedMap((prev) => {
      const next = new Set(prev[activeCompany.id] ?? []);
      const editKey = `${key}:${yearIndex}`;
      if (origVal !== undefined && value === origVal) {
        next.delete(editKey);
      } else {
        next.add(editKey);
      }
      return { ...prev, [activeCompany.id]: next };
    });

    if (fbUser && activeCompany.dbId) {
      const fiscalYear = activeCompany.years[yearIndex];
      authFetch(`/api/companies/${activeCompany.dbId}/cell`, {
        method: 'PATCH',
        body: JSON.stringify({ fiscalYear, standardCode: key, value }),
      }).catch((err) => console.error('Failed to persist cell:', err));
    }
  };

  const handleResetEdits = () => {
    const baselineInputs =
      baselineInputsMap[activeCompany.id] ??
      DEMO_COMPANIES.find((d) => d.ticker === activeCompany.ticker)?.inputs;
    if (!baselineInputs) return;

    setCompanies((prev) =>
      prev.map((c) => (c.id === activeCompany.id ? { ...c, inputs: structuredClone(baselineInputs) } : c)),
    );
    setEditedMap((prev) => ({ ...prev, [activeCompany.id]: new Set<string>() }));
    setResetNotice(`Restored original ${activeCompany.ticker} filing figures`);
    if (resetNoticeTimerRef.current !== null) window.clearTimeout(resetNoticeTimerRef.current);
    resetNoticeTimerRef.current = window.setTimeout(() => {
      setResetNotice(null);
      resetNoticeTimerRef.current = null;
    }, 2200);

    if (fbUser && activeCompany.dbId) {
      authFetch(`/api/companies/${activeCompany.dbId}/reset`, { method: 'POST' }).catch((err) =>
        console.error('Failed to reset DB edits:', err),
      );
    }
  };

  const handleUpdateAssumptions = (patch: Partial<Assumptions>) => {
    let updatedCompany: CompanyProfile | null = null;
    setCompanies((prev) =>
      prev.map((c) => {
        if (c.id !== activeCompany.id) return c;
        const nextAssumptions = { ...c.assumptions, ...patch };
        updatedCompany = { ...c, assumptions: nextAssumptions };
        return updatedCompany;
      }),
    );

    if (fbUser && activeCompany.dbId && updatedCompany) {
      const c = updatedCompany as CompanyProfile;
      authFetch(`/api/companies/${c.dbId}/assumptions`, {
        method: 'PUT',
        body: JSON.stringify({ assumptions: c.assumptions, inputs: c.inputs }),
      }).catch((err) => console.error('Failed to persist assumptions:', err));
    }
  };

  const handleSelectScenario = useCallback((sc: ScenarioKey) => {
    safeWriteStorage(LS_SCENARIO_KEY, sc);
    handleUpdateAssumptions({ ...SCENARIO_PRESETS[sc], sc });
    pushToast(
      'info',
      `Scenario: ${SCENARIO_LABELS[sc]}`,
      `${activeCompany.ticker} DCF & forecast drivers updated`,
    );
  }, [activeCompany.ticker, handleUpdateAssumptions, pushToast]);

  const handleUploadComplete = (uploaded: CompanyProfile, notice: string) => {
    setCompanies((prev) => {
      const exists = prev.some((c) => c.id === uploaded.id);
      return exists ? prev.map((c) => (c.id === uploaded.id ? uploaded : c)) : [uploaded, ...prev];
    });
    setBaselineInputsMap((prev) => ({ ...prev, [uploaded.id]: structuredClone(uploaded.inputs) }));
    setEditedMap((prev) => ({ ...prev, [uploaded.id]: new Set<string>() }));
    setCompanyModeActiveId(uploaded.id);
    setWorkspaceNotice(notice);
    setMode('company');
    navigateToView('st');
  };

  const buildCompanyContextPayload = useCallback((target: CompanyProfile) => {
    const lastIdx = Math.max(0, target.years.length - 1);
    const dcf = computeDcf(target.inputs, target.assumptions, {
      lastIndex: lastIdx,
      historicalYears: target.years,
    });
    return {
      ticker: target.ticker,
      companyName: target.name,
      market: target.market ?? 'IN',
      exchange: target.exchange,
      sector: target.sector,
      accountingStandard: target.accountingStandard,
      unit: `${target.currency} ${target.unitLabel}`,
      years: target.years,
      inputs: target.inputs,
      sourcePages: target.sourcePages,
      sourceUrls: target.sourceUrls,
      derived: Object.fromEntries(
        (['ebitda', 'ebit', 'pat', 'fcf', 'roe', 'roce', 'de', 'ic', 'nd'] as const).map((k) => [
          k,
          getSeries(target.inputs, k, target.years.length),
        ]),
      ),
      forecast: buildForecast(target.inputs, target.assumptions, lastIdx, target.years),
      dcf: { ev: dcf.ev, eq: dcf.eq, px: dcf.px },
      assumptions: target.assumptions,
    };
  }, []);

  const fetchInvestmentBrief = useCallback(
    async (target: CompanyProfile, force = false) => {
      const cacheKey = buildBriefCacheKey(target.ticker, target.assumptions.sc);
      if (!force && briefCache[cacheKey]) {
        return briefCache[cacheKey];
      }
      if (briefLoadingMap[cacheKey]) {
        return null;
      }

      setBriefLoadingMap((prev) => ({ ...prev, [cacheKey]: true }));
      setBriefErrorMap((prev) => ({ ...prev, [cacheKey]: null }));

      try {
        const authHeaders = await optionalAuthHeaders();
        const context = buildCompanyContextPayload(target);
        const resp = await fetchWithResilience(
          '/api/copilot/brief',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...authHeaders },
            body: JSON.stringify({
              companyName: target.name,
              ticker: target.ticker,
              context,
            }),
          },
          { timeoutMs: 35000, retries: 1 },
        );
        const json = await resp.json();
        if (!resp.ok || !json.brief) {
          throw new Error(json.error || `Brief failed (${resp.status})`);
        }
        const brief = json.brief as InvestmentBrief;
        setBriefCache((prev) => ({ ...prev, [cacheKey]: brief }));

        // Sync brief summary into Mode 2 Analyst Gemini side panel only
        if (force || !syncedBriefChatKeysRef.current.has(cacheKey)) {
          syncedBriefChatKeysRef.current.add(cacheKey);
          setAnalystChatMessages((prev) => [
            ...prev,
            {
              id: `brief-${cacheKey}-${Date.now()}`,
              role: 'a',
              text: formatBriefForCopilotChat(brief),
            },
          ]);
        }
        return brief;
      } catch (err) {
        const msg = formatApiErrorMessage(err, 'Network error contacting Gemini.');
        setBriefErrorMap((prev) => ({ ...prev, [cacheKey]: msg }));
        return null;
      } finally {
        setBriefLoadingMap((prev) => ({ ...prev, [cacheKey]: false }));
      }
    },
    [briefCache, briefLoadingMap, buildCompanyContextPayload],
  );

  // Auto-run Gemini Investment Brief whenever viewing Dashboard in Mode 2 (cached per ticker)
  useEffect(() => {
    if (!entered || mode !== 'analysis' || activeView !== 'dash') return;
    if (briefCache[activeBriefKey] || briefLoadingMap[activeBriefKey] || briefErrorMap[activeBriefKey]) return;
    if (autoBriefTriggeredRef.current.has(activeBriefKey)) return;
    autoBriefTriggeredRef.current.add(activeBriefKey);
    void fetchInvestmentBrief(activeCompany);
  }, [entered, mode, activeView, activeCompany, activeBriefKey, briefCache, briefLoadingMap, briefErrorMap, fetchInvestmentBrief]);

  const handleLoadedWebCompany = (loaded: CompanyProfile, notice: string) => {
    setCompanies((prev) => {
      const exists = prev.some(
        (c) => c.id === loaded.id || (c.ticker === loaded.ticker && c.currency === loaded.currency && !c.isIllustrativeDemo),
      );
      return exists
        ? prev.map((c) =>
            c.id === loaded.id || (c.ticker === loaded.ticker && c.currency === loaded.currency && !c.isIllustrativeDemo)
              ? loaded
              : c,
          )
        : [loaded, ...prev];
    });
    setBaselineInputsMap((prev) => ({ ...prev, [loaded.id]: structuredClone(loaded.inputs) }));
    setAnalystModeActiveId(loaded.id);
    showWorkspaceNotice(notice);
    pushToast('success', `Loaded ${loaded.ticker}`, loaded.name);
    navigateToView('dash');
    if (mode === 'analysis') {
      const key = buildBriefCacheKey(loaded.ticker, loaded.assumptions.sc);
      if (!briefCache[key]) {
        autoBriefTriggeredRef.current.add(key);
        void fetchInvestmentBrief(loaded);
      }
    }
  };

  const handleAddPeerCompanies = (peers: CompanyProfile[], notice: string) => {
    setCompanies((prev) => {
      const next = [...prev];
      for (const peer of peers) {
        const idx = next.findIndex(
          (c) =>
            c.id === peer.id ||
            (c.ticker === peer.ticker && c.currency === peer.currency && !c.isIllustrativeDemo),
        );
        if (idx >= 0) {
          next[idx] = peer;
        } else {
          next.push(peer);
        }
      }
      return next;
    });
    setBaselineInputsMap((prev) => ({ ...prev, ...buildInitialBaselines(peers) }));
    setWorkspaceNotice(notice);
  };

  const handleAddComment = async (targetRef: string, body: string) => {
    if (!fbUser || !activeCompany.dbId) return;
    const resp = await authFetch(`/api/companies/${activeCompany.dbId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ targetRef, body }),
    });
    if (resp.ok) {
      const data = await resp.json();
      setComments((prev) => [data.comment, ...prev]);
    }
  };

  const handleExport = (kind: 'xl' | 'pbi' | 'dax' | 'csv' | 'rep' | 'pdf') => {
    const slug = activeCompany.ticker.replace(/[^A-Za-z0-9_-]/g, '');
    let fileName = '';
    if (kind === 'xl') {
      fileName = `Finlytics_${slug}_Model.xlsx`;
      triggerBrowserDownload(
        fileName,
        buildExcelModelBytes(activeCompany, activeCompany.inputs, activeCompany.assumptions),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
    } else if (kind === 'pbi') {
      fileName = `Finlytics_${slug}_PowerBI.xlsx`;
      triggerBrowserDownload(
        fileName,
        buildPowerBiWorkbookBytes(activeCompany, activeCompany.inputs, activeCompany.assumptions),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
    } else if (kind === 'dax') {
      fileName = 'PowerBI_Setup.md';
      triggerBrowserDownload(fileName, POWER_BI_DAX_GUIDE, 'text/markdown;charset=utf-8');
    } else if (kind === 'csv') {
      fileName = `Finlytics_${slug}_Data.csv`;
      triggerBrowserDownload(
        fileName,
        buildCsvSummary(activeCompany.inputs, activeCompany.assumptions, activeCompany.years),
        'text/csv;charset=utf-8',
      );
    } else if (kind === 'pdf') {
      fileName = `Finlytics_${slug}_Research_Report.pdf`;
      const peerList = companies.filter((c) => c.id !== activeCompany.id);
      triggerBrowserDownload(
        fileName,
        buildEquityResearchPdfBytes(activeCompany, peerList),
        'application/pdf',
      );
    } else {
      fileName = `Finlytics_${slug}_Summary.md`;
      triggerBrowserDownload(
        fileName,
        buildExecutiveSummaryMarkdown(activeCompany, activeCompany.inputs, activeCompany.assumptions),
        'text/markdown;charset=utf-8',
      );
    }

    setExportStatus(`Downloaded ${fileName}`);
    pushToast('success', 'Export downloaded', fileName);
    if (fbUser && activeCompany.dbId) {
      authFetch(`/api/companies/${activeCompany.dbId}/exports`, {
        method: 'POST',
        body: JSON.stringify({ exportType: kind, fileName }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.export) setExportHistory((prev) => [data.export, ...prev]);
        })
        .catch(() => {});
    }
  };

  const handleApplyCfoChanges = (messageId: string, changes: ProposedStatementChange[]) => {
    if (!activeCompanyModeEntity) return;
    const prevSnapshot = structuredClone(activeCompanyModeEntity.inputs);
    const nextInputs = applyProposedChangesToInputs(activeCompanyModeEntity.inputs, changes);

    setCompanies((prev) =>
      prev.map((c) => (c.id === activeCompanyModeEntity.id ? { ...c, inputs: nextInputs } : c)),
    );
    setEditedMap((prev) => {
      const next = new Set(prev[activeCompanyModeEntity.id] ?? []);
      for (const chg of changes) {
        next.add(`${chg.key}:${chg.yearIndex}`);
      }
      return { ...prev, [activeCompanyModeEntity.id]: next };
    });
    setCompanyChatMessages((prev) =>
      prev.map((m) =>
        m.id === messageId
          ? { ...m, changeStatus: 'applied', previousSnapshot: prevSnapshot }
          : m,
      ),
    );
    setWorkspaceNotice(
      `Applied ${changes.length} CFO statement ${changes.length === 1 ? 'change' : 'changes'} to ${activeCompanyModeEntity.name}. P&L and ratios recalculated.`,
    );
    pushToast(
      'success',
      `Applied ${changes.length} CFO ${changes.length === 1 ? 'change' : 'changes'}`,
      `${activeCompanyModeEntity.name} statements recalculated`,
    );

    if (fbUser && activeCompanyModeEntity.dbId) {
      authFetch(`/api/companies/${activeCompanyModeEntity.dbId}/assumptions`, {
        method: 'PUT',
        body: JSON.stringify({ assumptions: activeCompanyModeEntity.assumptions, inputs: nextInputs }),
      }).catch((err) => console.error('Failed to persist CFO edits:', err));
    }
  };

  const handleDiscardCfoChanges = (messageId: string) => {
    setCompanyChatMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, changeStatus: 'discarded' } : m)),
    );
  };

  const handleUndoCfoChanges = (messageId: string) => {
    const targetMsg = companyChatMessages.find((m) => m.id === messageId);
    if (!targetMsg?.previousSnapshot || !activeCompanyModeEntity) return;
    const restored = structuredClone(targetMsg.previousSnapshot);
    setCompanies((prev) =>
      prev.map((c) => (c.id === activeCompanyModeEntity.id ? { ...c, inputs: restored } : c)),
    );
    setCompanyChatMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, changeStatus: 'undone' } : m)),
    );
    setWorkspaceNotice(`Reverted CFO statement changes for ${activeCompanyModeEntity.name}.`);
    pushToast('warning', 'Reverted CFO changes', activeCompanyModeEntity.name);

    if (fbUser && activeCompanyModeEntity.dbId) {
      authFetch(`/api/companies/${activeCompanyModeEntity.dbId}/assumptions`, {
        method: 'PUT',
        body: JSON.stringify({ assumptions: activeCompanyModeEntity.assumptions, inputs: restored }),
      }).catch(() => {});
    }
  };

  const handleContinueAnalysisInGemini = (brief: InvestmentBrief) => {
    const cacheKey = buildBriefCacheKey(brief.ticker, activeAnalystEntity.assumptions.sc);
    const seedId = `continue-${cacheKey}`;
    const existing = analystChatMessages.find(
      (m) => m.id === seedId || m.id.startsWith(`brief-${cacheKey}`),
    );
    const targetId = existing ? existing.id : seedId;

    setAnalystChatMessages((prev) => {
      if (prev.some((m) => m.id === seedId || m.id.startsWith(`brief-${cacheKey}`))) {
        return prev;
      }
      return [
        ...prev,
        {
          id: seedId,
          role: 'a',
          text: `${formatBriefForCopilotChat(brief)}\n\n---\nAsk a follow-up on **${brief.ticker}** margins, valuation multiples, risks, or scenarios below.`,
        },
      ];
    });

    setCopilotOpen(true);
    setGeminiPulse(false);
    window.requestAnimationFrame(() => setGeminiPulse(true));
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
    }
    pulseTimerRef.current = window.setTimeout(() => {
      setGeminiPulse(false);
      pulseTimerRef.current = null;
    }, 750);

    setScrollTargetMessageId(null);
    if (scrollTargetTimerRef.current !== null) window.clearTimeout(scrollTargetTimerRef.current);
    scrollTargetTimerRef.current = window.setTimeout(() => {
      setScrollTargetMessageId(targetId);
      copilotInputRef.current?.focus();
      scrollTargetTimerRef.current = null;
    }, 80);
  };

  const handleAskCopilot = async (
    question: string,
    companyOverride?: CompanyProfile,
    targetTickerHint?: string,
  ) => {
    if (mode === 'company' && !companyOverride) {
      if (!activeCompanyModeEntity) return;
      const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'u', text: question };
      const pendingId = `a-${Date.now() + 1}`;
      setCompanyChatMessages((prev) => [
        ...prev,
        userMsg,
        { id: pendingId, role: 'a', text: `Running CFO analysis on **${activeCompanyModeEntity.name}**…` },
      ]);
      setChatBusy(true);
      if (activeView !== 'analyst') setCopilotOpen(true);

      try {
        const authHeaders = await optionalAuthHeaders();
        const resp = await fetchWithResilience(
          '/api/copilot/cfo',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...authHeaders },
            body: JSON.stringify({ command: question, company: activeCompanyModeEntity }),
          },
          { timeoutMs: 35000, retries: 1 },
        );
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || `CFO request failed (${resp.status})`);
        setCompanyChatMessages((prev) =>
          prev.map((m) =>
            m.id === pendingId
              ? {
                  ...m,
                  text: json.answer || 'Analysis complete.',
                  proposedChanges: Array.isArray(json.proposedChanges) ? json.proposedChanges : [],
                  changeStatus:
                    Array.isArray(json.proposedChanges) && json.proposedChanges.length > 0
                      ? 'pending'
                      : undefined,
                }
              : m,
          ),
        );
      } catch (err) {
        const msg = formatApiErrorMessage(err, 'Network error contacting CFO Assistant.');
        setCompanyChatMessages((prev) =>
          prev.map((m) => (m.id === pendingId ? { ...m, text: msg } : m)),
        );
      } finally {
        setChatBusy(false);
      }
      return;
    }

    const targetCompany = companyOverride ?? activeAnalystEntity;
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'u', text: question };
    const pendingId = `a-${Date.now() + 1}`;
    setAnalystChatMessages((prev) => [
      ...prev,
      userMsg,
      { id: pendingId, role: 'a', text: `Analysing **${targetTickerHint || targetCompany.ticker}**…` },
    ]);
    setChatBusy(true);
    if (activeView !== 'analyst') {
      setCopilotOpen(true);
    }

    try {
      const authHeaders = await optionalAuthHeaders();
      const context = buildCompanyContextPayload(targetCompany);

      const resp = await fetchWithResilience(
        '/api/copilot/ask',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({
            question,
            companyName: targetCompany.name,
            inputs: targetCompany.inputs,
            sourcePages: targetCompany.sourcePages,
            assumptions: targetCompany.assumptions,
            context,
            targetTickerHint: targetTickerHint ?? targetCompany.ticker,
          }),
        },
        { timeoutMs: 35000, retries: 1 },
      );
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || `Gemini request failed (${resp.status})`);
      }
      setAnalystChatMessages((prev) =>
        prev.map((m) =>
          m.id === pendingId
            ? { ...m, text: json.answer || json.error || 'Could not generate an answer.' }
            : m,
        ),
      );
    } catch (err) {
      const msg = formatApiErrorMessage(err, 'Network error contacting Gemini.');
      setAnalystChatMessages((prev) =>
        prev.map((m) =>
          m.id === pendingId ? { ...m, text: msg } : m,
        ),
      );
    } finally {
      setChatBusy(false);
    }
  };

  const handleOpenSnapshotOutlook = () => {
    if (mode !== 'analysis') return;
    setCopilotOpen(true);
    setGeminiPulse(false);
    window.requestAnimationFrame(() => setGeminiPulse(true));
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
    }
    pulseTimerRef.current = window.setTimeout(() => {
      setGeminiPulse(false);
      pulseTimerRef.current = null;
    }, 750);

    if (activeBrief) {
      handleContinueAnalysisInGemini(activeBrief);
      pushToast('info', `AI Outlook · ${activeCompany.ticker}`, 'Opened structured verdict in Gemini');
    } else {
      navigateToView('outlook');
      void fetchInvestmentBrief(activeCompany, false);
      pushToast('info', `Generating AI Outlook`, `Analyzing ${activeCompany.ticker} in Gemini…`);
    }
  };

  const handleEnterWorkspacePlan = (plan: PlanTier) => {
    setSelectedPlan(plan);
    setEntered(true);
    if (plan === 'team') {
      handleChangeMode('company');
      showWorkspaceNotice('Team workspace active · Share models, cell annotations, and Cloud SQL audit logs.');
      pushToast('success', 'Team workspace active', 'Shared models & audit trail ready');
    } else if (plan === 'pro') {
      showWorkspaceNotice('Pro workspace active · Live US & India equities, custom timelines, and research exports.');
      pushToast('success', 'Pro workspace active', 'Live equities & full DCF suite ready');
    } else {
      showWorkspaceNotice('Trial preview active · Explore 5-year financials, DCF modelling, and Excel/Power BI exports.');
      pushToast('info', 'Trial workspace launched', '7-day evaluation mode with benchmark models');
    }
  };

  const handleEnterTeamDealRoom = (config: DealRoomConfig) => {
    try {
      window.localStorage.setItem(LS_DEAL_ROOM_KEY, JSON.stringify(config));
    } catch {
      // ignore storage errors
    }
    setSelectedPlan('team');
    setEntered(true);
    handleChangeMode('company');
    showWorkspaceNotice(
      `Deal Room "${config.workspaceName}" active · Role: ${config.role}${config.auditLogEnabled ? ' · Immutable audit log enabled' : ''}`,
    );
    pushToast(
      'success',
      `Entered ${config.workspaceName}`,
      config.inviteEmail ? `Invite queued for ${config.inviteEmail} (${config.role})` : `Role: ${config.role}`,
    );
  };

  // Global terminal keyboard shortcuts (Ctrl+K, ?, G+D/S/V, 1/2/3, J)
  useEffect(() => {
    if (!entered) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
        return;
      }

      if (commandPaletteOpen || exportStudioOpen || reportModalOpen) {
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }

      const lower = e.key.toLowerCase();

      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }

      const isTvMode2 =
        mode === 'analysis' &&
        (activeView === 'dash' || activeView === 'hub' || activeView === 'watchlist');
      if (isTvMode2) {
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (lower === 'g' || lower === 'j') {
          e.preventDefault();
          setCopilotOpen((v) => !v);
          return;
        }
        if (lower === 'm') {
          e.preventDefault();
          handleChangeMode(mode === 'company' ? 'analysis' : 'company');
          return;
        }
        if (hasModeCompany && (e.key === '1' || e.key === '2' || e.key === '3')) {
          e.preventDefault();
          const map: Record<string, ScenarioKey> = { '1': 'bear', '2': 'base', '3': 'bull' };
          handleSelectScenario(map[e.key]);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    entered,
    commandPaletteOpen,
    exportStudioOpen,
    reportModalOpen,
    hasModeCompany,
    mode,
    activeView,
    handleChangeMode,
    handleSelectScenario,
  ]);

  const paletteItems = useMemo<PaletteItem[]>(() => {
    const items: PaletteItem[] = [];

    // Strict Mode Isolation: Only expose public tickers in Analyst Forecast Mode (Mode 2)
    if (mode === 'analysis') {
      for (const c of companies) {
        items.push({
          id: `company-${c.id}`,
          group: 'Companies & Tickers',
          title: `${c.ticker} · ${c.name}`,
          subtitle: `${c.exchange || c.market || 'Global'} · ${c.accountingStandard}`,
          keywords: `${c.ticker} ${c.name} ${c.sector ?? ''}`,
          badge: c.currency,
          run: () => {
            setAnalystModeActiveId(c.id);
            navigateToView('dash');
            pushToast('info', `Loaded ${c.ticker}`, c.name);
          },
        });
      }
    } else {
      for (const c of privateCompanies) {
        items.push({
          id: `private-${c.id}`,
          group: 'Companies & Tickers',
          title: `${c.name}`,
          subtitle: `Private Studio Filing · ${c.accountingStandard}`,
          keywords: `${c.name} ${c.ticker} private`,
          badge: 'Private',
          run: () => {
            setCompanyModeActiveId(c.id);
            navigateToView('st');
            pushToast('info', `Opened ${c.name}`, 'Private reporting studio');
          },
        });
      }
    }

    items.push(
      {
        id: 'act-export',
        group: 'Quick Actions',
        title: 'Open Export Studio',
        subtitle: 'Excel (.xlsx/.csv), Power BI Star Schema + DAX, Research PDF',
        keywords: 'export excel pdf power bi dax download',
        run: () => setExportStudioOpen(true),
      },
      {
        id: 'act-copilot',
        group: 'Quick Actions',
        title: mode === 'company' ? 'Toggle CFO Assistant' : 'Toggle Gemini Analyst Panel',
        subtitle: 'Show or hide right-side AI workspace',
        keywords: 'gemini cfo ai copilot chat',
        shortcut: 'J',
        run: () => setCopilotOpen((v) => !v),
      },
      {
        id: 'act-theme',
        group: 'Quick Actions',
        title: theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        subtitle: 'Toggle institutional display polarity',
        keywords: 'theme dark light color mode',
        run: () => {
          setTheme((prev) => {
            const next = prev === 'dark' ? 'light' : 'dark';
            pushToast('info', `Theme set to ${next === 'dark' ? 'Dark' : 'Light'} mode`);
            return next;
          });
        },
      },
      {
        id: 'act-mode',
        group: 'Quick Actions',
        title: mode === 'company' ? 'Switch to Analyst Forecast (Mode 2)' : 'Switch to Company Studio (Mode 1)',
        subtitle: 'Change isolated operating mode & accent theme',
        keywords: 'mode switch studio analyst',
        run: () => handleChangeMode(mode === 'company' ? 'analysis' : 'company'),
      },
      {
        id: 'act-shortcuts',
        group: 'Quick Actions',
        title: 'Show Keyboard Shortcuts',
        subtitle: 'Open terminal keybinding reference HUD',
        keywords: 'keyboard shortcuts help keys',
        shortcut: '?',
        run: () => setShortcutsOpen(true),
      },
    );

    if (hasModeCompany) {
      for (const sc of ['bear', 'base', 'bull'] as ScenarioKey[]) {
        items.push({
          id: `act-sc-${sc}`,
          group: 'Quick Actions',
          title: `Set Scenario: ${SCENARIO_LABELS[sc]}`,
          subtitle: `Update forecast drivers for ${activeCompany.ticker}`,
          keywords: `scenario ${sc} forecast`,
          shortcut: sc === 'bear' ? '1' : sc === 'base' ? '2' : '3',
          run: () => handleSelectScenario(sc),
        });
      }
    }

    const navTargets: Array<{ key: NavKey; title: string; subtitle: string; shortcut?: string }> = [
      { key: 'dash', title: 'Dashboard', subtitle: 'Executive KPIs & charts', shortcut: 'G D' },
      { key: 'st', title: 'Statements', subtitle: '3-Statement grid & formula audit bar', shortcut: 'G S' },
      { key: 'fc', title: 'Forecast Model', subtitle: 'Driver assumptions & projections' },
      { key: 'val', title: 'Valuation & DCF', subtitle: 'Football field, sensitivity & WACC', shortcut: 'G V' },
      { key: 'ratios', title: 'Ratios & KPIs', subtitle: 'Profitability, liquidity & leverage' },
      { key: 'cmp', title: 'Peer Compare', subtitle: 'Cross-border INR/USD benchmarking' },
      { key: 'risk', title: 'Risk Analysis', subtitle: 'Leverage, covenant & stress checks' },
      { key: 'bi', title: 'Power BI Hub', subtitle: 'Star schema & DAX measures' },
      { key: 'exp', title: 'Exports Library', subtitle: 'Download history & templates' },
      { key: 'settings', title: 'Settings', subtitle: 'Currency, fiscal calendar & defaults' },
    ];

    if (mode === 'company') {
      navTargets.unshift({ key: 'up', title: 'Upload Filing / Report', subtitle: 'Ingest private PDF, Excel, or Trial Balance' });
    } else {
      navTargets.unshift(
        { key: 'hub', title: 'Ticker Hub', subtitle: 'Search NSE/BSE & NYSE/NASDAQ equities' },
        { key: 'outlook', title: 'AI Outlook & Verdict', subtitle: 'Structured Gemini investment thesis' },
        { key: 'watchlist', title: 'Watchlist', subtitle: 'Pinned tickers synced to snapshot strip' },
      );
    }

    for (const nItem of navTargets) {
      if (!isViewAllowedInMode(nItem.key, mode)) continue;
      items.push({
        id: `nav-${nItem.key}`,
        group: 'Navigation',
        title: nItem.title,
        subtitle: nItem.subtitle,
        keywords: `${nItem.title} ${nItem.subtitle} navigate go`,
        shortcut: nItem.shortcut,
        run: () => navigateToView(nItem.key),
      });
    }

    return items;
  }, [mode, companies, privateCompanies, theme, hasModeCompany, activeCompany.ticker, navigateToView, pushToast, handleChangeMode, handleSelectScenario]);

  const handleLaunchModeFromLanding = (nextMode: AppMode, initialTicker?: string) => {
    setEntered(true);
    handleChangeMode(nextMode);
    if (nextMode === 'analysis') {
      navigateToView('dash');
      if (initialTicker) {
        const cleanTicker = initialTicker.trim().toUpperCase();
        const existing = mode2Companies.find(
          (c) => c.ticker.toUpperCase() === cleanTicker || c.ticker.toUpperCase() === cleanTicker.replace('.NS', ''),
        );
        if (existing) {
          setAnalystModeActiveId(existing.id);
          setMarketStage('chart');
        } else {
          setMarketStage('markets');
        }
      } else {
        setMarketStage('markets');
      }
    } else {
      navigateToView('dash');
    }
  };

  const startTour = () => {
    setEntered(true);
    setTourStep(0);
    setTourOpen(true);
  };

  const finishTour = () => {
    setTourOpen(false);
    try {
      localStorage.setItem(TOUR_STORAGE_KEY, '1');
    } catch {
      // ignore
    }
    pushToast('success', 'Tour complete', 'Press ? anytime to replay or view shortcuts.');
  };

  if (!entered) {
    return (
      <LandingView
        userEmail={fbUser?.email ?? null}
        authBusy={authBusy}
        onSignIn={handleSignIn}
        onEnterWorkspace={handleEnterWorkspacePlan}
        onEnterTeamDealRoom={handleEnterTeamDealRoom}
        onLaunchMode={handleLaunchModeFromLanding}
        onStartTour={startTour}
      />
    );
  }

  if (mode === 'analysis' && (activeView === 'dash' || activeView === 'hub' || activeView === 'watchlist')) {
    if (marketStage === 'markets') {
      return (
        <>
          <MarketsHome
            quotes={marketEngine.quotes}
            flashIds={marketEngine.flashIds}
            clock={marketEngine.clock}
            marketStatus={marketEngine.marketStatus}
            paused={marketEngine.paused}
            onTogglePaused={marketEngine.togglePaused}
            theme={theme}
            onToggleTheme={() =>
              setTheme((prev) => {
                const next = prev === 'dark' ? 'light' : 'dark';
                pushToast('info', `Switched to ${next === 'dark' ? 'Dark' : 'Light'} mode`, undefined, undefined, undefined, 2000);
                return next;
              })
            }
            watchlistIds={mode2WatchlistIds}
            onToggleWatchlist={handleToggleMode2Watchlist}
            onOpenSuperchart={(id) => {
              setAnalystModeActiveId(id);
              setMarketStage('chart');
              const selected = mode2Companies.find((c) => c.id === id);
              if (selected) {
                const key = buildBriefCacheKey(selected.ticker, selected.assumptions.sc);
                if (!briefCache[key]) {
                  autoBriefTriggeredRef.current.add(key);
                  void fetchInvestmentBrief(selected);
                }
              }
            }}
            onChangeMode={handleChangeMode}
            chatMessages={analystChatMessages}
            chatBusy={chatBusy}
            onAskGemini={handleAskCopilot}
            onExitToLanding={() => setEntered(false)}
          />
          <ToastStack toasts={toasts} onDismiss={dismissToast} position="top-center" />
        </>
      );
    }

    return (
      <>
        <TradingViewTerminal
          company={activeMode2Entity}
          companies={mode2Companies}
          watchlistIds={mode2WatchlistIds}
          theme={theme}
          onBackToMarkets={() => setMarketStage('markets')}
          liveQuotes={marketEngine.quotes}
          liveFlashIds={marketEngine.flashIds}
          onToggleTheme={() =>
            setTheme((prev) => {
              const next = prev === 'dark' ? 'light' : 'dark';
              pushToast('info', `Switched to ${next === 'dark' ? 'Dark' : 'Light'} mode`, undefined, undefined, undefined, 2000);
              return next;
            })
          }
          onChangeMode={handleChangeMode}
          onSelectCompany={(id) => {
            setAnalystModeActiveId(id);
            const selected = mode2Companies.find((c) => c.id === id);
            if (selected) {
              const key = buildBriefCacheKey(selected.ticker, selected.assumptions.sc);
              if (!briefCache[key]) {
                autoBriefTriggeredRef.current.add(key);
                void fetchInvestmentBrief(selected);
              }
            }
          }}
          onToggleWatchlist={handleToggleMode2Watchlist}
          onUpdateAssumptions={handleUpdateAssumptions}
          onNavigateView={navigateToView}
          onOpenResearchMemo={() => setReportModalOpen(true)}
          onExitToLanding={() => setEntered(false)}
          searchModalOpen={commandPaletteOpen}
          onSetSearchModalOpen={setCommandPaletteOpen}
          copilotOpen={copilotOpen}
          onToggleCopilot={(next) => setCopilotOpen((v) => (typeof next === 'boolean' ? next : !v))}
          copilotWidth={copilotWidth}
          onStartResizeCopilot={() => setResizingCopilot(true)}
          onResetCopilotWidth={() => setCopilotWidth(396)}
          chatMessages={analystChatMessages}
          chatBusy={chatBusy}
          onAskCopilot={handleAskCopilot}
          copilotInputRef={copilotInputRef}
          geminiPulse={geminiPulse}
          scrollTargetMessageId={scrollTargetMessageId}
          investmentBrief={activeBrief}
          briefLoading={activeBriefLoading}
          briefError={activeBriefError}
          briefDismissed={activeBriefDismissed}
          onRefreshBrief={() => {
            setDismissedBriefKeys((prev) => ({ ...prev, [activeBriefKey]: false }));
            autoBriefTriggeredRef.current.add(activeBriefKey);
            void fetchInvestmentBrief(activeMode2Entity, true);
          }}
          onDismissBrief={() => {
            setDismissedBriefKeys((prev) => ({ ...prev, [activeBriefKey]: true }));
          }}
          onShowBrief={() => {
            setDismissedBriefKeys((prev) => ({ ...prev, [activeBriefKey]: false }));
          }}
          onContinueAnalysis={handleContinueAnalysisInGemini}
        />

        <ResearchReportModal
          open={reportModalOpen}
          company={activeAnalystEntity}
          allCompanies={companies}
          mode="analysis"
          investmentBrief={activeBrief}
          onClose={() => setReportModalOpen(false)}
          onDownloadPdf={() => handleExport('pdf')}
        />

        <ExportStudioModal
          open={exportStudioOpen}
          company={activeAnalystEntity}
          onClose={() => setExportStudioOpen(false)}
          onExport={handleExport}
          onPreviewPdf={() => setReportModalOpen(true)}
        />

        <KeyboardShortcutsModal
          open={shortcutsOpen}
          onClose={() => setShortcutsOpen(false)}
          onStartTour={startTour}
        />

        <ToastStack toasts={toasts} onDismiss={dismissToast} position="top-center" />
      </>
    );
  }

  return (
    <div
      data-mode={mode}
      className={`workspace-shell grid min-h-screen md:h-screen grid-rows-[auto_auto_1fr] md:grid-rows-[auto_1fr] transition-[grid-template-columns,background-color] duration-200 ${
        copilotOpen
          ? sidebarCollapsed
            ? 'grid-cols-1 md:grid-cols-[64px_1fr] xl:grid-cols-[64px_1fr_360px]'
            : 'grid-cols-1 md:grid-cols-[256px_1fr] xl:grid-cols-[256px_1fr_360px]'
          : sidebarCollapsed
            ? 'grid-cols-1 md:grid-cols-[64px_1fr]'
            : 'grid-cols-1 md:grid-cols-[256px_1fr]'
      }`}
      style={{
        color: 'var(--text-primary)',
        gridTemplateColumns:
          isXlViewport && copilotOpen
            ? `${sidebarCollapsed ? 64 : 256}px minmax(0, 1fr) ${copilotWidth}px`
            : undefined,
      }}
    >
      {/* Crisp 56px Sticky Glassmorphic Header */}
      <header
        className={`col-span-full sticky top-0 z-40 min-h-[56px] px-4 py-2 flex flex-wrap lg:grid lg:grid-cols-[auto_minmax(220px,1fr)_auto] items-center gap-2 lg:gap-3 border-b transition-colors duration-200 backdrop-blur-md ${
          headerScrolled ? 'shadow-[0_4px_20px_rgba(0,0,0,0.18)]' : ''
        }`}
        style={{
          background: 'var(--header-glass)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {/* Left Zone: Geometric Wordmark, Mode Badge Pill & Active Ticker */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setEntered(false)}
            className="inline-flex items-center gap-2 bg-transparent border-0 p-0 cursor-pointer whitespace-nowrap shrink-0 group"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect
                x="2"
                y="2"
                width="20"
                height="20"
                rx="5"
                fill="var(--mode-accent-soft)"
                stroke="var(--mode-accent-border)"
                strokeWidth="1.25"
              />
              <path
                d="M7 15.5L10.5 11.5L13.5 13.5L17 8.5"
                stroke="var(--mode-accent)"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="17" cy="8.5" r="1.4" fill="var(--mode-accent)" />
            </svg>
            <span
              className="brand-serif text-[19px] tracking-[-0.025em] font-semibold"
              style={{ color: 'var(--tx-strong)' }}
            >
              Finlytics
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleChangeMode(mode === 'company' ? 'analysis' : 'company')}
            title="Switch operating mode (M)"
            className="btn-tactile hidden sm:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-200"
            style={{
              background: 'var(--mode-accent-soft)',
              borderColor: 'var(--mode-accent-border)',
              color: 'var(--mode-accent-text)',
            }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ background: 'var(--mode-accent)' }}
              aria-hidden="true"
            />
            {mode === 'company' ? 'Company Studio' : 'Analyst Forecast'}
            <kbd className="hidden lg:inline-flex items-center justify-center rounded border border-current/25 px-1 text-[9px] font-mono leading-tight opacity-70">
              M
            </kbd>
          </button>

          {mode === 'analysis' && (
            <div
              className="hidden md:flex items-center rounded-[6px] border px-2.5 h-[30px] gap-1.5 max-w-[210px] min-w-0"
              style={{ background: 'var(--panel)', borderColor: 'var(--line)' }}
              title={`${activeCompany.name} · ${activeCompany.accountingStandard} · ${activeCompany.reportingBasis} · ${getCurrencySymbol(activeCompany.currency)} ${activeCompany.unitLabel}`}
            >
              <select
                aria-label="Active company"
                value={activeCompany.id}
                onChange={(e) => setAnalystModeActiveId(e.target.value)}
                className="bg-transparent border-0 text-[11.5px] font-medium focus:outline-none cursor-pointer truncate min-w-0"
                style={{ color: 'var(--tx-strong)' }}
              >
                {companies.map((c) => (
                  <option
                    key={c.id}
                    value={c.id}
                    style={{ background: theme === 'light' ? '#ffffff' : '#111114', color: theme === 'light' ? '#0f172a' : '#f1f5f9' }}
                  >
                    {c.ticker} · {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Center Zone: Strictly Isolated Action Bar (Mode 1) vs Global Command Search (Mode 2) */}
        <div className="order-3 lg:order-none w-full lg:w-auto min-w-0 flex justify-center">
          {mode === 'company' ? (
            <div
              aria-label="Company Studio Action Bar"
              className="w-full max-w-2xl flex flex-wrap xl:flex-nowrap items-center justify-center sm:justify-between gap-2 px-2.5 py-1.5 rounded-[8px] border"
              style={{ background: 'var(--panel)', borderColor: 'var(--mode-accent-border)' }}
            >
              <div className="flex items-center gap-2 min-w-0 shrink">
                <button
                  type="button"
                  onClick={() => navigateToView('up')}
                  className="btn pri text-xs py-1 px-2.5 shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Report
                </button>

                <select
                  aria-label="Private company workspace"
                  value={activeCompanyModeEntity?.id ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCompanyModeActiveId(val || null);
                  }}
                  className="fs-select text-xs h-[30px] max-w-[190px] min-w-[140px] truncate"
                  style={{ padding: '2px 8px' }}
                >
                  <option value="">Select private report…</option>
                  {privateCompanies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.ticker})
                    </option>
                  ))}
                </select>
              </div>

              <span
                title={auditStatus.detail}
                className="font-mono tabular-nums inline-flex items-center gap-1.5 rounded-[5px] border px-2.5 py-0.5 text-[10.5px] font-medium whitespace-nowrap"
                style={{
                  background:
                    auditStatus.status === 'balanced'
                      ? 'rgba(16,185,129,0.12)'
                      : auditStatus.status === 'warning'
                        ? 'rgba(244,63,94,0.12)'
                        : 'var(--bg-elevated)',
                  borderColor:
                    auditStatus.status === 'balanced'
                      ? 'rgba(16,185,129,0.35)'
                      : auditStatus.status === 'warning'
                        ? 'rgba(244,63,94,0.4)'
                        : 'var(--border-subtle)',
                  color:
                    auditStatus.status === 'balanced'
                      ? '#34d399'
                      : auditStatus.status === 'warning'
                        ? '#fb7185'
                        : 'var(--text-secondary)',
                }}
              >
                {auditStatus.status === 'balanced' ? (
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                ) : auditStatus.status === 'warning' ? (
                  <ShieldAlert className="w-3 h-3 shrink-0" />
                ) : (
                  <FileSpreadsheet className="w-3 h-3 shrink-0" />
                )}
                {auditStatus.status !== 'unverified' && (
                  <span className="hidden xl:inline">Assets = Liabilities + Equity ·</span>
                )}{' '}
                {auditStatus.label}
              </span>
            </div>
          ) : (
            <MarketSearchBar
              companies={companies}
              activeCompanyId={activeAnalystEntity.id}
              activeCompanyTicker={activeAnalystEntity.ticker}
              watchlistIds={watchlistIds}
              onToggleWatchlist={handleToggleWatchlist}
              onSelectWorkspaceCompany={(id) => {
                setAnalystModeActiveId(id);
                const selected = companies.find((c) => c.id === id);
                if (selected) {
                  navigateToView('dash');
                  const key = buildBriefCacheKey(selected.ticker, selected.assumptions.sc);
                  if (!briefCache[key]) {
                    autoBriefTriggeredRef.current.add(key);
                    void fetchInvestmentBrief(selected);
                  }
                }
              }}
              onLoadedWebCompany={handleLoadedWebCompany}
              onAskCopilot={handleAskCopilot}
              onUploadReport={() => {
                handleChangeMode('company');
                navigateToView('up');
              }}
              theme={theme}
            />
          )}
        </div>

        {/* Right Zone: Scenario, Currency, Sliding Theme Toggle, Gemini/CFO, Export, Auth */}
        <div className="order-2 lg:order-none ml-auto lg:ml-0 flex items-center gap-1.5 shrink-0">
          {hasModeCompany && (
            <>
              <div className="hidden xl:block">
                <div className="seg" role="group" aria-label="Forecast scenario">
                  {(['bear', 'base', 'bull'] as ScenarioKey[]).map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      title={SCENARIO_LABELS[sc]}
                      className={`btn text-[11px] h-[26px] px-2 ${activeCompany.assumptions.sc === sc ? 'act' : ''}`}
                      onClick={() => handleSelectScenario(sc)}
                    >
                      {sc === 'bear' ? 'Bear' : sc === 'bull' ? 'Bull' : 'Base'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="hidden sm:block xl:hidden">
                <select
                  aria-label="Forecast scenario"
                  value={activeCompany.assumptions.sc}
                  onChange={(e) => handleSelectScenario(e.target.value as ScenarioKey)}
                  className="fs-select text-[11.5px] h-[30px]"
                  style={{ padding: '2px 8px' }}
                >
                  {(['bear', 'base', 'bull'] as ScenarioKey[]).map((sc) => (
                    <option key={sc} value={sc}>
                      {SCENARIO_LABELS[sc]}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {/* Compact Currency Toggle (INR / USD) */}
          <div className="hidden 2xl:inline-flex seg" role="group" aria-label="Display currency">
            {(['INR', 'USD'] as const).map((curr) => (
              <button
                key={curr}
                type="button"
                className={`btn num text-[10.5px] h-[26px] px-2 ${
                  userSettings.preferredCurrency === curr ? 'act' : ''
                }`}
                onClick={() => setUserSettings((prev) => ({ ...prev, preferredCurrency: curr }))}
              >
                {curr === 'INR' ? '₹ INR' : '$ USD'}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-tactile text-xs h-[30px] px-2 gap-1.5"
            onClick={() => setCommandPaletteOpen(true)}
            title="Open Global Command Palette (⌘K / Ctrl+K)"
            aria-label="Open Global Command Palette"
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
            <kbd className="hidden xl:inline-flex items-center rounded border border-white/15 px-1 py-0.2 text-[9.5px] font-mono text-[var(--text-muted)]">
              ⌘K
            </kbd>
          </button>

          <button
            type="button"
            className="btn text-xs h-[30px] w-[30px] p-0"
            onClick={() => setShortcutsOpen(true)}
            title="Keyboard shortcuts (?)"
            aria-label="Open keyboard shortcuts"
          >
            <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            className={`btn text-[11px] h-[30px] px-2 hidden lg:inline-flex items-center gap-1 ${
              (userSettings.density ?? 'comfortable') === 'compact' ? 'act' : ''
            }`}
            onClick={() =>
              setUserSettings((prev) => {
                const next = (prev.density ?? 'comfortable') === 'compact' ? 'comfortable' : 'compact';
                pushToast('info', `Table density: ${next === 'compact' ? 'Compact' : 'Comfortable'}`);
                return { ...prev, density: next };
              })
            }
            title="Toggle Table Density (Comfortable / Compact)"
            aria-label="Toggle table density"
          >
            <Rows3 className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden 2xl:inline">
              {(userSettings.density ?? 'comfortable') === 'compact' ? 'Compact' : 'Comfy'}
            </span>
          </button>

          <ThemeSliderToggle
            theme={theme}
            onToggle={() =>
              setTheme((prev) => {
                const next = prev === 'dark' ? 'light' : 'dark';
                pushToast('info', `Switched to ${next === 'dark' ? 'Dark' : 'Light'} mode`);
                return next;
              })
            }
          />

          <button
            type="button"
            className={`btn btn-tactile btn-gemini-pulse text-xs h-[30px] px-2.5 gap-1.5 ${copilotOpen ? 'act' : ''}`}
            onClick={() => setCopilotOpen((v) => !v)}
            title={mode === 'company' ? 'Toggle CFO Assistant (G)' : 'Toggle Gemini (G)'}
            aria-label={mode === 'company' ? 'Toggle CFO Assistant panel' : 'Toggle Gemini panel'}
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0 transition-opacity"
              style={{
                background: copilotOpen ? 'var(--mode-accent)' : 'var(--text-muted)',
                opacity: copilotOpen ? 1 : 0.45,
              }}
              aria-hidden="true"
            />
            {mode === 'company' ? 'CFO AI' : 'Gemini'}
            <kbd className="hidden xl:inline-flex items-center justify-center rounded border border-white/15 px-1 text-[9.5px] font-mono text-[var(--text-muted)] leading-tight">
              G
            </kbd>
          </button>

          {mode === 'company' && (
            <button
              type="button"
              onClick={() => setTearSheetOpen(true)}
              className="btn btn-tactile hidden md:inline-flex items-center gap-1.5 text-xs h-[30px] px-2.5 border border-[#6366F1]/40 bg-[#6366F1]/14 hover:bg-[#6366F1]/24 text-[#a5b4fc]"
              title="Open 1-page printable CFO Boardroom Tear-Sheet"
            >
              Export Boardroom Tear-Sheet
            </button>
          )}

          <button
            type="button"
            className="btn btn-export-drop text-xs h-[30px] px-2.5"
            onClick={() => setExportStudioOpen(true)}
          >
            Export
          </button>

          {fbUser ? (
            <button
              type="button"
              className="btn btn-tactile-press text-xs h-[30px] px-2.5"
              onClick={handleSignOut}
              title={`Signed in as ${fbUser.email}`}
            >
              Sign out
            </button>
          ) : (
            <button
              type="button"
              className="btn pri btn-shimmer text-xs h-[30px] px-3"
              onClick={handleSignIn}
              disabled={authBusy}
            >
              {authBusy ? '…' : 'Sign in'}
            </button>
          )}
        </div>
      </header>

      {/* Mode-Aware Collapsible Accordion Sidebar */}
      <SidebarNav
        mode={mode}
        onChangeMode={handleChangeMode}
        activeView={activeView}
        onSelectView={navigateToView}
        expandedSections={expandedSections}
        onToggleSection={handleToggleSection}
        watchlistCount={watchlistIds.length}
        collapsed={sidebarCollapsed}
        onToggleCollapsed={() => setSidebarCollapsed((v) => !v)}
      />

      {/* Main Content */}
      <main
        className="overflow-auto px-4 pt-4 pb-12 min-w-0"
        onScroll={(e) => setHeaderScrolled(e.currentTarget.scrollTop > 8)}
      >
        <ErrorBoundary moduleName="Workspace View" resetKey={`${mode}:${activeView}:${activeCompany.id}`}>
        {workspaceNotice && !noticeDismissed && (
          <div
            className="panel pb mb-3 flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--mode-accent-border)', background: 'var(--surface)' }}
          >
            <span className="text-xs" style={{ color: 'var(--tx-strong)' }}>{workspaceNotice}</span>
            <button
              type="button"
              className="btn text-xs py-0.5 px-2"
              onClick={dismissWorkspaceNotice}
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Lightweight Market Snapshot Strip (Mode 2 Only; synced with Watchlist state) */}
        {mode === 'analysis' && (() => {
          const pinnedCompanies = companies.filter((c) => watchlistIds.includes(c.id));
          if (activeView === 'watchlist' && pinnedCompanies.length === 0) {
            return (
              <div
                aria-label="Empty snapshot strip prompt"
                className="mb-3 rounded-[6px] border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
                style={{
                  borderColor: 'var(--line)',
                  background: 'var(--surface)',
                  color: 'var(--mut)',
                }}
              >
                <span>Search or pin a company to view its live snapshot</span>
                <button
                  type="button"
                  className="btn text-[11px] py-1 px-2.5"
                  onClick={() => navigateToView('hub')}
                >
                  Browse Tickers
                </button>
              </div>
            );
          }
          const snapshotCompany =
            activeView === 'watchlist'
              ? pinnedCompanies.find((c) => c.id === activeCompany.id) ?? pinnedCompanies[0]
              : activeCompany;
          return (
            <MarketSnapshotStrip
              company={snapshotCompany}
              isWatchlisted={watchlistIds.includes(snapshotCompany.id)}
              onToggleWatchlist={handleToggleWatchlist}
              onOpenOutlook={handleOpenSnapshotOutlook}
            />
          );
        })()}

        {/* Mode 1 Empty-State Onboarding Card when no private company is active */}
        {mode === 'company' && !activeCompanyModeEntity && !['up', 'glossary', 'settings'].includes(activeView) ? (
          <div className="max-w-2xl mx-auto my-8 panel p-8 text-center space-y-5" aria-label="Company Studio Onboarding">
            <div
              className="w-12 h-12 rounded-xl border flex items-center justify-center mx-auto"
              style={{
                background: 'var(--mode-accent-soft)',
                borderColor: 'var(--mode-accent-border)',
                color: 'var(--mode-accent-text)',
              }}
            >
              <FileSpreadsheet className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h2>Company Reporting Studio</h2>
              <p className="text-[13.5px] leading-relaxed max-w-lg mx-auto m-0" style={{ color: 'var(--mut)' }}>
                Upload your private Balance Sheet, P&amp;L, or Trial Balance (PDF or Excel) to build an audited three-statement model and run private CFO commands — completely isolated from public stock tickers.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                className="btn pri text-xs py-2 px-4"
                onClick={() => navigateToView('up')}
              >
                <Upload className="w-3.5 h-3.5" />
                Upload PDF / Excel Report
              </button>
              <button
                type="button"
                className="btn text-xs py-2 px-4"
                onClick={() => {
                  const demo = privateCompanies[0] ?? DEMO_COMPANIES[0];
                  setCompanyModeActiveId(demo.id);
                  setWorkspaceNotice(`Loaded private demo workspace: ${demo.name} (${demo.ticker}).`);
                }}
              >
                Load Private Demo (SIL)
              </button>
            </div>
          </div>
        ) : (
        <>
        {activeView === 'dash' && (
          <DashboardView
            company={activeCompany}
            mode={mode}
            showBriefCard={mode === 'analysis' && !activeBriefDismissed}
            investmentBrief={activeBrief}
            briefLoading={activeBriefLoading}
            briefError={activeBriefError}
            onRefreshBrief={() => {
              setDismissedBriefKeys((prev) => ({ ...prev, [activeBriefKey]: false }));
              autoBriefTriggeredRef.current.add(activeBriefKey);
              void fetchInvestmentBrief(activeCompany, true);
            }}
            onDismissBrief={() => {
              setDismissedBriefKeys((prev) => ({ ...prev, [activeBriefKey]: true }));
            }}
            onShowBrief={() => {
              setDismissedBriefKeys((prev) => ({ ...prev, [activeBriefKey]: false }));
            }}
            onContinueAnalysis={handleContinueAnalysisInGemini}
            onAskCopilot={handleAskCopilot}
            onOpenForensics={() => navigateToView('ratios')}
            onOpenResearchMemo={() => setReportModalOpen(true)}
          />
        )}
        {activeView === 'up' && (
          <div className="space-y-3">
            {mode === 'analysis' && (
              <div className="panel pb flex flex-wrap items-center justify-between gap-2 border-white/[0.12] bg-[#111114]">
                <span className="text-xs text-[#cbd5e1]">
                  You are currently browsing in Analysis Mode (Mode 2). Switch to Workspace (Company Mode) to manage private company filings and internal drafts.
                </span>
                <button
                  type="button"
                  className="btn pri text-xs py-1 px-2.5"
                  onClick={() => handleChangeMode('company')}
                >
                  Switch to Workspace
                </button>
              </div>
            )}
            <UploadView onComplete={handleUploadComplete} />
          </div>
        )}
        {activeView === 'hub' && (
          <TickerHubView
            companies={companies}
            activeCompanyId={activeCompany.id}
            watchlistIds={watchlistIds}
            onToggleWatchlist={handleToggleWatchlist}
            onSelectCompany={(id, targetView) => {
              setActiveCompanyId(id);
              navigateToView(targetView ?? 'dash');
            }}
            onLoadedWebCompany={handleLoadedWebCompany}
          />
        )}
        {activeView === 'filings' && (
          <FilingsLibraryView
            company={activeCompany}
            onGoToUpload={() => {
              handleChangeMode('company');
              navigateToView('up');
            }}
            onGoToHub={() => navigateToView('hub')}
          />
        )}
        {activeView === 'watchlist' && (
          <WatchlistView
            companies={companies}
            watchlistIds={watchlistIds}
            onToggleWatchlist={handleToggleWatchlist}
            onSelectCompany={(id, targetView) => {
              setActiveCompanyId(id);
              navigateToView(targetView);
            }}
            onGoToHub={() => navigateToView('hub')}
          />
        )}

        {activeView === 'st' && (
          <StatementsView
            company={activeCompany}
            editedKeys={activeEdits}
            onCellChange={handleCellChange}
            onResetEdits={handleResetEdits}
            comments={comments.filter((c) => !activeCompany.dbId || c.companyId === activeCompany.dbId)}
            onAddComment={handleAddComment}
            isSignedIn={Boolean(fbUser)}
            onSignIn={handleSignIn}
            fiscalCalendar={userSettings.fiscalCalendar}
            resetNotice={resetNotice}
          />
        )}
        {activeView === 'ratios' && (
          <RatiosKpiView company={activeCompany} mode={mode} onAskCopilot={handleAskCopilot} />
        )}
        {activeView === 'common' && <CommonSizeView company={activeCompany} />}
        {activeView === 'segments' && (
          <SegmentBreakdownView company={activeCompany} onAskCopilot={handleAskCopilot} />
        )}
        {activeView === 'shareholding' && <ShareholdingView company={activeCompany} />}
        {activeView === 'concall' && (
          <EarningsConcallView company={activeCompany} onAskCopilot={handleAskCopilot} />
        )}
        {activeView === 'fc' && (
          <ForecastView
            company={activeCompany}
            onUpdateAssumptions={handleUpdateAssumptions}
            onOpenOutlook={mode === 'analysis' ? () => navigateToView('outlook') : undefined}
          />
        )}
        {activeView === 'val' && (
          <ValuationView
            company={activeCompany}
            onUpdateAssumptions={handleUpdateAssumptions}
            onOpenOutlook={mode === 'analysis' ? () => navigateToView('outlook') : undefined}
            onOpenResearchMemo={() => setReportModalOpen(true)}
            onAskCopilot={(prompt) => {
              setCopilotOpen(true);
              handleAskCopilot(prompt);
            }}
          />
        )}
        {activeView === 'cmp' && (
          <CompareView
            company={activeCompany}
            allCompanies={companies}
            preferredCurrency={userSettings.preferredCurrency}
            defaultUsdInrRate={userSettings.usdInrRate}
            onUpdateUsdInrRate={(rate) => setUserSettings((prev) => ({ ...prev, usdInrRate: rate }))}
            onAddPeerCompanies={handleAddPeerCompanies}
            onSelectCompany={(id) => {
              setActiveCompanyId(id);
              navigateToView('dash');
            }}
            onAskCopilot={handleAskCopilot}
          />
        )}

        {activeView === 'outlook' && (
          <OutlookView
            company={activeCompany}
            onJumpToView={(target) => navigateToView(target)}
          />
        )}
        {activeView === 'risk' && <RiskView company={activeCompany} />}
        {activeView === 'redflags' && <RedFlagsAuditView company={activeCompany} />}
        {activeView === 'analyst' && (
          <AiAnalystView
            company={activeCompany}
            messages={activeChatMessages}
            busy={chatBusy}
            onAsk={handleAskCopilot}
          />
        )}
        {activeView === 'auditlog' && (
          <FormulaAuditLogView company={activeCompany} editedKeys={activeEdits} />
        )}
        {activeView === 'bi' && (
          <PowerBiView
            company={activeCompany}
            onSelectScenario={handleSelectScenario}
            onDownloadDataset={() => handleExport('pbi')}
            onDownloadDax={() => handleExport('dax')}
          />
        )}
        {activeView === 'templates' && <ExcelTemplatesView company={activeCompany} />}
        {activeView === 'exp' && (
          <ExportView
            company={activeCompany}
            lastStatus={exportStatus}
            onExport={handleExport}
            onPreviewReport={() => setReportModalOpen(true)}
            exportHistory={exportHistory}
          />
        )}
        </>
        )}

        {activeView === 'glossary' && <GlossaryGuideView />}
        {activeView === 'settings' && (
          <SettingsView
            settings={userSettings}
            onUpdateSettings={(patch) => setUserSettings((prev) => ({ ...prev, ...patch }))}
            onChangeMode={handleChangeMode}
          />
        )}
        </ErrorBoundary>
      </main>

      {/* Docked / Responsive Resizable Gemini / CFO Drawer */}
      {copilotOpen && (
        <div className="fixed xl:static right-0 top-[56px] bottom-0 w-[min(396px,100%)] xl:w-auto z-20 min-h-0 flex">
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize Gemini panel (double-click to reset)"
            title="Drag to resize · double-click to reset"
            onPointerDown={(e) => {
              e.preventDefault();
              setResizingCopilot(true);
            }}
            onDoubleClick={() => setCopilotWidth(396)}
            className={`hidden xl:flex w-1.5 -ml-0.5 shrink-0 cursor-col-resize items-center justify-center transition-colors group z-30 ${
              resizingCopilot ? 'bg-[var(--mode-accent)]/60' : 'hover:bg-[var(--mode-accent)]/35'
            }`}
          >
            <span className="h-8 w-0.5 rounded-full bg-[var(--border-strong)] group-hover:bg-[var(--mode-accent)]" />
          </div>
          <div className="flex-1 min-w-0 min-h-0 h-full">
            <ErrorBoundary moduleName={mode === 'company' ? 'CFO Assistant' : 'Gemini Analyst'} resetKey={mode} compact>
              <CopilotPanel
                mode={mode}
                messages={activeChatMessages}
                onAsk={handleAskCopilot}
                busy={chatBusy}
                yearCount={activeCompany.years.length}
                hasActiveCompany={hasModeCompany}
                activeCompanyLabel={hasModeCompany ? activeCompany.ticker || activeCompany.name : undefined}
                onApplyChanges={handleApplyCfoChanges}
                onDiscardChanges={handleDiscardCfoChanges}
                onUndoChanges={handleUndoCfoChanges}
                inputRef={copilotInputRef}
                highlightPulse={geminiPulse}
                scrollTargetMessageId={scrollTargetMessageId}
                onClose={() => setCopilotOpen(false)}
              />
            </ErrorBoundary>
          </div>
        </div>
      )}

      <ResearchReportModal
        open={reportModalOpen}
        company={activeCompany}
        allCompanies={companies}
        mode={mode}
        investmentBrief={mode === 'analysis' ? activeBrief : null}
        onClose={() => setReportModalOpen(false)}
        onDownloadPdf={() => handleExport('pdf')}
      />

      <GlobalCommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        items={paletteItems}
        showExchangeFilters={mode === 'analysis'}
        placeholder={
          mode === 'company'
            ? 'Search private reports, quick actions, or views…'
            : 'Search symbols, company names, actions, or views…'
        }
      />

      <ExportStudioModal
        open={exportStudioOpen}
        company={activeCompany}
        onClose={() => setExportStudioOpen(false)}
        onExport={handleExport}
        onPreviewPdf={() => setReportModalOpen(true)}
      />

      {mode === 'company' && (
        <ExecutiveTearSheetModal
          open={tearSheetOpen}
          company={activeCompany}
          chatMessages={companyChatMessages}
          onClose={() => setTearSheetOpen(false)}
        />
      )}

      <KeyboardShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        onStartTour={startTour}
      />

      <WalkthroughTour
        open={tourOpen}
        stepIndex={tourStep}
        onNext={() => setTourStep((s) => Math.min(4, s + 1))}
        onPrev={() => setTourStep((s) => Math.max(0, s - 1))}
        onSkip={() => setTourOpen(false)}
        onFinish={finishTour}
        onSelectStepView={(idx) => {
          if (idx === 2) navigateToView('st');
          else if (idx === 3) navigateToView('val');
          else if (idx === 4) setCopilotOpen(true);
        }}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
