import test from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateIp, isSafePublicHttpsUrl, precheckPublicHttpsUrl } from './ssrf.ts';

test('blocks every bypass the old string-based guard allowed', async () => {
  const mustBlock = [
    'https://127.0.0.1/x',
    'https://[::1]/x',
    'https://0.0.0.0/x',
    'https://127.0.0.2/x',
    'https://[::ffff:127.0.0.1]/x',
    'https://[::ffff:7f00:1]/x',
    'https://100.64.0.1/x',
    'https://169.254.169.254/x',
    'https://169.254.170.2/x',
    'https://metadata.google.internal/x',
    'https://printer.local/x',
    'https://localhost/x',
    'https://intranet/x',
    'https://[fd00::1]/x',
    'https://[fe80::1]/x',
    'https://[64:ff9b::7f00:1]/x',
    'http://example.com/x',
    'https://user:pass@example.com/x',
    'https://example.com:8080/x',
    'not a url',
  ];
  for (const url of mustBlock) {
    assert.equal(await isSafePublicHttpsUrl(url), false, `should block ${url}`);
  }
});

test('allows public IP literals and normal public hostnames at the pre-check stage', () => {
  assert.ok(precheckPublicHttpsUrl('https://8.8.8.8/v1'));
  assert.ok(precheckPublicHttpsUrl('https://[2606:4700:4700::1111]/v1'));
  assert.ok(precheckPublicHttpsUrl('https://api.openai.com/v1/chat/completions'));
});

test('isPrivateIp classifies ranges correctly', () => {
  for (const ip of ['10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '127.0.0.1', '0.0.0.0', '::', '::1', '224.0.0.1']) {
    assert.equal(isPrivateIp(ip), true, ip);
  }
  for (const ip of ['8.8.8.8', '1.1.1.1', '172.32.0.1', '2606:4700:4700::1111']) {
    assert.equal(isPrivateIp(ip), false, ip);
  }
});
