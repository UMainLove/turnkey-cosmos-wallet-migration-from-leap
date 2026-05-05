// SPDX-License-Identifier: Apache-2.0

/**
 * Synthetic decode-and-verify test for the Turnkey P-256 backend stamper.
 * Generates a keypair, stamps a body, decodes the X-Stamp header back into
 * its constituent fields, and verifies the signature with WebCrypto using
 * the public key extracted from the stamp itself. Zero Turnkey calls.
 */

import { describe, it, expect } from 'vitest';
import { p256 } from '@noble/curves/p256';
import { generateApiKeypair, stamp } from '../lib/turnkey/stamper';

describe('Turnkey P-256 backend stamper', () => {
  it('generates a 33-byte compressed pubkey and 32-byte privkey', async () => {
    const kp = await generateApiKeypair();
    expect(kp.publicKeyHexCompressed).toMatch(/^(02|03)[0-9a-f]{64}$/);
    expect(kp.publicKeyHexCompressed.length).toBe(66);
    expect(kp.privateKeyHex).toMatch(/^[0-9a-f]{64}$/);
    expect(kp.privateKeyHex.length).toBe(64);
  });

  it('produces an X-Stamp header that decodes and verifies', async () => {
    const kp = await generateApiKeypair();
    const body = JSON.stringify({ test: 'request', timestamp: Date.now() });

    const header = await stamp(body, kp);
    expect(header.name).toBe('X-Stamp');

    const stampObj = decodeOuterStamp(header.value);
    expect(stampObj.publicKey).toBe(kp.publicKeyHexCompressed);
    expect(stampObj.scheme).toBe('SIGNATURE_SCHEME_TK_API_P256');

    const der = hexToBytes(stampObj.signature);
    expect(der[0]).toBe(0x30);

    const raw = derToRaw(der);
    expect(raw.length).toBe(64);

    const pubKey = await importVerifyKey(kp.publicKeyHexCompressed);
    const ok = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      pubKey,
      raw,
      new TextEncoder().encode(body),
    );
    expect(ok).toBe(true);
  });

  it('signature inside the stamp is hex-encoded DER, not base64URL (LESSON 11)', async () => {
    const kp = await generateApiKeypair();
    const header = await stamp('body', kp);
    const stampObj = decodeOuterStamp(header.value);
    expect(stampObj.signature).toMatch(/^[0-9a-f]+$/);
    expect(stampObj.signature).not.toMatch(/[A-Z+\-_/]/);
  });

  it('rejects 65-byte uncompressed pubkey strings (LESSON 1)', async () => {
    const kp = await generateApiKeypair();
    const broken = {
      ...kp,
      publicKeyHexCompressed:
        '04' +
        kp.publicKeyHexCompressed.slice(2) +
        'ff'.repeat(32),
    };
    await expect(stamp('body', broken)).rejects.toThrow(/66 hex chars/);
  });

  it('rejects pubkeys with the wrong leading byte', async () => {
    const broken = {
      publicKeyHexCompressed: '04' + 'aa'.repeat(32),
      privateKeyHex: 'bb'.repeat(32),
    };
    await expect(stamp('body', broken)).rejects.toThrow(/02 or 03/);
  });

  it('rejects malformed private keys', async () => {
    const kp = await generateApiKeypair();
    const broken = { ...kp, privateKeyHex: 'aa'.repeat(16) };
    await expect(stamp('body', broken)).rejects.toThrow(/64 hex chars/);
  });

  it('different bodies produce different stamps', async () => {
    const kp = await generateApiKeypair();
    const a = await stamp('hello', kp);
    const b = await stamp('world', kp);
    expect(a.value).not.toBe(b.value);
  });

  it('verification fails when the body is tampered after stamping', async () => {
    const kp = await generateApiKeypair();
    const body = '{"original":true}';
    const tampered = '{"original":false}';
    const header = await stamp(body, kp);
    const stampObj = decodeOuterStamp(header.value);

    const raw = derToRaw(hexToBytes(stampObj.signature));
    const pubKey = await importVerifyKey(kp.publicKeyHexCompressed);
    const ok = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      pubKey,
      raw,
      new TextEncoder().encode(tampered),
    );
    expect(ok).toBe(false);
  });
});

interface OuterStamp {
  publicKey: string;
  scheme: string;
  signature: string;
}

function decodeOuterStamp(value: string): OuterStamp {
  const pad = (4 - (value.length % 4)) % 4;
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(pad);
  return JSON.parse(atob(padded));
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function derToRaw(der: Uint8Array): Uint8Array<ArrayBuffer> {
  if (der[0] !== 0x30) throw new Error('not DER SEQUENCE');
  let off = 2;
  if (der[off] !== 0x02) throw new Error('expected INTEGER for r');
  const rLen = der[off + 1]!;
  let r = der.slice(off + 2, off + 2 + rLen);
  off += 2 + rLen;
  if (der[off] !== 0x02) throw new Error('expected INTEGER for s');
  const sLen = der[off + 1]!;
  let s = der.slice(off + 2, off + 2 + sLen);
  if (r.length > 32 && r[0] === 0) r = r.slice(1);
  if (s.length > 32 && s[0] === 0) s = s.slice(1);
  const out = new Uint8Array(64);
  out.set(r, 32 - r.length);
  out.set(s, 64 - s.length);
  return out;
}

async function importVerifyKey(compressedHex: string): Promise<CryptoKey> {
  const compressed = hexToBytes(compressedHex);
  const point = p256.Point.fromBytes(compressed);
  const affine = point.toAffine();
  const x = bigIntToBytes32(affine.x);
  const y = bigIntToBytes32(affine.y);
  const jwk: JsonWebKey = {
    kty: 'EC',
    crv: 'P-256',
    x: bytesToBase64Url(x),
    y: bytesToBase64Url(y),
    ext: false,
  };
  return await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  );
}

function bigIntToBytes32(n: bigint): Uint8Array {
  const out = new Uint8Array(32);
  let v = n;
  for (let i = 31; i >= 0; i--) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
