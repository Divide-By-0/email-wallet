# Wallet curve compatibility

Run from this directory on Node 22 or later. This isolated experiment defaults to BLS12-381 for proving. The wallet still uses BN254.

```sh
npm ci --ignore-scripts
npm test
npm run prove
# Optional, requires native solc and a public Base Sepolia RPC connection
npm run prove -- --base
```

The tests fetch two checksum-pinned Grumpkin sources from the commit in the wallet lockfile. They compile the actual Claim and Announcement circuits and the signature and nullifier gadgets under both fields. Fixtures are synthetic. The proof command creates a disposable single-party setup, proves Claim, checks the result and negative controls, exports Solidity, and deletes its working directory on normal exit. Never reuse these keys. The optional simulation uses eth_call with a code override. It signs and deploys nothing.

## What survives a field change

* The byte packing tests cover all 256 positions, including the eight-byte tail. The RSA tests cover all 17 limb positions. The reference uses integer shifts independent of the circuit. These are bounded tests, not exhaustive over all field elements.
* The sample commitment, salt, signature digest and nullifier **all change**. The BLS values characterize how circomlib 2.0.5 behaves under a different modulus. They provide no assurance that the Poseidon parameters are suitable there. Preserve the old account derivation and replay history or design an audited mapping before switching any writer. Never accept a second redemption just because the nullifier changed.
* The locked Grumpkin scalar multiplication starts at (0,1). Its generator fails the same curve equation over BLS Fr. A 254-bit scalar decomposition also misses part of BLS Fr. Keep account creation and sender proofs on the old path pending a full gadget and protocol review. The test separately checks projective G1/G2 identity encodings and the all-zero EIP-2537 encoding in the optional simulation.
* The four existing Solidity verifiers embed BN254 scalar and base moduli. Keep their keys, ABI, contracts and proof routing together. Give a future version a separate verifier, explicit version binding, reviewed parameters, production ceremony and end-to-end DKIM, account, claim, sender and replay tests. A failed verification must never trigger a retry on a different curve.

## Upstream constraints

[Circom 2.2.3](https://github.com/iden3/circom/releases/tag/v2.2.3) runs through the pinned circom2 package. [snarkjs 0.8.0](https://github.com/iden3/snarkjs#verifiers-for-the-bls12-381-curve) supports the BLS Groth16 verifier using [EIP-2537](https://eips.ethereum.org/EIPS/eip-2537). [Rapidsnark v0.0.8](https://github.com/iden3/rapidsnark/blob/v0.0.8/src/prover.cpp) checks the BN254 prime.

[Noir 1.0.0](https://github.com/noir-lang/noir/blob/v1.0.0/acvm-repo/acir_field/src/lib.rs) has an optional BLS scalar field. Its [CLI](https://github.com/noir-lang/noir/blob/v1.0.0/tooling/nargo_cli/Cargo.toml) selects BN254 and [Barretenberg 6.1.0 Ultra](https://github.com/AztecProtocol/aztec-packages/blob/v6.1.0/barretenberg/cpp/src/barretenberg/flavor/ultra_flavor.hpp) uses BN254. A Noir backend migration remains separate work.
