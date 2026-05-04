# Cosmos Wallet Migration to Turnkey

> Identity-preserving migration from Leap/Keplr-style Cosmos wallets to a Turnkey embedded wallet, with WebAuthn-passkey signing.

**Status:** under construction. Scaffold complete; Phases A–D land in upcoming commits.

## Why this exists

- Browser-extension Cosmos wallets (Leap, Keplr, Cosmostation, etc.) are increasingly fragile: deprecation timelines, vendor lock-in, no programmatic recovery.
- Turnkey's existing Cosmos examples cover only `signDirect` (proto txs) — not `signArbitrary` (ADR-036), the workhorse of wallet-attestation login flows.
- Cheqd's docs do not currently cover migration from Studio-DID-holder wallets to a third-party custodial signer.

This repo demonstrates an end-to-end migration that:

- Imports a user-paste mnemonic into a Turnkey sub-organization via the iframe-stamper (the seed never leaves the iframe as plaintext).
- Signs ADR-036 challenges via a WebAuthn passkey-stamped Turnkey activity.
- Preserves the wallet's secp256k1 public key and bech32 address — proving identity continuity across the migration.

## Architecture

Four phases:

- **Phase A** — Bootstrap a Turnkey sub-org (parent-stamped) with layered authenticators (sub-org API key + WebAuthn passkey).
- **Phase B** — Import the user's mnemonic via Turnkey's iframe-stamper.
- **Phase C** — Sign ADR-036 challenges via WebAuthn-stamped `sign_raw_payload`.
- **Phase D** — Verify identity preservation (pubkey + address parity).

Detailed narrative lands in `docs/ARCHITECTURE.md`.

## Quick start

```bash
pnpm install
cp .env.example .env
# fill TURNKEY_PARENT_* values from your https://app.turnkey.com dashboard
pnpm dev
# open http://localhost:3000
```

## Stack

- Next.js (Pages Router) + React + TypeScript
- Tailwind CSS
- `@turnkey/http`, `@turnkey/webauthn-stamper`, `@turnkey/iframe-stamper`, `@turnkey/cosmjs`
- `@cosmjs/amino`, `@cosmjs/crypto`, `@cosmjs/encoding`, `@cosmjs/proto-signing`, `cosmjs-types`
- vitest

## Testnet warning

> Once Phase B lands, an example mnemonic will be committed to this repo for reproducibility. It controls a public **testnet** wallet. NEVER fund it with mainnet tokens. Anyone reading the repo can spend whatever's there.

## Lessons learned

Eleven gotchas catalogued in `docs/LESSONS-LEARNED.md`.

## License

Apache-2.0 — see [`LICENSE`](./LICENSE).
