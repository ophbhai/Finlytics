import { useEffect, useState } from 'react';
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
  getSectionForNavKey,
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

const LS_MODE_KEY = 'finsight_mode_v1';
const LS_SECTIONS_KEY = 'finsight_sections_v1';
const LS_WATCHLIST_KEY = 'finsight_watchlist_v1';
const LS_SETTINGS_KEY = 'finsight_settings_v1';
const LS_PLAN_KEY = 'finsight_plan_v1';

function readInitialPlan(): PlanTier {
  if (typeof window === 'undefined') return 'pro';
  const saved = window.localStorage.getItem(LS_PLAN_KEY);
  return saved === 'trial' || saved === 'pro' || saved === 'team' ? saved : 'pro';
}

function buildInitialBaselines(list: CompanyProfile[]): Record<string, FinancialInputs> {
  const map: Record<string, FinancialInputs> = {};
  for (const c of list) {
    map[c.id] = structuredClone(c.inputs);
  }
  return map;
}

const INITIAL_CHAT: ChatMessage[] = [
  {
    id: 'welcome',
    role: 'a',
    text: 'I can answer from the uploaded statements, with page references and FACT vs INTERPRETATION labels. Ask about margins, debt, cash flow, or risks.',
  },
];

function readInitialSettings(): UserSettings {
  if (typeof window === 'undefined') return DEFAULT_USER_SETTINGS;
  try {
    const raw = window.localStorage.getItem(LS_SETTINGS_KEY);
    if (!raw) return DEFAULT_USER_SETTINGS;
    return { ...DEFAULT_USER_SETTINGS, ...(JSON.parse(raw) as Partial<UserSettings>) };
  } catch {
    return DEFAULT_USER_SETTINGS;
  }
}

function readInitialMode(defaultMode: AppMode): AppMode {
  if (typeof window === 'undefined') return defaultMode;
  const saved = window.localStorage.getItem(LS_MODE_KEY);
  return saved === 'analysis' || saved === 'company' ? saved : defaultMode;
}

function readInitialExpandedSections(mode: AppMode): Record<SectionKey, boolean> {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(LS_SECTIONS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Record<SectionKey, boolean>>;
        return {
          workspace: parsed.workspace ?? mode === 'company',
          analysis: parsed.analysis ?? mode === 'analysis',
          intelligence: parsed.intelligence ?? mode === 'analysis',
          system: parsed.system ?? false,
        };
      }
    } catch {
      // fall through to mode defaults
    }
  }
  return {
    workspace: mode === 'company',
    analysis: mode === 'analysis',
    intelligence: mode === 'analysis',
    system: false,
  };
}

function readInitialWatchlist(): string[] {
  if (typeof window === 'undefined') return [DEMO_COMPANIES[0].id];
  try {
    const raw = window.localStorage.getItem(LS_WATCHLIST_KEY);
    if (!raw) return [DEMO_COMPANIES[0].id];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [DEMO_COMPANIES[0].id];
  } catch {
    return [DEMO_COMPANIES[0].id];
  }
}

