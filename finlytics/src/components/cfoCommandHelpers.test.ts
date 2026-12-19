import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_COMPANIES } from '../finance/demoData.ts';
import type { CompanyProfile } from '../finance/types.ts';
import {
  applyProposedChangesToInputs,
  computeAuditStatus,
  isPrivateStudioCompany,
  normalizeProposedChanges,
} from './cfoCommandHelpers.ts';

test('isPrivateStudioCompany isolates private/demo reports from web-fetched public tickers', () => {
  const sil = DEMO_COMPANIES[0];
  assert.equal(isPrivateStudioCompany(sil), true);

  const webNvda: CompanyProfile = {
    ...sil,
    id: 'web-nvda',
    ticker: 'NVDA',
    name: 'NVIDIA Corporation',
    exchange: 'NASDAQ',
    market: 'US',
    isIllustrativeDemo: false,
    sourceUrls: [{ title: 'SEC EDGAR', url: 'https://www.sec.gov' }],
  };
  assert.equal(isPrivateStudioCompany(webNvda), false);
});

test('computeAuditStatus detects balanced and out-of-balance statements', () => {
  const sil = DEMO_COMPANIES[0];
  const ok = computeAuditStatus(sil);
  assert.equal(ok.status, 'balanced');

  const broken: CompanyProfile = {
    ...sil,
    inputs: {
      ...sil.inputs,
      cash: sil.inputs.cash.map((v, i) => (i === 4 ? v + 250 : v)),
    },
  };
  assert.equal(computeAuditStatus(broken).status, 'warning');
  assert.equal(computeAuditStatus(null).status, 'unverified');
});

test('normalizeProposedChanges and applyProposedChangesToInputs compute accurate deltas cleanly', () => {
  const sil = DEMO_COMPANIES[0];
  const proposed = normalizeProposedChanges(
    [
      { key: 'oox', yearLabel: 'FY24', newValue: 1188, reason: '10% reduction in FY24 opex' },
      { key: 'invalid', yearLabel: 'FY24', newValue: 123, reason: 'ignore me' },
    ],
    sil,
  );
  assert.equal(proposed.length, 1);
  assert.equal(proposed[0].oldValue, 1320);
  assert.equal(proposed[0].newValue, 1188);
  assert.equal(proposed[0].deltaPct, -10);

  const updated = applyProposedChangesToInputs(sil.inputs, proposed);
  assert.equal(updated.oox[4], 1188);
  assert.equal(sil.inputs.oox[4], 1320); // immutable
});
