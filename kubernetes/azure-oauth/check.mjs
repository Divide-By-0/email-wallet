import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

export async function check(origin, mailbox) {
  assert.match(mailbox ?? '', /^[^\s@]+@[^\s@]+$/);
  assert(['https://oauth-api.zk.email', 'https://oauth-api.emailwallet.org', 'http://127.0.0.1:8453'].includes(origin));
  async function request(path, options) {
    const response = await fetch(origin + '/api/' + path, {
      ...options, redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    if (response.status !== 200) throw new Error(path + ' returned ' + response.status);
    return (await response.text()).trim();
  }
  if (await request('relayerEmailAddr') !== mailbox) throw new Error('Wrong relayer mailbox');
  const status = await request('isAccountCreated', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email_addr: 'wallet-azure-probe@example.invalid' }),
  });
  if (status !== 'false') throw new Error('Unexpected account lookup response');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await check(process.argv[2], process.env.EXPECTED_MAILBOX);
  console.log('Expected mailbox and synthetic account lookup passed');
}
