// Local experiment only. Never persist or deploy the single-party setup.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { groth16, zKey, curves } from 'snarkjs';
import { compile, fields, sample, scratch } from './harness.mjs';

const field = 'bls12381';
await scratch(async dir => {
  compile(dir, 'claim', field);
  const file = name => join(dir, name);
  const cli = (...args) => execFileSync(join(process.cwd(), 'node_modules/.bin/snarkjs'),
    args, { cwd: dir, stdio: 'inherit' });
  const entropy = () => '-e=' + randomBytes(48).toString('hex');
  cli('powersoftau', 'new', field, '10', 'start.ptau');
  cli('powersoftau', 'contribute', 'start.ptau', 'one.ptau', entropy());
  cli('powersoftau', 'prepare', 'phase2', 'one.ptau', 'ready.ptau');
  cli('groth16', 'setup', 'claim.r1cs', 'ready.ptau', 'initial.zkey');
  cli('zkey', 'contribute', 'initial.zkey', 'test.zkey', entropy());
  const curve = await curves.getCurveFromName(field);
  try {
    const key = file('test.zkey');
    const vk = await zKey.exportVerificationKey(key);
    assert.equal(vk.curve, field);
    assert.notDeepEqual(vk.vk_gamma_2, vk.vk_delta_2);
    const { proof, publicSignals } = await groth16.fullProve(sample, file('claim_js/claim.wasm'), key);
    assert.equal(proof.curve, field);
    assert.equal(publicSignals.length, 2);
    assert(await groth16.verify(vk, publicSignals, proof));
    for (const i of [0, 1]) {
      for (const value of [BigInt(publicSignals[i]) + 1n, fields[field], -1n]) {
        const changed = [...publicSignals];
        changed[i] = String(value);
        assert.equal(await groth16.verify(vk, changed, proof), false);
      }
    }
    for (const part of ['pi_a', 'pi_b', 'pi_c']) {
      const infinity = part === 'pi_b' ? [['0','0'], ['1','0'], ['0','0']] : ['0','1','0'];
      assert.equal(await groth16.verify(vk, publicSignals, { ...proof, [part]: infinity }), false);
    }
    cli('zkey', 'export', 'solidityverifier', 'test.zkey', 'Verifier.sol');
    assert.match(readFileSync(file('Verifier.sol'), 'utf8'), /uint(?:256)?\[8\]/);
    if (process.argv.includes("--base")) {
      const { checkBase } = await import("./base.mjs");
      await checkBase(dir, proof, publicSignals);
    }
    console.log('BLS12-381 Claim verified, negative controls rejected, Solidity verifier exported.');
  } finally {
    await curve.terminate();
  }
});
