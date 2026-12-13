# Base Sepolia OAuth demo

The [website](https://oauth.emailwallet.org) uses [the Azure API](https://oauth-api.zk.email/api/relayerEmailAddr) and the contracts in [base-sepolia.json](base-sepolia.json). Chain 84532 only. The original emailwallet.org API hostname still needs a DNS change and its own certificate. Preserve old wallet data separately. A new signup produces a different test wallet.

## Trust and deployment

The deployer controls upgrades. A separate offline testnet signer authorizes DKIM updates. Neither belongs in the cluster. Gmail selectors 20260707 and 20251104 were checked against DNS and the archive before registration. For rotations, recheck DNS and the domain, recompute the wallet public key hash and verify the registry signature before submitting. Retired selector 20230601 was deliberately omitted. Other domains and automatic oracle updates are outside this deployment.

The template uses one pod, an isolated PostgreSQL volume, the relayer with committed ABI bindings, the hash-checked BN254 prover and a Gmail gateway. Only the gateway listens outside loopback. The gateway binds a reply to the original recipient, subject, random message ID and 24-hour window. The relayer validates DKIM and generates the proof. An accepted reply only means processing started. Confirm activation separately.

1. Use a dedicated namespace and service account oauth-v2. Provision the oauth-db ReadWriteOnce volume, a certificate named oauth-api with TLS secret oauth-api-tls, and the gateway ConfigMap oauth-gateway from gateway.py.
2. Supply runtime (RELAYER_EMAIL_ADDR, ERROR_EMAIL_ADDRESSES, PRIVATE_KEY for the registered relayer, DATABASE_URL), postgres (POSTGRES_PASSWORD), mail (MAILBOX, SMTP_PASS, IMAP_PASS) and challenge (CHALLENGE_KEY, 32 random bytes encoded as hex) through the secret manager. Never put credentials in the manifests.
3. Replace REGISTRY_HOST with the approved image registry. Check the image digests against the release. Apply stack.yaml before ingress.yaml. Require all containers ready. Avoid running a second mailbox poller. Run python3 -B check_gateway.py and node --test ../check.test.mjs from this directory.
4. Verify the mailbox, synthetic account lookup, inactive status, valid signup and Gmail reply, completed activation and a TEST token transfer. A live inbox round trip and transfer still need verification. Keep the public ingress limited to the five exact SDK routes. Monitor for proof contention because the prover accepts one job at a time. The gateway rate limits are local to this single pod.
5. Roll back the Render deploy and its four public build settings together if needed. Remove the v2 ingress and scale the deployment to zero to stop new requests and polling. Retain the database volume, testnet accounts and contract history. Never redirect an old client to the new deployment without changing the contract addresses.
