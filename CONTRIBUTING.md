# Contributing

Thanks for considering a contribution.

## Development setup

```bash
nvm use         # Node 20 LTS (see .nvmrc)
corepack enable # for pnpm
pnpm install
cp .env.example .env
# fill TURNKEY_PARENT_* values from your https://app.turnkey.com dashboard
pnpm dev
```

## Before opening a PR

- `pnpm typecheck` — TypeScript clean
- `pnpm lint` — ESLint clean
- `pnpm test` — vitest green
- `pnpm build` — Next.js production build succeeds
- No real `.env` file in the diff
- No Turnkey credentials, activity exports, or other dashboard downloads in the diff (`turnkey-*.json` is gitignored — keep it that way)

CI runs all four checks on every push and pull request.

## Free-tier signature budget

Turnkey free-tier dev organizations cap at **25 signatures lifetime**. Activities billed in this repo:

- `ACTIVITY_TYPE_SIGN_RAW_PAYLOAD_V2` — 1 sig per call (Phase C).

All other activities used here (`createSubOrganizationV8`, `initImportWallet`, `importWallet`) are not billed on the free tier.

Tests must NOT call Turnkey live. Use:

- The synthetic round-trip test (`tests/adr036.roundtrip.test.ts`) for unit coverage.
- The captured fixture (`tests/fixtures/demo-baseline.json`) for regression replay.

## Commit style

- Imperative subject ("add iframe handshake", not "added iframe handshake").
- Reference the relevant PR target (e.g. `tkhq/sdk` examples, `cheqd/cheqd-website`) in the body where applicable.

## License

Contributions are accepted under Apache-2.0 — see [`LICENSE`](./LICENSE).
