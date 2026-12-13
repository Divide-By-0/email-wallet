import { readFileSync } from 'node:fs';
import { grumpkin } from './grumpkin.mjs';
import assert from 'node:assert/strict';
import { curves } from 'snarkjs';
import { calculator, fields, sample, scratch } from './harness.mjs';

// Snapshot of the unchanged wallet circuits, not a new set of Poseidon parameters.
const vectors = {
  bn128: [
    12405928278999929294860360723481255897751513961292856278157664756673504348874n,
    14463242414443361596986769881011795535041881172255096340394432871386040750354n,
    14564849230235621929990032169233773985615777175587833996948912637530238391195n,
    18127128845484594328579110975482344836916149761949732011137189903816978385896n,
  ],
  bls12381: [
    19957510672833396622122582425021082911642540760979801177944181970833684422032n,
    48835292362536136063183686455871554250707786549395533826256242351903662043045n,
    14290973904715421001442802740926313894634424880643042772480464503745632084161n,
    2028874898359192342293799802904086844094424370565066804763063681333060855194n,
  ],
};

function pack(bytes) {
  const limbs = Array(9).fill(0n);
  bytes.forEach((byte, i) => {
    limbs[Math.floor(i / 31)] += BigInt(byte) << BigInt(8 * (i % 31));
  });
  return limbs;
}

async function checkGroups(field) {
  const curve = await curves.getCurveFromName(field, { singleThread: true });
  try {
    assert.equal(curve.r, fields[field]);
    if (field === 'bn128') {
      for (const name of ['AccountCreation', 'Announcement', 'Claim', 'EmailSender']) {
        const source = readFileSync('../../contracts/src/verifier/' + name + 'Verifier.sol', 'utf8');
        for (const key of ['r', 'q']) {
          assert(source.includes('constant ' + key + ' = ' + curve[key] + ';'), name + ' ' + key);
        }
      }
    }
    for (const group of [curve.G1, curve.G2]) {
      const infinity = group === curve.G1 ? [0n, 1n, 0n] : [[0n, 0n], [1n, 0n], [0n, 0n]];
      const zero = group.fromObject(infinity);
      assert(group.isZero(zero));
      assert.deepEqual(group.toObject(group.zero), infinity);
      assert(group.eq(group.add(group.one, zero), group.one));
      assert(group.isZero(group.add(group.one, group.neg(group.one))));
      assert(group.isZero(group.timesScalar(group.one, curve.r)));
      assert(group.eq(group.timesScalar(group.one, curve.r - 1n), group.neg(group.one)));
    }
  } finally {
    await curve.terminate();
  }
}

await scratch(async dir => {
  await grumpkin(dir);
  for (const [field, modulus] of Object.entries(fields)) {
    await checkGroups(field);
    const claim = await calculator(dir, 'claim', field);
    const announce = await calculator(dir, 'announcement', field);
    const hash = await calculator(dir, 'signature', field);
    const signature = Array.from({ length: 17 }, (_, i) => BigInt(i + 1));
    const [digest, nullifier] = await hash({ signature }, 11);
    assert.deepEqual([...await claim(sample, 2), digest, nullifier], vectors[field]);

    // The upper part of BLS Fr cannot be represented by the old 254-bit gadget.
    for (const code of [0n, 1n, fields.bn128 - 1n, fields.bn128, 2n ** 254n, modulus - 1n]) {
      if (code >= modulus) continue;
      const [commit, salt] = await claim({ ...sample, account_code: code }, 2);
      assert.equal(commit, vectors[field][0]);
      assert.notEqual(salt, vectors[field][1]);
    }
    for (const value of [0n, 1n, (1n << 121n) - 1n]) {
      for (let i = 0; i < 17; i++) {
        const limbs = Array(17).fill(0n);
        limbs[i] = value;
        const expected = Array(9).fill(0n);
        expected[Math.floor(i / 2)] = value << BigInt(121 * (i % 2));
        assert.deepEqual((await hash({ signature: limbs }, 11)).slice(2), expected);
      }
    }

    async function compare(email_addr, cm_rand) {
      const [commit] = await claim({ email_addr, cm_rand, account_code: modulus - 1n }, 2);
      assert.deepEqual(await announce({ email_addr, cm_rand }, 10), [...pack(email_addr), commit]);
    }
    for (const value of [0, 1, 255]) await compare(Array(256).fill(value), modulus - 1n);
    // Every byte position, including the partially filled final limb.
    for (let i = 0; i < 256; i++) {
      const bytes = Array(256).fill(0);
      bytes[i] = 255;
      await compare(bytes, BigInt(i));
    }
    console.log(field, 'passed group, hash, 51 signature and 259 packing cases');
  }
});
