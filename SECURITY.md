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
