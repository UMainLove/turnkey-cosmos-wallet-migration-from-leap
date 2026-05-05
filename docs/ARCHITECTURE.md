# Architecture

Identity-preserving migration of a Cosmos browser-extension wallet (Leap, Keplr, Cosmostation, etc.) into a Turnkey-custodied embedded wallet, with WebAuthn-passkey-stamped signing.

The demo's contractual guarantee: the wallet imported into Turnkey produces the **same secp256k1 public key** and **same bech32 address** as the original mnemonic — proving identity preservation across the migration.

---

## Stack

| Layer | Choice |
|---|---|
| Runtime | Node 20 LTS (`.nvmrc`) |
| App | Next.js 14 (Pages Router) + React 18 + TypeScript |
| Styling | Tailwind CSS |
| Tests | vitest |
| Package manager | pnpm 8 (via corepack) |
| License | Apache-2.0 |

NPM dependencies, by purpose:

- `@turnkey/http` — raw client + activity wrappers (parent + sub-org-stamped HTTP).
- `@turnkey/webauthn-stamper` — frontend passkey stamper for sub-org-stamped activities at sign time.
- `@turnkey/iframe-stamper` — hosted-iframe handshake for mnemonic import.
- `@turnkey/cosmjs` — `TurnkeyDirectWallet` (`getAccounts`, `signDirect`, plus sync `initWithPublicKey`).
- `@cosmjs/amino` + `@cosmjs/crypto` + `@cosmjs/encoding` + `@cosmjs/proto-signing` + `cosmjs-types` — canonical Cosmos envelope construction, secp256k1 ops, bech32, hex/base64.
- `@noble/curves` — P-256 point compression/decompression for the backend stamper.

---

## Phases

The demo walks through three phases. The fourth "verify identity preservation" step from the original spec is folded into Phase B's UI as an inline equality check.

### Phase A — Bootstrap (parent-stamped)

**Goal:** create a Turnkey sub-organization with two layered authenticators on a single root user.

```
Browser                           Backend                        Turnkey
  │                                  │                              │
  │ navigator.credentials.create() ──┤                              │
  │   {challenge, attestation}       │                              │
  │ ─────────────────────────────────►                              │
  │                                  │ generateApiKeypair()         │
  │                                  │   (P-256, compressed hex)    │
  │                                  │                              │
  │                                  │ parentOrgClient.create        │
  │                                  │   SubOrganizationV7           │
  │                                  │ ─────────────────────────────►
  │                                  │                              │
  │                                  │ ◄───── subOrganizationId,    │
  │                                  │        rootUserIds[0]        │
  │ ◄────────────────────────────────┤                              │
  │ {subOrganizationId, userId,      │                              │
  │  apiKey: {public, private}}      │                              │
```

The two authenticators on the sub-org root user:

