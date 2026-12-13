# Private Email Wallet prover

This sidecar implements the three POST routes from the v1.2.0 Modal prover using the wallet's original BN254 parameters. Run it only beside the relayer, in the same network namespace. Set PROVER_ADDRESS on the relayer to http://127.0.0.1:8081. The sidecar has no mailbox, signing key, database or network dependency at runtime. Keep all prover routes off the public ingress.

Use the params.zip link from ../local_setup.sh. Check SHA-256 before extracting the archive. The expected digest is `460da41466324d1ce7b3f909864736ccbf0f2f15589643f0292bff3e079ae579`. Mount the extracted directory read-only at /params. Startup checks each required WASM and zkey against its pinned SHA-256. The checks pin the recovered files and do not establish the original ceremony's provenance.

From this directory with Node 22 or later, run the following commands.

```sh
npm ci --ignore-scripts
PARAMS_DIR=/absolute/path/to/params npm test
PARAMS_DIR=/absolute/path/to/params npm start
```

Without PARAMS_DIR the unit tests skip the archived Claim proof. The integration test checks the real HTTP response through snarkjs and rejects a modified commitment. Budget memory for the larger email circuits. The server handles one proof at a time, returns 503 while busy and keeps witness material in memory. The legacy Rust client does not retry 503 responses. Add queueing or verify single-request operation before public traffic. Keep the existing BN254 backend separate from the experimental curve tests.
