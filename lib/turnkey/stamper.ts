// SPDX-License-Identifier: Apache-2.0

/**
 * Turnkey P-256 backend stamper.
 *
 * Generates a P-256 keypair via Node WebCrypto, exports the public key in
 * COMPRESSED form (33 bytes / 66 hex chars) and the private scalar as 32-byte
 * hex. Both are persisted in env vars and consumed by createSubOrganization
 * (publicKey field) and by every sub-org-stamped activity (signing keypair).
 *
 * The X-Stamp HTTP header is constructed as:
 *
 *   base64URL( JSON.stringify({
 *     publicKey: <compressed hex>,
 *     scheme:    "SIGNATURE_SCHEME_TK_API_P256",
 *     signature: <hex-encoded ASN.1 DER ECDSA-SHA256 signature>,
 *   }) )
 *
 * The OUTER wrapping is base64URL. The INNER signature field is HEX-encoded
 * DER (LESSON 11). Mixing these encodings is the most common stamper bug —
 * Turnkey returns 401 with `encoding/hex: invalid byte: U+004D 'M'` when the
 * signature is base64URL'd instead of hex'd.
 *
 * The compressed-pubkey invariant (LESSON 1) is asserted defensively: if the
 * publicKeyHexCompressed is anything other than 66 hex chars, stamp() throws
 * before any HTTP call. Turnkey accepts a 130-char (uncompressed, 04-prefix)
 * string at createSubOrganization time but later rejects every stamp from
 * that key with HTTP 401 — burning a sub-org and a re-bootstrap.
 */

import { p256 } from '@noble/curves/p256';

const SCHEME = 'SIGNATURE_SCHEME_TK_API_P256';
const COMPRESSED_PUBKEY_HEX_LEN = 66;
const PRIVATE_KEY_HEX_LEN = 64;

export interface ApiKeypair {
  publicKeyHexCompressed: string;
  privateKeyHex: string;
}

export interface StampHeader {
  name: 'X-Stamp';
  value: string;
}

const subtle = globalThis.crypto.subtle;

export async function generateApiKeypair(): Promise<ApiKeypair> {
  const keypair = await subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const jwk = await subtle.exportKey('jwk', keypair.privateKey);
  if (!jwk.d || !jwk.x || !jwk.y) {
    throw new Error('exported JWK missing d/x/y components');
  }
  const d = base64UrlDecode(jwk.d);
  const x = base64UrlDecode(jwk.x);
  const y = base64UrlDecode(jwk.y);
  if (d.length !== 32 || x.length !== 32 || y.length !== 32) {
    throw new Error('unexpected JWK component length (expected 32 bytes each)');
  }
  return {
    publicKeyHexCompressed: bytesToHex(compressPoint(x, y)),
    privateKeyHex: bytesToHex(d),
  };
}

export async function stamp(body: string, keypair: ApiKeypair): Promise<StampHeader> {
  if (keypair.publicKeyHexCompressed.length !== COMPRESSED_PUBKEY_HEX_LEN) {
    throw new Error(
      `public key must be ${COMPRESSED_PUBKEY_HEX_LEN} hex chars (compressed), got ${keypair.publicKeyHexCompressed.length}`,
    );
  }
  const firstByte = keypair.publicKeyHexCompressed.slice(0, 2);
  if (firstByte !== '02' && firstByte !== '03') {
    throw new Error(
      `compressed public key must start with 02 or 03, got ${firstByte}`,
    );
  }
  if (keypair.privateKeyHex.length !== PRIVATE_KEY_HEX_LEN) {
    throw new Error(
      `private key must be ${PRIVATE_KEY_HEX_LEN} hex chars, got ${keypair.privateKeyHex.length}`,
    );
  }

  const signingKey = await importPrivateKey(keypair);
  const bodyBytes = new TextEncoder().encode(body);
  const rawSig = new Uint8Array(
    await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signingKey, bodyBytes),
  );
  if (rawSig.length !== 64) {
    throw new Error(`expected 64-byte raw signature, got ${rawSig.length}`);
  }

  const stampObj = {
    publicKey: keypair.publicKeyHexCompressed,
    scheme: SCHEME,
    signature: bytesToHex(rawToDer(rawSig)),
  };
  const stampJson = JSON.stringify(stampObj);
  return {
    name: 'X-Stamp',
    value: base64UrlEncode(new TextEncoder().encode(stampJson)),
  };
}

async function importPrivateKey(keypair: ApiKeypair): Promise<CryptoKey> {
  const compressed = hexToBytes(keypair.publicKeyHexCompressed);
  const point = p256.Point.fromBytes(compressed);
  const affine = point.toAffine();
  const x = bigIntToBytes32(affine.x);
  const y = bigIntToBytes32(affine.y);
  const d = hexToBytes(keypair.privateKeyHex);
  const jwk: JsonWebKey = {
    kty: 'EC',
    crv: 'P-256',
    d: base64UrlEncode(d),
    x: base64UrlEncode(x),
    y: base64UrlEncode(y),
    ext: false,
  };
  return await subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
}

function compressPoint(x: Uint8Array, y: Uint8Array): Uint8Array {
  const out = new Uint8Array(33);
  out[0] = (y[31]! & 1) === 0 ? 0x02 : 0x03;
  out.set(x, 1);
  return out;
}

function bigIntToBytes32(n: bigint): Uint8Array {
  const out = new Uint8Array(32);
  let v = n;
  for (let i = 31; i >= 0; i--) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  if (v !== 0n) throw new Error('coordinate exceeds 32 bytes');
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) throw new Error('odd-length hex string');
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    const byte = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    if (Number.isNaN(byte)) throw new Error('invalid hex string');
    out[i] = byte;
  }
  return out;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(b64u: string): Uint8Array {
  const pad = (4 - (b64u.length % 4)) % 4;
  const padded = b64u.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(pad);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Convert IEEE P1363 raw r||s (64 bytes) to ASN.1 DER ECDSA signature.
 * Each integer is encoded as 0x02 <len> [0x00 if high-bit set] <value>;
 * outer envelope is 0x30 <len> <r-int> <s-int>. For P-256 the SEQUENCE
 * length never exceeds 70 bytes, so single-byte length encoding suffices.
 */
function rawToDer(rs: Uint8Array): Uint8Array {
  if (rs.length !== 64) throw new Error('raw signature must be 64 bytes');
  const r = trimLeadingZeros(rs.slice(0, 32));
  const s = trimLeadingZeros(rs.slice(32, 64));
  const rEnc = encodeIntegerDer(r);
  const sEnc = encodeIntegerDer(s);
  const seqLen = rEnc.length + sEnc.length;
  if (seqLen > 127) throw new Error('SEQUENCE length exceeds single-byte form');
  const out = new Uint8Array(2 + seqLen);
  out[0] = 0x30;
  out[1] = seqLen;
  out.set(rEnc, 2);
  out.set(sEnc, 2 + rEnc.length);
  return out;
}

function trimLeadingZeros(bytes: Uint8Array): Uint8Array {
  let i = 0;
  while (i < bytes.length - 1 && bytes[i] === 0) i++;
  return bytes.slice(i);
}

function encodeIntegerDer(value: Uint8Array): Uint8Array {
  const needsPad = (value[0]! & 0x80) !== 0;
  const intBody = needsPad ? new Uint8Array([0, ...value]) : value;
  const out = new Uint8Array(2 + intBody.length);
  out[0] = 0x02;
  out[1] = intBody.length;
  out.set(intBody, 2);
  return out;
}
