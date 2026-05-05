# Cosmos Wallet Migration to Turnkey

> Identity-preserving migration from Leap/Keplr-style Cosmos wallets to a Turnkey embedded wallet, with WebAuthn-passkey signing.

![Dashboard — three phases of the migration demo](docs/images/dashboard.png)

## Why this exists

- Browser-extension Cosmos wallets (Leap, Keplr, Cosmostation, etc.) are increasingly fragile: deprecation timelines, vendor lock-in, no programmatic recovery.
- Turnkey's existing Cosmos examples cover only `signDirect` (proto txs) — not `signArbitrary` (ADR-036), the workhorse of wallet-attestation login flows.
- Cheqd's docs do not currently cover migration from Studio-DID-holder wallets to a third-party custodial signer.

This repo demonstrates an end-to-end migration that:

- Imports a user-paste mnemonic into a Turnkey sub-organization via the iframe-stamper (the seed never leaves the iframe as plaintext).
- Signs ADR-036 challenges via a WebAuthn passkey-stamped Turnkey activity.
- Preserves the wallet's secp256k1 public key and bech32 address — proving identity continuity across the migration.

## Architecture at a glance

Three phases (Phase D — identity verification — is folded into Phase B's UI as an inline equality check):

- **Phase A — Bootstrap.** Enroll a WebAuthn passkey on the device and create a Turnkey sub-organization with layered authenticators (sub-org API key + passkey). Parent-stamped. Not billed.
- **Phase B — Import.** Generate or paste a BIP39 mnemonic, derive its baseline values locally, and import it into Turnkey via the iframe-stamper. Verify the imported wallet's compressed pubkey and `cheqd1...` address byte-equal the baseline. Sub-org-stamped. Not billed.
- **Phase C — Sign.** Sign an ADR-036 (`signArbitrary`) challenge via the passkey-stamped sub-org wallet. Verify locally with `@cosmjs/crypto`. **1 free-tier signature per call.**

Full technical narrative — wire formats, the two-format `accounts[]` pattern, sig accounting, project layout, testing strategy — in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Quick start

```bash
pnpm install
cp .env.example .env
# fill TURNKEY_PARENT_* values from your https://app.turnkey.com dashboard
pnpm dev
# open http://localhost:3000
```

Run the phases in order from the dashboard. Each phase appends new env vars to `.env` on success — restart `pnpm dev` between phases to pick them up.

## Stack

- Next.js 14 (Pages Router) + React 18 + TypeScript
- Tailwind CSS
- `@turnkey/http`, `@turnkey/webauthn-stamper`, `@turnkey/iframe-stamper`, `@turnkey/cosmjs`
- `@cosmjs/amino`, `@cosmjs/crypto`, `@cosmjs/encoding`, `@cosmjs/proto-signing`, `cosmjs-types`
- `@noble/curves` (P-256 point compression for the backend stamper)
- vitest

## Tests

```bash
pnpm test         # vitest run
pnpm typecheck    # tsc --noEmit
pnpm lint         # next lint
pnpm build        # next build (production)
```

Three test files, no live Turnkey calls:

- `tests/adr036.roundtrip.test.ts` — synthetic envelope + signature round-trip with a fresh secp256k1 keypair.
- `tests/stamper.test.ts` — synthetic P-256 stamper encode → decode → verify via WebCrypto.
- `tests/fixture.replay.test.ts` — replays a real Turnkey-signed envelope (`tests/fixtures/demo-baseline.json`, captured during a Phase C live run) as the regression anchor against wire-format drift.

## Testnet warning

The fixture in `tests/fixtures/demo-baseline.json` records a real testnet address and a real captured signature. The mnemonic that produced them is **not** committed — but the address is publicly visible on `https://testnet-explorer.cheqd.io` and is for testnet only. Never fund any address surfaced by this demo with mainnet tokens.

## License

Apache-2.0 — see [`LICENSE`](./LICENSE).
