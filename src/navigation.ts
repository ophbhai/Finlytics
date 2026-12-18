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
  companyOnly?: boolean;
  analysisPrimary?: boolean;
}

export interface NavSectionDef {
  key: SectionKey;
  label: string;
  pinnedBottom?: boolean;
  items: NavItemDef[];
}

export const NAV_SECTIONS: NavSectionDef[] = [
  {
    key: 'workspace',
    label: 'WORKSPACE',
    items: [
      { key: 'dash', label: 'Dashboard' },
      { key: 'up', label: 'Upload reports', companyOnly: true },
      { key: 'hub', label: 'Ticker Hub & Search', analysisPrimary: true },
      { key: 'filings', label: 'Filings Library' },
      { key: 'watchlist', label: 'Watchlist' },
    ],
  },
  {
    key: 'analysis',
    label: 'ANALYSIS',
    items: [
      { key: 'st', label: 'Statements' },
      { key: 'ratios', label: 'Ratios & KPIs' },
      { key: 'common', label: 'Common-Size & Trend' },
      { key: 'segments', label: 'Segment Breakdown' },
      { key: 'shareholding', label: 'Shareholding' },
      { key: 'concall', label: 'Earnings & Concall Notes' },
      { key: 'fc', label: 'Forecast' },
      { key: 'val', label: 'Valuation' },
      { key: 'cmp', label: 'Compare' },
    ],
  },
  {
    key: 'intelligence',
    label: 'INTELLIGENCE',
    items: [
      { key: 'outlook', label: 'AI Forecast & Outlook', analysisPrimary: true },
      { key: 'risk', label: 'Risk' },
      { key: 'redflags', label: 'Red Flags & Audit Checks' },
      { key: 'analyst', label: 'AI Analyst' },
      { key: 'auditlog', label: 'Formula & Audit Log' },
      { key: 'bi', label: 'Power BI' },
      { key: 'templates', label: 'Excel Templates' },
      { key: 'exp', label: 'Export' },
    ],
  },
  {
    key: 'system',
    label: 'SYSTEM',
    pinnedBottom: true,
    items: [
      { key: 'glossary', label: 'Glossary & Guide' },
      { key: 'settings', label: 'Settings' },
    ],
  },
];

export const VALID_NAV_KEYS: NavKey[] = NAV_SECTIONS.flatMap((s) => s.items.map((i) => i.key));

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
