import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { calculator, fields } from './harness.mjs';

// Use the exact wallet dependency without running its install script.
export async function grumpkin(dir) {
  const ref = '84ab77715b8db32cbf8a3708aec9e577c4efe232';
  assert(readFileSync('../../../yarn.lock', 'utf8').includes('circom-grumpkin.git#' + ref));
  const hashes = {
    point_mul: '659d539ab516194a5bcf197034e331f96dbca5349dd670d449f0fa5a9cabefe5',
    point_add: '8195742f7c80820f16ce53066716284a87bf3dad40ef2cf9a2a3ea678067dbf4',
  };
  for (const [name, hash] of Object.entries(hashes)) {
    const res = await fetch('https://raw.githubusercontent.com/zkemail/circom-grumpkin/' +
      ref + '/circuits/' + name + '.circom', { signal: AbortSignal.timeout(30000) });
    assert(res.ok);
    const source = await res.text();
    assert.equal(createHash('sha256').update(source).digest('hex'), hash);
    writeFileSync(join(dir, 'src', name + '.circom'), source);
  }
  cpSync(join(dir, 'circomlib'), join(dir, 'node_modules/circomlib'), { recursive: true });
  writeFileSync(join(dir, 'src/psi.circom'), [
    'pragma circom 2.1.5;', 'include "./point_mul.circom";',
    'component main = PointScalarMul(254);',
  ].join('\n'));
  const mul = await calculator(dir, 'psi', 'bn128');
  const generator = [1n, 17631683881184975370165255887551781615748388533673675138860n];
  const residual = generator[1] ** 2n - generator[0] ** 3n + 17n;
  assert.equal(residual % fields.bn128, 0n);
  assert.notEqual(residual % fields.bls12381, 0n);
  assert(fields.bn128 < 2n ** 254n && fields.bls12381 > 2n ** 254n);
  const infinity = [0n, 1n]; // Grumpkin gadget sentinel, not a Groth16 encoding.
  assert.deepEqual(await mul({ a: generator, scalar: 0 }, 2), infinity);
  assert.deepEqual(await mul({ a: generator, scalar: 1 }, 2), generator);
  for (const scalar of [2n, 1n << 253n, fields.bn128 - 1n]) {
    const [x, y] = await mul({ a: generator, scalar }, 2);
    assert.equal((y ** 2n - x ** 3n + 17n) % fields.bn128, 0n);
  }
}
