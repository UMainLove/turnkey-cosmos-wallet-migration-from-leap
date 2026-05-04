// SPDX-License-Identifier: Apache-2.0

import { describe, it, expect } from 'vitest';
import { rawSecp256k1PubkeyToRawAddress } from '@cosmjs/amino';
import { Random, Secp256k1 } from '@cosmjs/crypto';
import { toBase64, toBech32, toHex } from '@cosmjs/encoding';
import { buildAdr036Digest } from '../lib/signer/adr036';
import { verifyAdr036 } from '../lib/signer/verify';

const TEST_HRP = 'cheqd';

interface FreshIdentity {
  privkey: Uint8Array;
  compressed: Uint8Array;
  address: string;
}

async function freshIdentity(): Promise<FreshIdentity> {
  const privkey = Random.getBytes(32);
  const keypair = await Secp256k1.makeKeypair(privkey);
  const compressed = Secp256k1.compressPubkey(keypair.pubkey);
  const address = toBech32(TEST_HRP, rawSecp256k1PubkeyToRawAddress(compressed));
  return { privkey, compressed, address };
}

async function signLocally(privkey: Uint8Array, digest: Uint8Array): Promise<Uint8Array> {
  const sig = await Secp256k1.createSignature(digest, privkey);
  return new Uint8Array([...sig.r(32), ...sig.s(32)]);
}

describe('ADR-036 round-trip (synthetic, no Turnkey)', () => {
  it('signs and verifies a challenge with a fresh secp256k1 keypair', async () => {
    const { privkey, compressed, address } = await freshIdentity();
    const challenge = 'login-challenge-' + Date.now();

    const { digest } = buildAdr036Digest(challenge, address);
    const rs = await signLocally(privkey, digest);

    const ok = await verifyAdr036({
      challenge,
      signerAddress: address,
      signatureBase64: toBase64(rs),
      pubkeyHexCompressed: toHex(compressed),
    });

    expect(ok).toBe(true);
  });

  it('rejects a tampered challenge', async () => {
    const { privkey, compressed, address } = await freshIdentity();
    const original = 'original-challenge';

    const { digest } = buildAdr036Digest(original, address);
    const rs = await signLocally(privkey, digest);

    const ok = await verifyAdr036({
      challenge: 'tampered-challenge',
      signerAddress: address,
      signatureBase64: toBase64(rs),
      pubkeyHexCompressed: toHex(compressed),
    });

    expect(ok).toBe(false);
  });

  it('rejects a tampered signer address (envelope binds to address)', async () => {
    const { privkey, compressed, address } = await freshIdentity();
    const challenge = 'address-tamper-test';

    const { digest } = buildAdr036Digest(challenge, address);
    const rs = await signLocally(privkey, digest);

    const otherAddress = address.slice(0, -3) + 'xyz';

    const ok = await verifyAdr036({
      challenge,
      signerAddress: otherAddress,
      signatureBase64: toBase64(rs),
      pubkeyHexCompressed: toHex(compressed),
    });

    expect(ok).toBe(false);
  });

  it('produces a 64-byte raw r||s signature (not DER)', async () => {
    const { privkey, address } = await freshIdentity();
    const { digest } = buildAdr036Digest('foo', address);
    const rs = await signLocally(privkey, digest);

    expect(rs.length).toBe(64);
    expect(toBase64(rs).length).toBe(88);
  });

  it('uses the canonical ADR-036 envelope', () => {
    const challenge = 'canonical-test';
    const address = 'cheqd1xyz000000000000000000000000000000000';
    const { signDocBytes } = buildAdr036Digest(challenge, address);
    const decoded = JSON.parse(new TextDecoder().decode(signDocBytes));

    expect(decoded.chain_id).toBe('');
    expect(decoded.memo).toBe('');
    expect(decoded.account_number).toBe('0');
    expect(decoded.sequence).toBe('0');
    expect(decoded.fee).toEqual({ amount: [], gas: '0' });
    expect(decoded.msgs).toHaveLength(1);
    expect(decoded.msgs[0].type).toBe('sign/MsgSignData');
    expect(decoded.msgs[0].value.signer).toBe(address);
    expect(typeof decoded.msgs[0].value.data).toBe('string');
  });

  it('rejects malformed signature lengths', async () => {
    const { compressed, address } = await freshIdentity();
    const tooShort = toBase64(new Uint8Array(32));

    await expect(
      verifyAdr036({
        challenge: 'malformed-sig-test',
        signerAddress: address,
        signatureBase64: tooShort,
        pubkeyHexCompressed: toHex(compressed),
      }),
    ).rejects.toThrow(/64-byte raw r\|\|s signature/);
  });

  it('rejects malformed pubkey lengths', async () => {
    const { privkey, address } = await freshIdentity();
    const { digest } = buildAdr036Digest('len-test', address);
    const rs = await signLocally(privkey, digest);
    const tooShort = '00'.repeat(32);

    await expect(
      verifyAdr036({
        challenge: 'len-test',
        signerAddress: address,
        signatureBase64: toBase64(rs),
        pubkeyHexCompressed: tooShort,
      }),
    ).rejects.toThrow(/33-byte compressed pubkey/);
  });
});
