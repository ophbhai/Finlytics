export interface ResilientFetchOptions {
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
  signal?: AbortSignal;
}

export class ApiRequestError extends Error {
  status: number;
  isTimeout: boolean;
  isOffline: boolean;
  isRateLimited: boolean;

  constructor(
    message: string,
    opts: { status?: number; isTimeout?: boolean; isOffline?: boolean; isRateLimited?: boolean } = {},
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = opts.status ?? 0;
    this.isTimeout = Boolean(opts.isTimeout);
    this.isOffline = Boolean(opts.isOffline);
    this.isRateLimited = Boolean(opts.isRateLimited);
  }
}

const TRANSIENT_STATUSES = new Set([408, 502, 503, 504]);

function isOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      cleanup();
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const cleanup = () => {
      globalThis.clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

export function formatApiErrorMessage(err: unknown, fallback = 'Request failed — please try again.'): string {
  if (err instanceof ApiRequestError) return err.message;
  if (err instanceof Error) {
    if (err.name === 'AbortError') return 'Request cancelled.';
    return err.message || fallback;
  }
  return fallback;
}

export async function fetchWithResilience(
  input: RequestInfo | URL,
  init: RequestInit = {},
  options: ResilientFetchOptions = {},
): Promise<Response> {
  const {
    timeoutMs = 15000,
    retries = 0,
    retryDelayMs = 450,
    signal: externalSignal,
  } = options;

  if (!isOnline()) {
    throw new ApiRequestError(
      'You appear to be offline. Check your connection and retry.',
      { isOffline: true },
    );
  }

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    let timedOut = false;

    const timer = globalThis.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        globalThis.clearTimeout(timer);
        throw new DOMException('Aborted', 'AbortError');
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      const resp = await fetch(input, { ...init, signal: controller.signal });
      globalThis.clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);

      if (resp.status === 429) {
        if (attempt < retries) {
          await wait(retryDelayMs * (attempt + 1) * 2, externalSignal);
          continue;
        }
        throw new ApiRequestError(
          'Rate limit reached — please wait a few seconds and try again.',
          { status: 429, isRateLimited: true },
        );
      }

      if (TRANSIENT_STATUSES.has(resp.status) && attempt < retries) {
        await wait(retryDelayMs * Math.pow(2, attempt), externalSignal);
        continue;
      }

      return resp;
    } catch (err) {
      globalThis.clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);

      if (externalSignal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      if (timedOut) {
        lastError = new ApiRequestError(
          'Request timed out — the service took too long to respond. Please retry.',
          { status: 408, isTimeout: true },
        );
      } else if (err instanceof ApiRequestError) {
        lastError = err;
      } else if (!isOnline()) {
        throw new ApiRequestError(
          'Connection lost while contacting the server. Check your network and retry.',
          { isOffline: true },
        );
      } else {
        lastError = new ApiRequestError(
          err instanceof Error && err.message
            ? err.message
            : 'Network error contacting the server.',
        );
      }

      if (attempt < retries && !(lastError instanceof ApiRequestError && lastError.isOffline)) {
        await wait(retryDelayMs * Math.pow(2, attempt), externalSignal);
        continue;
      }
      throw lastError;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new ApiRequestError('Request failed after retrying.');
}
