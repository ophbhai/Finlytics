import test from 'node:test';
import assert from 'node:assert/strict';
import { rateLimit } from './rateLimit.ts';

function run(limiter: ReturnType<typeof rateLimit>, ip: string, uid?: string) {
  const headers: Record<string, string> = {};
  let status = 200;
  let nexted = false;
  const req = { ip, user: uid ? { uid } : undefined } as never;
  const res = {
    setHeader: (k: string, v: string) => { headers[k] = v; },
    status: (c: number) => { status = c; return { json: () => undefined }; },
  } as never;
  limiter(req, res, () => { nexted = true; });
  return { status, nexted, headers };
}

test('anonymous callers are limited per IP and recover after the window', async () => {
  const limiter = rateLimit({ name: 't1', windowMs: 80, max: 2 });
  assert.ok(run(limiter, '1.1.1.1').nexted);
  assert.ok(run(limiter, '1.1.1.1').nexted);
  const blocked = run(limiter, '1.1.1.1');
  assert.equal(blocked.nexted, false);
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers['Retry-After']) >= 1);
  assert.ok(run(limiter, '2.2.2.2').nexted, 'other IPs unaffected');
  await new Promise((r) => setTimeout(r, 100));
  assert.ok(run(limiter, '1.1.1.1').nexted, 'window reset');
});

test('signed-in users get a larger, separate quota', () => {
  const limiter = rateLimit({ name: 't2', windowMs: 5000, max: 1, maxAuthed: 3 });
  for (let i = 0; i < 3; i += 1) assert.ok(run(limiter, '3.3.3.3', 'uid-1').nexted);
  assert.equal(run(limiter, '3.3.3.3', 'uid-1').status, 429);
  assert.ok(run(limiter, '3.3.3.3').nexted, 'anon bucket independent of uid bucket');
});
