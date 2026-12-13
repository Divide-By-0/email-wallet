import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { check } from './check.mjs';

const origin = 'http://127.0.0.1:8453';
const mailbox = 'relayer@example.invalid';

test('publish exactly the SDK routes', () => {
  const sdk = readFileSync(new URL('../../packages/oauth-sdk/src/relayerApis.ts', import.meta.url), 'utf8');
  const routes = [...sdk.matchAll(/^\s*const url = .*?(\/api\/\w+)/gm)].map(m => m[1]);
  assert.equal(routes.length, 5);
  for (const file of ['./ingress.yaml', './v2/ingress.yaml']) {
    const yaml = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.deepEqual([...yaml.matchAll(/- path: (\S+)\s+pathType: Exact/g)].map(m => m[1]), routes);
    assert.equal([...yaml.matchAll(/- path:/g)].length, routes.length);
  }
});

test('only read mailbox and synthetic account, reject a misleading HTTP 200', async t => {
  let identity = mailbox;
  let result = 'false';
  const calls = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.redirect, 'error');
    if (url === origin + '/api/relayerEmailAddr') return new Response(identity);
    assert.equal(url, origin + '/api/isAccountCreated');
    assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(options.body), { email_addr: 'wallet-azure-probe@example.invalid' });
    return new Response(result);
  });
  await check(origin, mailbox);
  assert.equal(calls.mock.callCount(), 2);
  for (result of ['true', 'DB error', '<html>OK</html>']) {
    await assert.rejects(check(origin, mailbox), /account lookup/);
  }
  identity = 'other@example.invalid';
  await assert.rejects(check(origin, mailbox), /mailbox/);
});
