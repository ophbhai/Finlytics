import assert from 'node:assert/strict';
import { describe, it, afterEach } from 'node:test';
import {
  ApiRequestError,
  fetchWithResilience,
  formatApiErrorMessage,
} from './apiClient.ts';

describe('apiClient resilience helpers', () => {
  const originalFetch = globalThis.fetch;
  const originalNavigator = globalThis.navigator;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    Object.defineProperty(globalThis, 'navigator', {
      value: originalNavigator,
      configurable: true,
      writable: true,
    });
  });

  it('formats ApiRequestError, AbortError, and generic errors cleanly', () => {
    assert.equal(
      formatApiErrorMessage(new ApiRequestError('Rate limit hit', { status: 429, isRateLimited: true })),
      'Rate limit hit',
    );
    assert.equal(
      formatApiErrorMessage(new DOMException('Aborted', 'AbortError')),
      'Request cancelled.',
    );
    assert.equal(
      formatApiErrorMessage(new Error('Something broke')),
      'Something broke',
    );
    assert.equal(formatApiErrorMessage('non-error', 'Fallback msg'), 'Fallback msg');
  });

  it('fails fast with offline error when navigator.onLine is false', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: false },
      configurable: true,
      writable: true,
    });
    let called = false;
    globalThis.fetch = (async () => {
      called = true;
      return new Response('ok');
    }) as typeof fetch;

    await assert.rejects(
      () => fetchWithResilience('/api/test', {}, { retries: 2 }),
      (err: unknown) => err instanceof ApiRequestError && err.isOffline,
    );
    assert.equal(called, false);
  });

  it('retries transient 503 responses and succeeds', async () => {
    let attempts = 0;
    globalThis.fetch = (async () => {
      attempts++;
      if (attempts === 1) return new Response('busy', { status: 503 });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;

    const resp = await fetchWithResilience('/api/test', {}, { retries: 1, retryDelayMs: 5 });
    assert.equal(resp.status, 200);
    assert.equal(attempts, 2);
  });

  it('throws rate-limited ApiRequestError after exhausting retries on 429', async () => {
    let attempts = 0;
    globalThis.fetch = (async () => {
      attempts++;
      return new Response('too many requests', { status: 429 });
    }) as typeof fetch;

    await assert.rejects(
      () => fetchWithResilience('/api/test', {}, { retries: 1, retryDelayMs: 5 }),
      (err: unknown) =>
        err instanceof ApiRequestError && err.isRateLimited && err.status === 429,
    );
    assert.equal(attempts, 2);
  });

  it('aborts with timeout error when request exceeds timeoutMs', async () => {
    globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      })) as typeof fetch;

    await assert.rejects(
      () => fetchWithResilience('/api/slow', {}, { timeoutMs: 25, retries: 0 }),
      (err: unknown) =>
        err instanceof ApiRequestError && err.isTimeout && err.status === 408,
    );
  });
});
