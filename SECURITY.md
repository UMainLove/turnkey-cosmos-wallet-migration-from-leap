# Security Policy

This repo demonstrates cryptographic key handling: mnemonic import, Cosmos secp256k1 signatures, Turnkey API stamping, and WebAuthn passkey flows. Bugs in this surface can lead to key disclosure, signature forgery, or migration failures that lose access to user wallets. Please treat them seriously.

## Supported versions

This is a demo repository. Only the `main` branch is actively maintained.

## Reporting a vulnerability

**Do not open a public issue for security bugs.**

Email: **ephyrian.hub@protonmail.com**

Please include:

- A description of the issue and its impact.
- A minimal reproduction (commit hash, environment, steps).
- Whether the issue is exploitable within the demo's scope, or only in derivative code.

You can expect an initial acknowledgement within 7 days.

## Out of scope

- The example mnemonic committed to this repo (once Phase B lands) controls a public testnet wallet on purpose. It is documented as compromised. Do not report its address as a finding.
- Issues in upstream dependencies (`@turnkey/*`, `@cosmjs/*`, Next.js, etc.) — please report directly to those projects.
- Issues in your own derivative code that are not present in this repo's `main` branch.

## Known issues — accepted for this demo

### Elliptic risky-primitive in transitive `@cosmjs/crypto@0.33.x`

GHSA advisory category: *Uses a Cryptographic Primitive with a Risky Implementation* (severity: low). The deprecated [`elliptic`](https://github.com/indutny/elliptic) library is pulled in transitively by `@cosmjs/crypto@0.33.x`, which is in turn pinned by `@turnkey/cosmjs@0.8.30` (`@cosmjs/*@^0.33`).

**Why we can't bump:** `@cosmjs/crypto` 0.34+ replaced the elliptic-based stack with `@noble/*` and `@scure/bip39`, but no released version of `@turnkey/cosmjs` targets `@cosmjs/*@0.34+` yet. Bumping `@cosmjs/*` alone re-creates the dual-`TurnkeyClient` type instance problem the C4 commit resolved.

**Why the impact is bounded for this demo:**

- The demo is testnet-only. The committed fixture (`tests/fixtures/demo-baseline.json`) records a `cheqd1...` address on `cheqd-testnet-6`. The README's testnet warning explicitly covers this.
- Phase A's sub-org bootstrap and Phase B's mnemonic import use the iframe-stamper — the seed is encrypted to Turnkey's enclave target key inside `https://import.turnkey.com` and never crosses the wire to our backend in plaintext. The elliptic-based code in `@cosmjs/crypto` only runs during *local baseline derivation* (for the equality check) and during the Phase C local verification step.
- Phase C signing happens on Turnkey's side via `signRawPayloadV2`. Our `verifyAdr036` runs *after* Turnkey returns a signature; it's a defense-in-depth round-trip check, not the trusted signer.

**Tracking:** will be resolved when Turnkey publishes `@turnkey/cosmjs` targeting `@cosmjs/*@0.34+`. Re-evaluate quarterly. Dependabot proposals to bump `@cosmjs/*` to 0.39 are unmergeable until then (they re-create the dual `TurnkeyClient` type instance issue) and are closed manually as superseded by the latest coordinated upgrade.

If you derive production code from this demo, replace `@cosmjs/crypto`'s `Secp256k1` calls with `@noble/curves/secp256k1` (already a transitive in your tree) before shipping. The demo isn't itself a library — its goal is to anchor the wire format end-to-end.
