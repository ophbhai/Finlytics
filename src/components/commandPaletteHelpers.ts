export type PaletteGroup = 'Companies & Tickers' | 'Quick Actions' | 'Navigation';

export interface PaletteItem {
  id: string;
  group: PaletteGroup;
  title: string;
  subtitle?: string;
  keywords?: string;
  badge?: string;
  shortcut?: string;
  run: () => void;
}

export const PALETTE_GROUP_ORDER: readonly PaletteGroup[] = [
  'Companies & Tickers',
  'Quick Actions',
  'Navigation',
];

export function filterPaletteItems(items: PaletteItem[], rawQuery: string): PaletteItem[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return items;
  const tokens = q.split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    const haystack = [item.title, item.subtitle, item.keywords, item.badge, item.group]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return tokens.every((tok) => haystack.includes(tok));
  });
}

export function groupPaletteItems(
  items: PaletteItem[],
): Array<{ group: PaletteGroup; items: PaletteItem[] }> {
  const result: Array<{ group: PaletteGroup; items: PaletteItem[] }> = [];
  for (const group of PALETTE_GROUP_ORDER) {
    const matched = items.filter((item) => item.group === group);
    if (matched.length > 0) {
      result.push({ group, items: matched });
    }
  }
  return result;
}