export default function App() {
  const [userSettings, setUserSettings] = useState<UserSettings>(() => readInitialSettings());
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
  const [activeCompanyId, setActiveCompanyId] = useState<string>(DEMO_COMPANIES[0].id);
  const [editedMap, setEditedMap] = useState<Record<string, Set<string>>>({});
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [comments, setComments] = useState<
    Array<{ id: number; companyId: number; targetRef: string; body: string; authorEmail: string; createdAt: string }>
  >([]);
  const [exportHistory, setExportHistory] = useState<
    Array<{ id: number; exportType: string; fileName: string; createdAt: string }>
  >([]);
  const [configuredProviders, setConfiguredProviders] = useState<string[]>([]);

  const [fbUser, setFbUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [workspaceNotice, setWorkspaceNotice] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);

  const [provider, setProvider] = useState('gemini');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(INITIAL_CHAT);
  const [chatBusy, setChatBusy] = useState(false);

  const activeCompany = companies.find((c) => c.id === activeCompanyId) ?? companies[0];
  const activeEdits = editedMap[activeCompany.id] ?? new Set<string>();

  // Global pointer spotlight coordinates on all .btn elements
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest?.('.btn') as HTMLElement | null;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      btn.style.setProperty('--x', `${e.clientX - rect.left}px`);
      btn.style.setProperty('--y', `${e.clientY - rect.top}px`);
    };
    document.addEventListener('pointermove', onPointerMove);
    return () => document.removeEventListener('pointermove', onPointerMove);
  }, []);

  // Sync URL hash
  useEffect(() => {
    if (entered && typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${activeView}`);
    }
  }, [activeView, entered]);

  // Collapse overlay Copilot drawer automatically when viewport narrows below xl
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 1279px)');
    const onChange = (e: MediaQueryListEvent) => {
      if (e.matches) setCopilotOpen(false);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Persist mode, expanded accordion sections, watchlist, and settings
  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(LS_MODE_KEY, mode);
  }, [mode]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(LS_SECTIONS_KEY, JSON.stringify(expandedSections));
  }, [expandedSections]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(LS_WATCHLIST_KEY, JSON.stringify(watchlistIds));
  }, [watchlistIds]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(LS_SETTINGS_KEY, JSON.stringify(userSettings));
  }, [userSettings]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(LS_PLAN_KEY, selectedPlan);
  }, [selectedPlan]);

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
          setActiveCompanyId(data.companies[0].id);
          const nextEdits: Record<string, Set<string>> = {};
          for (const c of data.companies) {
            nextEdits[c.id] = new Set<string>(c.editedKeys ?? []);
          }
          setEditedMap(nextEdits);
          setComments(data.comments ?? []);
          setExportHistory(data.exports ?? []);
        }
        const connResp = await authFetch('/api/ai/connectors');
        if (connResp.ok) {
          const connData = await connResp.json();
          setConfiguredProviders(
            (connData.connectors ?? []).filter((x: { hasKey: boolean }) => x.hasKey).map((x: { provider: string }) => x.provider),
          );
        }
      } catch (err) {
        console.error('Failed to hydrate workspace:', err);
      }
    });
    return () => unsub();
  }, []);

  const navigateToView = (nextView: NavKey) => {
    const parentSection = getSectionForNavKey(nextView);
    setActiveView(nextView);
    setExpandedSections((prev) => (prev[parentSection] ? prev : { ...prev, [parentSection]: true }));
  };

  const handleChangeMode = (nextMode: AppMode) => {
    setMode(nextMode);
    setExpandedSections((prev) => ({
      ...prev,
      workspace: nextMode === 'company' ? true : prev.workspace,
      analysis: nextMode === 'analysis' ? true : prev.analysis,
      intelligence: nextMode === 'analysis' ? true : prev.intelligence,
    }));
    if (nextMode === 'analysis' && activeView === 'up') {
      navigateToView('hub');
    } else if (nextMode === 'company' && activeView === 'outlook') {
      navigateToView('dash');
    }
  };

  const handleToggleSection = (section: SectionKey) => {
    setExpandedSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const handleToggleWatchlist = (id: string) => {
    setWatchlistIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [id, ...prev],
    );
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
    setActiveCompanyId(DEMO_COMPANIES[0].id);
    setEditedMap({});
    setComments([]);
    setExportHistory([]);
    setConfiguredProviders([]);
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
    window.setTimeout(() => setResetNotice(null), 2200);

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

  const handleSelectScenario = (sc: ScenarioKey) => {
    handleUpdateAssumptions({ ...SCENARIO_PRESETS[sc], sc });
  };

  const handleUploadComplete = (uploaded: CompanyProfile, notice: string) => {
    setCompanies((prev) => {
      const exists = prev.some((c) => c.id === uploaded.id);
      return exists ? prev.map((c) => (c.id === uploaded.id ? uploaded : c)) : [uploaded, ...prev];
    });
    setBaselineInputsMap((prev) => ({ ...prev, [uploaded.id]: structuredClone(uploaded.inputs) }));
    setEditedMap((prev) => ({ ...prev, [uploaded.id]: new Set<string>() }));
    setActiveCompanyId(uploaded.id);
    setWorkspaceNotice(notice);
    setMode('company');
    navigateToView('st');
  };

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
    setActiveCompanyId(loaded.id);
    setWorkspaceNotice(notice);
    navigateToView(mode === 'analysis' ? 'outlook' : 'dash');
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
      fileName = `FinSight_${slug}_Model.xlsx`;
      triggerBrowserDownload(
        fileName,
        buildExcelModelBytes(activeCompany, activeCompany.inputs, activeCompany.assumptions),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
    } else if (kind === 'pbi') {
      fileName = `FinSight_${slug}_PowerBI.xlsx`;
      triggerBrowserDownload(
        fileName,
        buildPowerBiWorkbookBytes(activeCompany, activeCompany.inputs, activeCompany.assumptions),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
    } else if (kind === 'dax') {
      fileName = 'PowerBI_Setup.md';
      triggerBrowserDownload(fileName, POWER_BI_DAX_GUIDE, 'text/markdown;charset=utf-8');
    } else if (kind === 'csv') {
      fileName = `FinSight_${slug}_Data.csv`;
      triggerBrowserDownload(
        fileName,
        buildCsvSummary(activeCompany.inputs, activeCompany.assumptions, activeCompany.years),
        'text/csv;charset=utf-8',
      );
    } else if (kind === 'pdf') {
      fileName = `FinSight_${slug}_Research_Report.pdf`;
      const peerList = companies.filter((c) => c.id !== activeCompany.id);
      triggerBrowserDownload(
        fileName,
        buildEquityResearchPdfBytes(activeCompany, peerList),
        'application/pdf',
      );
    } else {
      fileName = `FinSight_${slug}_Summary.md`;
      triggerBrowserDownload(
        fileName,
        buildExecutiveSummaryMarkdown(activeCompany, activeCompany.inputs, activeCompany.assumptions),
        'text/markdown;charset=utf-8',
      );
    }

    setExportStatus(`Downloaded ${fileName}`);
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

  const handleAskCopilot = async (question: string) => {
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'u', text: question };
    const pendingId = `a-${Date.now() + 1}`;
    setChatMessages((prev) => [
      ...prev,
      userMsg,
      { id: pendingId, role: 'a', text: 'Reading the statements…' },
    ]);
    setChatBusy(true);
    if (activeView !== 'analyst') {
      setCopilotOpen(true);
    }

    try {
      const authHeaders = await optionalAuthHeaders();
      const lastIdx = Math.max(0, activeCompany.years.length - 1);
      const dcf = computeDcf(activeCompany.inputs, activeCompany.assumptions, {
        lastIndex: lastIdx,
        historicalYears: activeCompany.years,
      });
      const context = {
        market: activeCompany.market ?? 'IN',
        exchange: activeCompany.exchange,
        accountingStandard: activeCompany.accountingStandard,
        unit: `${activeCompany.currency} ${activeCompany.unitLabel}`,
        years: activeCompany.years,
        inputs: activeCompany.inputs,
        sourcePages: activeCompany.sourcePages,
        sourceUrls: activeCompany.sourceUrls,
        derived: Object.fromEntries(
          (['ebitda', 'ebit', 'pat', 'fcf', 'roe', 'roce', 'de', 'ic', 'nd'] as const).map((k) => [
            k,
            getSeries(activeCompany.inputs, k, activeCompany.years.length),
          ]),
        ),
        forecast: buildForecast(
          activeCompany.inputs,
          activeCompany.assumptions,
          lastIdx,
          activeCompany.years,
        ),
        dcf: { ev: dcf.ev, eq: dcf.eq, px: dcf.px },
        assumptions: activeCompany.assumptions,
      };

      const resp = await fetch('/api/copilot/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          question,
          provider,
          companyName: activeCompany.name,
          inputs: activeCompany.inputs,
          sourcePages: activeCompany.sourcePages,
          assumptions: activeCompany.assumptions,
          context,
        }),
      });
      const json = await resp.json();
      setChatMessages((prev) =>
        prev.map((m) =>
          m.id === pendingId
            ? { ...m, text: json.answer || json.error || 'Could not generate an answer.' }
            : m,
        ),
      );
    } catch {
      setChatMessages((prev) =>
        prev.map((m) =>
          m.id === pendingId ? { ...m, text: 'Network error contacting Copilot.' } : m,
        ),
      );
    } finally {
      setChatBusy(false);
    }
  };

  const handleEnterWorkspacePlan = (plan: PlanTier) => {
    setSelectedPlan(plan);
    setEntered(true);
    if (plan === 'team') {
      handleChangeMode('company');
      setWorkspaceNotice('Team workspace active · Share models, cell annotations, and Cloud SQL audit logs.');
    } else if (plan === 'pro') {
      setWorkspaceNotice('Pro workspace active · Live US & India equities, custom timelines, and research exports.');
    } else {
      setWorkspaceNotice('Trial preview active · Explore 5-year financials, DCF modelling, and Excel/Power BI exports.');
    }
  };

  if (!entered) {
    return (
      <LandingView
        userEmail={fbUser?.email ?? null}
        authBusy={authBusy}
        onSignIn={handleSignIn}
        onEnterWorkspace={handleEnterWorkspacePlan}
      />
    );
  }

  return (
    <div
      className={`grid min-h-screen md:h-screen bg-[#050507] text-[#f4f4f6] grid-rows-[auto_auto_1fr] md:grid-rows-[50px_1fr] ${
        copilotOpen
          ? 'grid-cols-1 md:grid-cols-[232px_1fr] xl:grid-cols-[232px_1fr_340px]'
          : 'grid-cols-1 md:grid-cols-[232px_1fr]'
      }`}
    >
      {/* Top Bar */}
      <header className="col-span-full flex flex-wrap md:flex-nowrap items-center gap-2 px-3.5 py-2 md:py-0 border-b border-[#1d1d24] bg-[#07070a] min-w-0">
        <button
          type="button"
          onClick={() => setEntered(false)}
          className="brand-serif text-[17px] tracking-tight text-white bg-transparent border-0 p-0 cursor-pointer whitespace-nowrap shrink-0 font-semibold"
        >
          FinSight AI
        </button>

        <MarketSearchBar
          companies={companies}
          activeCompanyId={activeCompany.id}
          onSelectWorkspaceCompany={(id) => setActiveCompanyId(id)}
          onLoadedWebCompany={handleLoadedWebCompany}
          onAskCopilot={handleAskCopilot}
        />

        <select
          aria-label="Active company"
          value={activeCompany.id}
          onChange={(e) => setActiveCompanyId(e.target.value)}
          className="fs-select text-xs py-1 px-2 flex-1 md:flex-initial min-w-0 max-w-full sm:max-w-[205px] order-1 md:order-none"
        >
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.ticker} · {c.name}
            </option>
          ))}
        </select>

        <span className="hidden xl:inline text-xs text-[#8a8a95] whitespace-nowrap">
          {activeCompany.accountingStandard} · {activeCompany.reportingBasis} ·{' '}
          {getCurrencySymbol(activeCompany.currency)} {activeCompany.unitLabel} ·{' '}
          {userSettings.fiscalCalendar === 'apr-mar' ? 'Apr–Mar' : 'Jan–Dec'}
        </span>

        <button
          type="button"
          onClick={() => setEntered(false)}
          title="Switch or review terminal plan tier"
          className="hidden sm:inline-flex btn text-[10.5px] uppercase tracking-wider py-0.5 px-2 order-3 md:order-none"
        >
          {selectedPlan}
        </button>

        <div className="hidden md:block flex-1" />

        <div className="seg order-3 md:order-none" role="group" aria-label="Forecast scenario">
          {(['bear', 'base', 'bull'] as ScenarioKey[]).map((sc) => (
            <button
              key={sc}
              type="button"
              className={`btn text-xs py-1 px-2 ${activeCompany.assumptions.sc === sc ? 'act' : ''}`}
              onClick={() => handleSelectScenario(sc)}
            >
              {SCENARIO_LABELS[sc]}
            </button>
          ))}
        </div>

        <button
          type="button"
          className={`btn text-xs py-1 px-2.5 order-3 md:order-none ${copilotOpen ? 'act' : ''}`}
          onClick={() => setCopilotOpen((v) => !v)}
        >
          Copilot
        </button>

        <button
          type="button"
          className="btn pri text-xs py-1 px-2.5 order-3 md:order-none"
          onClick={() => navigateToView('exp')}
        >
          Export
        </button>

        {fbUser ? (
          <button
            type="button"
            className="btn text-xs py-1 px-2.5 order-3 md:order-none"
            onClick={handleSignOut}
            title={`Signed in as ${fbUser.email}`}
          >
            Sign out
          </button>
        ) : (
          <button
            type="button"
            className="btn text-xs py-1 px-2.5 order-3 md:order-none"
            onClick={handleSignIn}
            disabled={authBusy}
          >
            {authBusy ? '…' : 'Sign in'}
          </button>
        )}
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
      />

      {/* Main Content */}
      <main className="overflow-auto px-4 pt-4 pb-12 min-w-0">
        {workspaceNotice && (
          <div className="panel pb mb-3 flex items-center justify-between gap-2 border-white/25 bg-[#0e0e14]">
            <span className="text-xs text-[#f4f4f6]">{workspaceNotice}</span>
            <button
              type="button"
              className="btn text-xs py-0.5 px-2"
              onClick={() => setWorkspaceNotice(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Lightweight Market Snapshot Strip (Mode 2 Only) */}
        {mode === 'analysis' && (
          <MarketSnapshotStrip
            company={activeCompany}
            isWatchlisted={watchlistIds.includes(activeCompany.id)}
            onToggleWatchlist={handleToggleWatchlist}
            onOpenOutlook={() => navigateToView('outlook')}
          />
        )}

        {activeView === 'dash' && <DashboardView company={activeCompany} />}
        {activeView === 'up' && (
          <div className="space-y-3">
            {mode === 'analysis' && (
              <div className="panel pb flex flex-wrap items-center justify-between gap-2 border-[#334155] bg-[#0e1422]">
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
        {activeView === 'ratios' && <RatiosKpiView company={activeCompany} />}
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
            messages={chatMessages}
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

        {activeView === 'glossary' && <GlossaryGuideView />}
        {activeView === 'settings' && (
          <SettingsView
            settings={userSettings}
            onUpdateSettings={(patch) => setUserSettings((prev) => ({ ...prev, ...patch }))}
            onChangeMode={handleChangeMode}
          />
        )}
      </main>

      {/* Docked / Responsive Copilot Drawer */}
      {copilotOpen && (
        <div className="fixed xl:static right-0 top-[48px] bottom-0 w-[min(360px,100%)] xl:w-auto z-20 min-h-0">
          <CopilotPanel
            messages={chatMessages}
            provider={provider}
            onChangeProvider={setProvider}
            onAsk={handleAskCopilot}
            busy={chatBusy}
            isSignedIn={Boolean(fbUser)}
            configuredProviders={configuredProviders}
            yearCount={activeCompany.years.length}
            onSavedConnector={(p) =>
              setConfiguredProviders((prev) => (prev.includes(p) ? prev : [...prev, p]))
            }
            onClose={() => setCopilotOpen(false)}
          />
        </div>
      )}

      <ResearchReportModal
        open={reportModalOpen}
        company={activeCompany}
        allCompanies={companies}
        onClose={() => setReportModalOpen(false)}
        onDownloadPdf={() => handleExport('pdf')}
      />
    </div>
  );
}
