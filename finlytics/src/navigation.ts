export type AppMode = 'company' | 'analysis';

export type SectionKey = 'workspace' | 'analysis' | 'intelligence' | 'system';

export type NavKey =
  | 'dash'
  | 'up'
  | 'hub'
  | 'filings'
  | 'watchlist'
  | 'st'
  | 'ratios'
  | 'common'
  | 'segments'
  | 'shareholding'
  | 'concall'
  | 'fc'
  | 'val'
  | 'cmp'
  | 'outlook'
  | 'risk'
  | 'redflags'
  | 'analyst'
  | 'auditlog'
  | 'bi'
  | 'templates'
  | 'exp'
  | 'glossary'
  | 'settings';

export interface NavItemDef {
  key: NavKey;
  label: string;
  modes: AppMode[];
  analysisPrimary?: boolean;
}

export interface NavSectionDef {
  key: SectionKey;
  label: string;
  companyLabel?: string;
  analysisLabel?: string;
  pinnedBottom?: boolean;
  items: NavItemDef[];
}

export const NAV_SECTIONS: NavSectionDef[] = [
  {
    key: 'workspace',
    label: 'WORKSPACE',
    companyLabel: 'COMPANY STUDIO',
    analysisLabel: 'MARKET RESEARCH',
    items: [
      { key: 'hub', label: 'Ticker Hub & Search', modes: ['analysis'], analysisPrimary: true },
      { key: 'watchlist', label: 'Watchlist', modes: ['analysis'] },
      { key: 'dash', label: 'Dashboard', modes: ['company', 'analysis'] },
      { key: 'up', label: 'Upload Reports', modes: ['company'] },
      { key: 'filings', label: 'Filings Library', modes: ['company', 'analysis'] },
    ],
  },
  {
    key: 'analysis',
    label: 'ANALYSIS',
    companyLabel: 'FINANCIAL REPORTING',
    analysisLabel: 'EQUITY ANALYSIS',
    items: [
      { key: 'st', label: 'Statements', modes: ['company', 'analysis'] },
      { key: 'ratios', label: 'Ratios & KPIs', modes: ['company', 'analysis'] },
      { key: 'common', label: 'Common-Size & Trend', modes: ['company', 'analysis'] },
      { key: 'segments', label: 'Segment Breakdown', modes: ['analysis'] },
      { key: 'shareholding', label: 'Shareholding', modes: ['analysis'] },
      { key: 'concall', label: 'Earnings & Concall Notes', modes: ['analysis'] },
      { key: 'fc', label: 'Forecast', modes: ['company', 'analysis'] },
      { key: 'val', label: 'Valuation & DCF', modes: ['analysis'] },
      { key: 'cmp', label: 'Peer Compare', modes: ['analysis'] },
    ],
  },
  {
    key: 'intelligence',
    label: 'INTELLIGENCE',
    companyLabel: 'BI, TEMPLATES & AUDIT',
    analysisLabel: 'AI & OUTLOOK',
    items: [
      { key: 'outlook', label: 'AI Forecast & Outlook', modes: ['analysis'], analysisPrimary: true },
      { key: 'risk', label: 'Risk Checks', modes: ['company', 'analysis'] },
      { key: 'redflags', label: 'Red Flags & Forensics', modes: ['analysis'] },
      { key: 'analyst', label: 'Gemini Analyst', modes: ['analysis'] },
      { key: 'auditlog', label: 'Formula & Audit Log', modes: ['company'] },
      { key: 'bi', label: 'Power BI', modes: ['company'] },
      { key: 'templates', label: 'Excel Templates', modes: ['company'] },
      { key: 'exp', label: 'Export', modes: ['company', 'analysis'] },
    ],
  },
  {
    key: 'system',
    label: 'SYSTEM',
    pinnedBottom: true,
    items: [
      { key: 'glossary', label: 'Glossary & Guide', modes: ['company', 'analysis'] },
      { key: 'settings', label: 'Settings', modes: ['company', 'analysis'] },
    ],
  },
];

export const VALID_NAV_KEYS: NavKey[] = NAV_SECTIONS.flatMap((s) => s.items.map((i) => i.key));

export function getNavSectionsForMode(mode: AppMode): NavSectionDef[] {
  return NAV_SECTIONS.map((sec) => ({
    ...sec,
    label: (mode === 'company' ? sec.companyLabel : sec.analysisLabel) ?? sec.label,
    items: sec.items.filter((item) => item.modes.includes(mode)),
  })).filter((sec) => sec.items.length > 0);
}

export function isViewAllowedInMode(key: NavKey, mode: AppMode): boolean {
  return NAV_SECTIONS.some((sec) =>
    sec.items.some((item) => item.key === key && item.modes.includes(mode)),
  );
}

export function getDefaultViewForMode(mode: AppMode): NavKey {
  return mode === 'company' ? 'dash' : 'hub';
}

export function getSectionForNavKey(key: NavKey): SectionKey {
  for (const sec of NAV_SECTIONS) {
    if (sec.items.some((item) => item.key === key)) {
      return sec.key;
    }
  }
  return 'workspace';
}

export type PlanTier = 'trial' | 'pro' | 'team';

export interface UserSettings {
  preferredCurrency: 'REPORTED' | 'INR' | 'USD';
  usdInrRate: number;
  fiscalCalendar: 'apr-mar' | 'jan-dec';
  defaultMode: AppMode;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  preferredCurrency: 'REPORTED',
  usdInrRate: 86,
  fiscalCalendar: 'apr-mar',
  defaultMode: 'company',
};
