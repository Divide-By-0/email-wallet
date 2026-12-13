import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

export const fields = {
  bn128: 21888242871839275222246405745257275088548364400416034343698204186575808495617n,
  bls12381: 52435875175126190479447740508185965837690552500527637822603658699938581184513n,
};

export const sample = {
  email_addr: [...Buffer.from('alice@example.org'), ...Array(239).fill(0)],
  cm_rand: '123',
  account_code: '456',
};

export async function scratch(run) {
  const dir = mkdtempSync(join(tmpdir(), 'wallet-curve-'));
  try {
    cpSync('../src', join(dir, 'src'), { recursive: true });
    cpSync('node_modules/circomlib/circuits', join(dir, 'circomlib/circuits'), { recursive: true });
    cpSync('signature.circom', join(dir, 'src/signature.circom'));
    await run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function compile(dir, name, field) {
  assert(Object.hasOwn(fields, field));
  execFileSync(join(process.cwd(), 'node_modules/.bin/circom2'),
    ['src/' + name + '.circom', '-l', '.', '--prime', field, '--r1cs', '--wasm', '--O2'],
    { cwd: dir, stdio: 'inherit' });
}

export async function calculator(dir, name, field) {
  compile(dir, name, field);
  const path = join(dir, name + '_js');
  const build = createRequire(import.meta.url)(join(path, 'witness_calculator.js'));
  const wc = await build(readFileSync(join(path, name + '.wasm')));
  assert.equal(wc.prime, fields[field]);
  return async (input, size) => (await wc.calculateWitness(input, true)).slice(1, 1 + size);
}
