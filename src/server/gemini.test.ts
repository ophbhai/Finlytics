import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeGeminiModel } from './gemini.ts';

test('sanitizeGeminiModel cleans whitespace, quotes, and rejects non-gemini values', () => {
  assert.equal(sanitizeGeminiModel(''), 'gemini-helium');
  assert.equal(sanitizeGeminiModel(undefined), 'gemini-helium');
  assert.equal(sanitizeGeminiModel('   '), 'gemini-helium');
  assert.equal(sanitizeGeminiModel('  "gemini-helium"  '), 'gemini-helium');
  assert.equal(sanitizeGeminiModel("'gemini-3.5-flash-lite'"), 'gemini-3.5-flash-lite');
  assert.equal(sanitizeGeminiModel('models/gemini-2.5-flash'), 'gemini-helium');
  assert.equal(sanitizeGeminiModel('some_non_model_secret'), 'gemini-helium');
  assert.equal(sanitizeGeminiModel('gemini 2.5 flash'), 'gemini-helium');
  assert.equal(sanitizeGeminiModel('bad/model:name'), 'gemini-helium');
  assert.equal(sanitizeGeminiModel('gemini-2.5-flash-preview-05-20'), 'gemini-2.5-flash-preview-05-20');
});
