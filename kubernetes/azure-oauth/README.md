The active Gmail demo uses the [fresh Base Sepolia deployment](v2/README.md). The recovery instructions below refer to the previous database and contracts.

# Recover the Base Sepolia OAuth relayer on AKS

These templates deliberately separate private startup and public routing. Keep this directory out of automatic deployment until recovery is complete. The old GKE manifest targets another host. Do not apply it alongside these files.

1. Recover the original image digest, verified mailbox and mail workers, signing identity, core and OAuth contracts, database binding, prover keys and supporting endpoints. Match chain 84532 and the old wallet version. Confirm signer and account derivation against a known fixture. The private key determines relayer randomness. Do not generate a replacement or run setup. Check that old writers and pollers are fenced and take a recoverable database snapshot.
2. Use a dedicated namespace and provision wallet-oauth-runtime privately with the verified runtime configuration required by packages/relayer/src/config.rs. Supply SMTP and IMAP separately and mount any required IC identity through the deployment's secret provider. Use a database clone, a test mailbox and isolated transaction infrastructure for the first rehearsal. The process starts background tasks. Even private startup can have side effects.
3. Render IMAGE_BY_DIGEST with the exact image@sha256 reference. Validate with kubectl apply --dry-run=server in the target namespace. Apply private.yaml only. Start one replica after checking the bindings. Forward service/wallet-oauth on 8453:80 and run the following with EXPECTED_MAILBOX set independently from the recovered service.

```sh
node check.mjs http://127.0.0.1:8453
```

4. Verify a known test account and complete a controlled signup, activation and ephemeral transaction on the rehearsal stack. Validate signer, prover, mail delivery and a single writer before activating the restored configuration. Recheck privately. Confirm certificate issuance and routing with the cluster operator. Use DNS validation or a preissued certificate for pre-cutover TLS. Apply ingress.yaml only after private validation. Confirm TLS and the exact five SDK paths against the Azure ingress IP before changing DNS.
5. Preserve the previous record and TTL. After cutover verify authoritative DNS, TLS, browser CORS and the SDK. Run the public check below. It reads the mailbox and looks up a reserved synthetic address. It cannot establish signing or mail delivery.

```sh
node check.mjs https://oauth-api.emailwallet.org
```

On failure withdraw ingress, stop the relayer and mail workers, restore the prior DNS record and reconcile writes before reactivating any other writer. Restoring the old DNS record alone will not restore service.
