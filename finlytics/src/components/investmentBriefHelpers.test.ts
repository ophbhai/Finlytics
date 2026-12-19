import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBriefCacheKey,
  formatBriefForCopilotChat,
  normalizeInvestmentBrief,
  normalizeStance,
} from './investmentBriefHelpers.ts';

test('normalizeStance maps varied phrasings to canonical institutional labels', () => {
  assert.equal(normalizeStance('Constructive / Accumulate'), 'Constructive / Accumulate');
  assert.equal(normalizeStance('bullish accumulate'), 'Constructive / Accumulate');
  assert.equal(normalizeStance('Cautious / Avoid'), 'Cautious / Avoid');
  assert.equal(normalizeStance('bearish risk'), 'Cautious / Avoid');
  assert.equal(normalizeStance('Neutral'), 'Neutral / Hold');
  assert.equal(normalizeStance(''), 'Neutral / Hold');
});

test('buildBriefCacheKey normalizes exchange suffixes and scenario case', () => {
  assert.equal(buildBriefCacheKey('RELIANCE.NS', 'Base'), 'RELIANCE::base');
  assert.equal(buildBriefCacheKey('nvda', 'BULL'), 'NVDA::bull');
});

test('normalizeInvestmentBrief clamps bullets and formats clean chat summary', () => {
  const brief = normalizeInvestmentBrief(
    {
      stance: 'Constructive',
      stanceReason: 'Strong FCF margin and net cash balance sheet.',
      bullCase: ['Cat 1', 'Cat 2', 'Cat 3', 'Cat 4'],
      bearCase: ['Risk 1', ' ', 'Risk 2'],
      futureOutlook: 'Steady compounding expected over 3–5 years.',
    },
    { ticker: 'NVDA', companyName: 'NVIDIA Corporation', source: 'gemini-helium' },
  );

  assert.equal(brief.stance, 'Constructive / Accumulate');
  assert.equal(brief.bullCase.length, 3);
  assert.equal(brief.bearCase.length, 2);

  const chat = formatBriefForCopilotChat(brief);
  assert.ok(chat.includes('NVIDIA Corporation (NVDA)'));
  assert.ok(chat.includes('Constructive / Accumulate'));
  assert.ok(chat.includes('not personalised investment advice'));
});
