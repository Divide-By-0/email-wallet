import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { server, parameters } from './server.mjs';
import { groth16, zKey, curves } from 'snarkjs';

test('private relayer protocol', async t => {
  const routes = new Map([['/prove/claim', ['claim.wasm', 'claim.zkey']]]);
  const api = server(routes, async (input, wasm, key) => {
    if (input.fail) throw new Error('private witness');
    return { proof: { wasm, key }, publicSignals: ['5'] };
  });
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  t.after(() => api.close());
  const send = (path, input) => fetch('http://127.0.0.1:' + api.address().port + path,
    { method: 'POST', body: JSON.stringify({ input }) });
  assert.equal((await send('/prove/other', '{}')).status, 404);
  assert.equal((await send('/prove/claim', {})).status, 400);
  assert.equal((await send('/prove/claim', 'x'.repeat(1048576))).status, 413);
  const invalid = await send('/prove/claim', '{"fail":true}');
  assert.equal(invalid.status, 422);
  assert.deepEqual(await invalid.json(), {});
  assert.deepEqual(await (await send('/prove/claim', '{}')).json(),
    { proof: { wasm: 'claim.wasm', key: 'claim.zkey' }, pub_signals: ['5'] });
});

test('archived Claim proof', { skip: !process.env.PARAMS_DIR }, async t => {
  const routes = await parameters(process.env.PARAMS_DIR);
  const api = server(routes);
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  t.after(() => api.close());
  const input = JSON.stringify({
    email_addr: [...Buffer.from('alice@example.org'), ...Array(239).fill(0)],
    cm_rand: '123', account_code: '456',
  });
  const r = await fetch('http://127.0.0.1:' + api.address().port + '/prove/claim',
    { method: 'POST', body: JSON.stringify({ input }) });
  assert.equal(r.status, 200);
  const { proof, pub_signals } = await r.json();
  const curve = await curves.getCurveFromName('bn128');
  try {
    const vk = await zKey.exportVerificationKey(routes.get('/prove/claim')[1]);
    assert(await groth16.verify(vk, pub_signals, proof));
    assert.equal(await groth16.verify(vk, ['0', pub_signals[1]], proof), false);
  } finally {
    await curve.terminate();
  }
});