- `apiKeys[0]` — fresh P-256 keypair, server-held. Used for backend-stamped activities (Phase B's import flow).
- `authenticators[0]` — WebAuthn passkey collected from the browser. Used for frontend-stamped activities (Phase C's signing).

This layered model is the key pattern. Without the API key, the frontend would have to passkey-prompt for every backend activity. Without the passkey, signing requires backend custody of secrets.

**Per Turnkey ADR §3.4**, the parent organization is read-only against sub-orgs — the *only* writable activity the parent can submit against a sub-org is `ACTIVITY_TYPE_CREATE_SUB_ORGANIZATION_V7`. After creation, every subsequent wallet activity must be stamped by a credential registered on the sub-org root user.

**Billed?** No. `createSubOrganization` is not metered on the free tier.

### Phase B — Import (sub-org-stamped) + identity verification

**Goal:** import a user-paste mnemonic into the sub-org via the Turnkey-hosted iframe and verify the imported wallet's pubkey/address match the locally-derived baseline.

```
Browser                           Backend                        Turnkey
  │                                  │                              │
  │ generateBaseline(hrp)             │                              │
  │   freshly-generated mnemonic      │                              │
  │   m/44'/118'/0'/0/0 derive        │                              │
  │   compressed pubkey + cheqd1 addr │                              │
  │                                  │                              │
  │ POST /api/turnkey/init-import   ──►                              │
  │                                  │ subOrgClient.initImportWallet ►
  │                                  │ ◄──── importBundle           │
  │ ◄─────────────────────────────── │                              │
  │ {importBundle, organizationId,    │                              │
  │  userId}                          │                              │
  │                                  │                              │
  │ IframeStamper.init()              │                              │
  │ injectImportBundle(bundle, org,   │                              │
  │                    user)          │                              │
  │ ─── user pastes mnemonic in       │                              │
  │     https://import.turnkey.com    │                              │
  │ extractWalletEncryptedBundle()    │                              │
  │   {encryptedBundle}               │                              │
  │                                  │                              │
  │ POST /api/turnkey/import-wallet ──►                              │
  │                                  │ subOrgClient.importWallet     │
  │                                  │   accounts: [UNCOMPRESSED,    │
  │                                  │              COSMOS]          │
  │                                  │ ─────────────────────────────►
  │                                  │ ◄──── walletId, addresses    │
  │ ◄─────────────────────────────── │                              │
  │ {walletId, uncompressedPubkeyHex, │                              │
  │  cosmosAddress}                   │                              │
  │                                  │                              │
  │ compress(uncompressedPubkeyHex)   │                              │
  │ bech32(cheqd, hash)               │                              │
  │ → assertEqual(baseline, imported) │                              │
```

The mnemonic never leaves the user's browser as plaintext. The Turnkey-hosted iframe (`https://import.turnkey.com`) is a trusted intermediate that encrypts the mnemonic to the enclave's target public key (ECIES) before emitting an `encryptedBundle`. The host page and the backend only ever see the encrypted bundle.

**Two-format `accounts[]` pattern.** Turnkey's `ADDRESS_FORMAT` enum has `ADDRESS_FORMAT_COSMOS` (`cosmos1...`) but no chain-specific HRPs (`cheqd1`, `juno1`, `osmo1`, ...). The wrapper requests both `ADDRESS_FORMAT_UNCOMPRESSED` (raw 65-byte pubkey hex) AND `ADDRESS_FORMAT_COSMOS`, then re-encodes the compressed pubkey to the chain HRP client-side.

**Equality check** (the migration's contractual guarantee):

```
imported.compressedPubkeyHex === baseline.compressedPubkeyHex  → ✓
imported.cheqd1Address       === baseline.cheqd1Address        → ✓
```

If either differs, the UI surfaces a red rollback banner.

**Billed?** No. `initImportWallet` and `importWallet` are not metered.

### Phase C — Sign ADR-036 challenge (passkey-stamped)

**Goal:** sign an ADR-036 (`signArbitrary`) challenge with the imported wallet, stamped by the WebAuthn passkey enrolled in Phase A.

```
Browser                                        Turnkey
  │                                              │
  │ GET /api/turnkey/sign-config ────────────────►
  │   (Origin gate, NOT auth-protected)           │
  │ ◄── {organizationId, signWith, apiBaseUrl}   │
  │                                              │
  │ buildSignerContext()                          │
  │   WebauthnStamper({rpId})                     │
  │   TurnkeyDirectWallet.initWithPublicKey()     │
  │     (sync, local bech32 derive, no sig)       │
  │   getAccounts() → {address, pubkey}           │
  │                                              │
  │ user enters challenge string                  │
  │                                              │
  │ buildAdr036Digest(challenge, address)         │
  │   StdSignDoc{chain_id="", memo="",            │
  │              account_number="0",              │
  │              sequence="0",                    │
  │              fee={amount:[],gas:"0"},         │
  │              msgs:[sign/MsgSignData{          │
  │                signer, data:base64(challenge) │
  │              }]}                              │
  │   serializeSignDoc → SHA-256                  │
  │                                              │
  │ signRawPayloadV2 (passkey prompt) ────────────►
  │   {signWith, payload: hex(digest),            │
  │    encoding: HEXADECIMAL,                     │
  │    hashFunction: NO_OP}                       │
  │ ◄────── {r, s, v}                            │
  │                                              │
  │ rs = concat(fromHex(r), fromHex(s))           │
  │ signatureBase64 = toBase64(rs)                │
  │                                              │
  │ verifyAdr036(challenge, address,              │
  │              signatureBase64, pubkey)         │
  │   (local @cosmjs/crypto round-trip)           │
```

The signer context is built once per session. `TurnkeyDirectWallet.initWithPublicKey` is synchronous and derives the bech32 address locally — saving a Turnkey round-trip (and a billed sig) compared to the async `init()` which fetches the pubkey from Turnkey.

**`sign-config` is NOT auth-protected.** It is the *first* call in a re-auth flow on a logged-out session. Auth requires a signature; signature requires the signer context; signer context requires `sign-config`. Chicken-and-egg. The values returned are non-secret (a sub-org UUID and a public key); same-origin enforcement via the `Origin` header is sufficient CSRF protection.

**Wire format on success:**

| Field | Value |
|---|---|
| `r` | hex-encoded ECDSA r |
| `s` | hex-encoded ECDSA s |
| Wire signature | `base64(concat(fromHex(r), fromHex(s)))` — **64 bytes raw r&#124;&#124;s, NOT DER** |
| Pubkey | compressed 33-byte hex (66 chars) |

**Billed?** Yes. 1 sig per `signRawPayloadV2` call.

---

## Stamper wire format (backend P-256)

For backend / parent-org / sub-org-API-key stamping (NOT WebAuthn):

```
X-Stamp: base64URL(JSON.stringify({
  publicKey: <66-char compressed P-256 hex>,
  scheme:    "SIGNATURE_SCHEME_TK_API_P256",
  signature: <DER ECDSA signature, HEX-encoded>,
}))
```

Two encodings stack: the **outer** wrapping is base64URL; the **inner** signature field is hex-encoded DER. The defensive asserts in `lib/turnkey/stamper.ts` enforce 33-byte compressed pubkeys and 32-byte private keys before any HTTP call.

Browser-side WebAuthn stamping is delegated to `@turnkey/webauthn-stamper` and `@turnkey/iframe-stamper` — those wrap the hosted iframe / `navigator.credentials.get()` flow and emit the same `{stampHeaderName, stampHeaderValue}` pair.

---

## Project layout

```
turnkey-cosmos-wallet-migration-from-leap/
├── lib/
│   ├── api-helpers.ts          # method/origin guards, env loading
│   ├── baseline.ts             # BIP39 + Slip10 + secp256k1 + bech32
│   ├── cosmos/
│   │   └── address.ts          # uncompressed → compressed → chain-HRP bech32
│   ├── signer/
│   │   ├── adr036.ts           # pure: canonical envelope + SHA-256 digest
│   │   ├── verify.ts           # pure: 64-byte raw r||s + 33-byte pubkey verify
│   │   └── turnkey-signer.ts   # WebauthnStamper + DirectWallet + sign flow
│   ├── turnkey/
│   │   ├── activities.ts       # typed wrappers for the four activities
│   │   ├── client.ts           # parentOrgClient / subOrgClient builders
│   │   ├── stamper.ts          # P-256 backend stamper (X-Stamp header)
│   │   └── types.ts            # re-exports + local helper shapes
│   └── webauthn/
│       └── enroll.ts           # navigator.credentials.create wrapper
│
├── pages/
│   ├── _app.tsx, _document.tsx, index.tsx
│   ├── bootstrap.tsx           # Phase A UI
│   ├── import.tsx              # Phase B UI (iframe)
│   ├── sign.tsx                # Phase C UI
│   └── api/turnkey/
│       ├── bootstrap.ts        # POST: parent-stamped createSubOrganization
│       ├── init-import.ts      # POST: sub-org-stamped initImportWallet
│       ├── import-wallet.ts    # POST: sub-org-stamped importWallet
│       └── sign-config.ts      # GET:  non-secret signer config
│
├── tests/
│   ├── adr036.roundtrip.test.ts  # synthetic envelope + signature round-trip
│   ├── stamper.test.ts           # synthetic stamp encode → decode → verify
│   ├── fixture.replay.test.ts    # replay against live-captured envelope
│   └── fixtures/
│       └── demo-baseline.json    # captured during Phase C live run
│
└── docs/
    ├── ARCHITECTURE.md         # this file
    └── images/
        └── dashboard.png
```

---

## Testing strategy

| Test | Source of truth | Live? |
|---|---|---|
| `adr036.roundtrip.test.ts` | Locally-generated keypair, `@cosmjs/crypto` for both sides | No |
| `stamper.test.ts` | Locally-generated P-256 keypair, WebCrypto for both sides | No |
| `fixture.replay.test.ts` | Live-captured envelope (Phase C run) saved as JSON | No (replay only) |

**No test ever calls Turnkey live.** The synthetic round-trips anchor each wire format independently of the network; the fixture replay anchors the format against drift over time using a real signature captured once.

---

## Sig accounting (Turnkey free tier)

The free tier caps at **25 signatures lifetime** per dev org. Activities used by this demo:

| Activity | Billed? |
|---|---|
| `ACTIVITY_TYPE_CREATE_SUB_ORGANIZATION_V7` | No |
| `ACTIVITY_TYPE_INIT_IMPORT_WALLET` | No |
| `ACTIVITY_TYPE_IMPORT_WALLET` | No |
| `ACTIVITY_TYPE_SIGN_RAW_PAYLOAD_V2` | **Yes — 1 sig/call** |

A full end-to-end run (Phase A + B + one Phase C signature) costs **1 sig**. Reserve a few sigs for retries.
