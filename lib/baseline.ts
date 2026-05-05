// SPDX-License-Identifier: Apache-2.0

/**
 * Browser-side helpers to generate (or re-derive from a paste) the
 * "pre-migration" baseline values for a Cosmos wallet:
 *
 *   - 12-word BIP39 mnemonic
 *   - secp256k1 keypair on m/44'/118'/0'/0/0 (the canonical Cosmos path
 *     used by Leap, Keplr, Cosmostation, etc.)
 *   - compressed + uncompressed pubkey hex
 *   - bech32 address with the configured chain HRP (e.g. cheqd1...)
 *
 * These are the "what Leap *would* show you" values. After a successful
 * Phase B import, we compress Turnkey's returned uncompressed pubkey and
 * re-encode it with the chain HRP, then assert byte-equality against this
 * baseline. Identity preservation is the demo's core contract.
 *
 * LESSON 5 in plan: for the demo, the user's "pre-existing pubkey/address"
 * comes from the freshly-generated demo mnemonic itself — there is no
 * external Leap install required.
 */

import { rawSecp256k1PubkeyToRawAddress } from '@cosmjs/amino';
import {
  Bip39,
  EnglishMnemonic,
  Random,
  Secp256k1,
  Slip10,
  Slip10Curve,
  stringToPath,
} from '@cosmjs/crypto';
import { toBech32, toHex } from '@cosmjs/encoding';

export const COSMOS_HD_PATH = "m/44'/118'/0'/0/0";

export interface Baseline {
  mnemonic: string;
  compressedPubkeyHex: string;
  uncompressedPubkeyHex: string;
  address: string;
  hrp: string;
}

/**
 * Generate a fresh 12-word BIP39 mnemonic (128 bits of entropy) and
 * derive the baseline values for the given chain HRP.
 */
export async function generateBaseline(hrp: string): Promise<Baseline> {
  const entropy = Random.getBytes(16);
  const mnemonic = Bip39.encode(entropy);
  return await deriveBaseline(mnemonic.toString(), hrp);
}

/**
 * Re-derive baseline values from an existing mnemonic. Used when a user
 * pastes their mnemonic instead of generating a fresh one (e.g. to verify
 * migration of an already-funded testnet wallet).
 */
export async function deriveBaseline(
  mnemonicString: string,
  hrp: string,
): Promise<Baseline> {
  const trimmed = mnemonicString.trim();
  const mnemonic = new EnglishMnemonic(trimmed);
  const seed = await Bip39.mnemonicToSeed(mnemonic);
  const path = stringToPath(COSMOS_HD_PATH);
  const { privkey } = Slip10.derivePath(Slip10Curve.Secp256k1, seed, path);
  const keypair = await Secp256k1.makeKeypair(privkey);
  const compressed = Secp256k1.compressPubkey(keypair.pubkey);
  const address = toBech32(hrp, rawSecp256k1PubkeyToRawAddress(compressed));

  return {
    mnemonic: trimmed,
    compressedPubkeyHex: toHex(compressed),
    uncompressedPubkeyHex: toHex(keypair.pubkey),
    address,
    hrp,
  };
}
