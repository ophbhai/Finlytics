import test from 'node:test';
import assert from 'node:assert/strict';
import { filterPaletteItems, groupPaletteItems, type PaletteItem } from './commandPaletteHelpers.ts';

const SAMPLE: PaletteItem[] = [
  { id: 'c1', group: 'Companies & Tickers', title: 'RELIANCE', subtitle: 'Reliance Industries Ltd', run: () => {} },
  { id: 'a1', group: 'Quick Actions', title: 'Switch to Bull Case', keywords: 'scenario forecast', run: () => {} },
  { id: 'a2', group: 'Quick Actions', title: 'Export Excel Model', keywords: 'xlsx download', run: () => {} },
  { id: 'n1', group: 'Navigation', title: 'Valuation & DCF', keywords: 'wacc sensitivity', run: () => {} },
];

test('filterPaletteItems returns all items for blank query', () => {
  assert.equal(filterPaletteItems(SAMPLE, '   ').length, 4);
});

test('filterPaletteItems matches multi-token query across title, subtitle, and keywords', () => {
  const hits = filterPaletteItems(SAMPLE, 'bull forecast');
  assert.deepEqual(
    hits.map((h) => h.id),
    ['a1'],
  );
  const compHits = filterPaletteItems(SAMPLE, 'reliance ltd');
  assert.deepEqual(
    compHits.map((h) => h.id),
    ['c1'],
  );
});

test('groupPaletteItems preserves canonical group order and omits empty groups', () => {
  const grouped = groupPaletteItems(filterPaletteItems(SAMPLE, 'excel'));
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].group, 'Quick Actions');
  assert.equal(grouped[0].items[0].id, 'a2');
});
