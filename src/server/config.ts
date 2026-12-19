/**
 * Central, sanitised runtime configuration. Never put secrets in this file —
 * everything is read from process.env at call time.
 */

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

/** Strip surrounding quotes/whitespace that hosting dashboards and .env files often add. */
export function sanitizeEnvValue(value: string | undefined): string {
  return (value ?? '').trim().replace(/^['"`]+|['"`]+$/g, '').trim();
}

const MODEL_NAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,63}$/i;

/** GEMINI_MODEL with quotes stripped; falls back to the default when empty or malformed. */
export function getGeminiModel(): string {
  const raw = sanitizeEnvValue(process.env['GEMINI_MODEL']);
  return MODEL_NAME_PATTERN.test(raw) ? raw : DEFAULT_GEMINI_MODEL;
}
