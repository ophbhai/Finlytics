import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_GEMINI_MODEL, getGeminiModel, sanitizeEnvValue } from './config.ts';

test('sanitizeEnvValue strips quotes and whitespace', () => {
  assert.equal(sanitizeEnvValue('  "gemini-2.5-flash"  '), 'gemini-2.5-flash');
  assert.equal(sanitizeEnvValue("'abc'"), 'abc');
  assert.equal(sanitizeEnvValue(undefined), '');
});

test('getGeminiModel falls back to the default for empty or malformed values', () => {
  const prev = process.env['GEMINI_MODEL'];
  try {
    delete process.env['GEMINI_MODEL'];
    assert.equal(getGeminiModel(), DEFAULT_GEMINI_MODEL);
    process.env['GEMINI_MODEL'] = ' "gemini-2.5-pro" ';
    assert.equal(getGeminiModel(), 'gemini-2.5-pro');
    process.env['GEMINI_MODEL'] = 'bad model; drop table';
    assert.equal(getGeminiModel(), DEFAULT_GEMINI_MODEL);
  } finally {
    if (prev === undefined) delete process.env['GEMINI_MODEL'];
    else process.env['GEMINI_MODEL'] = prev;
  }
});
