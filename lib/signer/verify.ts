// SPDX-License-Identifier: Apache-2.0

/**
 * ADR-036 signature verification.
 *
 * Reconstructs the canonical envelope from {challenge, signerAddress},
 * SHA-256 hashes it, and verifies the secp256k1 signature against the
 * compressed public key. Secp256k1Signatures are expected in the on-the-wire
 * Cosmos format: raw r||s (64 bytes), base64-encoded — NOT DER.
 */

import { Secp256k1, Secp256k1Signature } from '@cosmjs/crypto';
import { fromBase64, fromHex } from '@cosmjs/encoding';
import { buildAdr036Digest } from './adr036';

export interface VerifyAdr036Input {
  challenge: string;
  signerAddress: string;
  signatureBase64: string;
  pubkeyHexCompressed: string;
}

export async function verifyAdr036(input: VerifyAdr036Input): Promise<boolean> {
  const { digest } = buildAdr036Digest(input.challenge, input.signerAddress);

  const rsBytes = fromBase64(input.signatureBase64);
  if (rsBytes.length !== 64) {
    throw new Error(
      `expected 64-byte raw r||s signature, got ${rsBytes.length} bytes`,
    );
  }
  const signature = Secp256k1Signature.fromFixedLength(rsBytes);

  const pubkeyBytes = fromHex(input.pubkeyHexCompressed);
  if (pubkeyBytes.length !== 33) {
    throw new Error(
      `expected 33-byte compressed pubkey, got ${pubkeyBytes.length} bytes`,
    );
  }

  return await Secp256k1.verifySignature(signature, digest, pubkeyBytes);
}
