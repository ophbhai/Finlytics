import assert from 'node:assert/strict';
import { describe, it, afterEach } from 'node:test';
import {
  safeReadJson,
  safeReadStorage,
  safeRemoveStorage,
  safeWriteJson,
  safeWriteStorage,
} from './safeStorage.ts';

function createMemoryStorage(throwOn?: 'get' | 'set' | 'remove'): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      if (throwOn === 'get') throw new Error('Storage blocked');
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      if (throwOn === 'remove') throw new Error('Storage blocked');
      store.delete(key);
    },
    setItem(key: string, value: string) {
      if (throwOn === 'set') throw new Error('Quota exceeded');
      store.set(key, value);
    },
  };
}

describe('safeStorage helpers', () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    Object.defineProperty(globalThis, 'window', {
      value: originalWindow,
      configurable: true,
      writable: true,
    });
  });

  it('reads, writes, and removes values cleanly', () => {
    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: createMemoryStorage() },
      configurable: true,
      writable: true,
    });

    safeWriteStorage('theme', 'dark');
    assert.equal(safeReadStorage('theme'), 'dark');
    safeRemoveStorage('theme');
    assert.equal(safeReadStorage('theme'), null);
  });

  it('returns fallback on malformed JSON or failed validator', () => {
    const ls = createMemoryStorage();
    ls.setItem('bad', '{not-json');
    ls.setItem('wrong-type', JSON.stringify({ hello: 'world' }));
    ls.setItem('valid', JSON.stringify(['AAPL', 'TCS']));

    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: ls },
      configurable: true,
      writable: true,
    });

    assert.deepEqual(safeReadJson('bad', ['DEFAULT']), ['DEFAULT']);
    assert.deepEqual(
      safeReadJson('wrong-type', [], (v): v is string[] => Array.isArray(v)),
      [],
    );
    assert.deepEqual(
      safeReadJson('valid', [], (v): v is string[] => Array.isArray(v)),
      ['AAPL', 'TCS'],
    );
  });

  it('does not throw when localStorage access throws', () => {
    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: createMemoryStorage('set') },
      configurable: true,
      writable: true,
    });
    assert.doesNotThrow(() => safeWriteJson('k', { a: 1 }));

    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: createMemoryStorage('get') },
      configurable: true,
      writable: true,
    });
    assert.equal(safeReadStorage('k'), null);
    assert.deepEqual(safeReadJson('k', { ok: true }), { ok: true });
  });
});
