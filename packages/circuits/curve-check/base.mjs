// Optional read-only execution against Base Sepolia. No signer or transaction.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { groth16 } from 'snarkjs';

async function rpc(method, params) {
  const res = await fetch('https://sepolia.base.org', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(30000),
  });
  assert(res.ok);
  const reply = await res.json();
  assert(!reply.error, JSON.stringify(reply.error));
  return reply.result;
}

export async function checkBase(dir, proof, signals) {
  assert.equal(BigInt(await rpc('eth_chainId', [])), 84532n);
  const compiled = JSON.parse(execFileSync('solc',
    ['--optimize', '--combined-json', 'bin-runtime,hashes', 'Verifier.sol'], { cwd: dir }));
  const [contract] = Object.values(compiled.contracts);
  const sig = 'verifyProof(uint256[4],uint256[8],uint256[4],uint256[2])';
  const selector = contract.hashes[sig];
  assert(selector);
  const words = JSON.parse('[' + await groth16.exportSolidityCallData(proof, signals) + ']');
  assert.deepEqual(words.map(w => w.length), [4, 8, 4, 2]);
  const to = '0x000000000000000000000000000000000000dead';
  const block = await rpc('eth_blockNumber', []);
  async function verify(args) {
    const data = '0x' + selector + args.flat().map(w => w.slice(2).padStart(64, '0')).join('');
    const result = await rpc('eth_call', [{ to, data }, block, { [to]: { code: '0x' + contract['bin-runtime'] } }]);
    assert.match(result, /^0x0{63}[01]$/);
    return BigInt(result);
  }
  assert.equal(await verify(words), 1n);
  for (let i = 0; i < 3; i++) {
    const changed = structuredClone(words);
    changed[i].fill('0x0'); // EIP-2537 infinity
    assert.equal(await verify(changed), 0n);
  }
  for (const i of [0, 1]) {
    const changed = structuredClone(words);
    changed[3][i] = '0x' + (BigInt(words[3][i]) ^ 1n).toString(16);
    assert.equal(await verify(changed), 0n);
  }
  console.log('Base Sepolia verified Claim and rejected five controls at block', BigInt(block));
}
