// SPDX-License-Identifier: Apache-2.0

/**
 * Regression replay against a real Turnkey-signed ADR-036 envelope.
 *
 * `tests/fixtures/demo-baseline.json` was captured during the Phase C live
 * run (see pages/sign.tsx). It contains the exact wire-format values that
 * any Cosmos verifier would receive: challenge, address, compressed pubkey,
 * raw r||s base64 signature, and the SHA-256 digest of the canonical
 * envelope.
 *
 * Three checks:
 *   1. Structural shape (lengths + bech32 prefix + hex/base64 charsets).
 *   2. The captured digest equals SHA-256 of the canonical envelope we
 *      reconstruct from {challenge, address}. Anchors envelope canonicity.
 *   3. The captured signature verifies against the captured pubkey. The
 *      core regression check — if any of the wire-format steps drift
 *      (raw r||s vs DER, base64 vs base64URL, chain_id="" canonicalization,
 *      HASH_FUNCTION_NO_OP semantics), this test fails.
 *
 * Zero Turnkey calls.
 */

import { describe, expect, it } from 'vitest';
import { toHex } from '@cosmjs/encoding';
import { buildAdr036Digest } from '../lib/signer/adr036';
import { verifyAdr036 } from '../lib/signer/verify';
import baseline from './fixtures/demo-baseline.json';

describe('Fixture replay (real Turnkey-signed envelope)', () => {
  it('has a well-formed shape', () => {
    expect(baseline.chainHrp).toMatch(/^[a-z]+$/);
    expect(baseline.challenge.length).toBeGreaterThan(0);
    expect(baseline.address).toMatch(
      new RegExp(`^${baseline.chainHrp}1[a-z0-9]+$`),
    );
    expect(baseline.publicKeyHexCompressed).toMatch(/^(02|03)[0-9a-f]{64}$/);
    expect(baseline.publicKeyHexCompressed.length).toBe(66);
    expect(baseline.signatureBase64).toMatch(/^[A-Za-z0-9+/=]+$/);
    expect(baseline.signatureBase64.length).toBe(88);
    expect(baseline.digestHex).toMatch(/^[0-9a-f]{64}$/);
  });

  it('digestHex equals SHA-256 of the canonical ADR-036 envelope', () => {
    const { digest } = buildAdr036Digest(baseline.challenge, baseline.address);
    expect(toHex(digest)).toBe(baseline.digestHex);
  });

  it('verifies the captured signature against the captured pubkey', async () => {
    const ok = await verifyAdr036({
      challenge: baseline.challenge,
      signerAddress: baseline.address,
      signatureBase64: baseline.signatureBase64,
      pubkeyHexCompressed: baseline.publicKeyHexCompressed,
    });
    expect(ok).toBe(true);
  });
});
