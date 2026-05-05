// SPDX-License-Identifier: Apache-2.0

/**
 * Cosmos bech32 address helpers.
 *
 * Turnkey's ADDRESS_FORMAT_COSMOS produces cosmos1... addresses regardless
 * of the chain you intend to target. For chain-specific HRPs (cheqd1, juno1,
 * osmo1, ...) we re-encode client-side from the raw pubkey (LESSON 4).
 *
 * The 20-byte address bytes are identical across HRPs — only the bech32
 * prefix differs. So a cosmos1xyz... and a cheqd1xyz... derived from the
 * same compressed pubkey share the same underlying hash.
 */

import { rawSecp256k1PubkeyToRawAddress } from '@cosmjs/amino';
import { Secp256k1 } from '@cosmjs/crypto';
import { fromHex, toBech32, toHex } from '@cosmjs/encoding';

const UNCOMPRESSED_LEN_BYTES = 65;
const UNCOMPRESSED_PREFIX = 0x04;

function decodeUncompressed(uncompressedHex: string): Uint8Array {
  const bytes = fromHex(uncompressedHex);
  if (bytes.length !== UNCOMPRESSED_LEN_BYTES || bytes[0] !== UNCOMPRESSED_PREFIX) {
    throw new Error(
      `expected 65-byte uncompressed pubkey starting with 04, got ${bytes.length} bytes (first byte 0x${bytes[0]?.toString(16) ?? '??'})`,
    );
  }
  return bytes;
}

export function uncompressedToCompressedHex(uncompressedHex: string): string {
  const uncompressed = decodeUncompressed(uncompressedHex);
  return toHex(Secp256k1.compressPubkey(uncompressed));
}

export function uncompressedToBech32Address(
  uncompressedHex: string,
  hrp: string,
): string {
  const uncompressed = decodeUncompressed(uncompressedHex);
  const compressed = Secp256k1.compressPubkey(uncompressed);
  return toBech32(hrp, rawSecp256k1PubkeyToRawAddress(compressed));
}
