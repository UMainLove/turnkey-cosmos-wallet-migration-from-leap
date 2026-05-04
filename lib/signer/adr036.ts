// SPDX-License-Identifier: Apache-2.0

/**
 * Pure ADR-036 (signArbitrary) envelope and digest helpers.
 *
 * Builds the canonical StdSignDoc envelope used by Cosmos wallets for
 * arbitrary message signing: chain_id="", memo="", account_number="0",
 * sequence="0", fee={amount:[], gas:"0"}, single sign/MsgSignData message.
 *
 * No Turnkey or WebAuthn dependency — runs in Node and the browser unchanged.
 */

import { makeSignDoc, serializeSignDoc, type StdFee } from '@cosmjs/amino';
import { Sha256 } from '@cosmjs/crypto';
import { toBase64 } from '@cosmjs/encoding';

export const ADR036_CHAIN_ID = '';
export const ADR036_MEMO = '';
export const ADR036_ACCOUNT_NUMBER = '0';
export const ADR036_SEQUENCE = '0';
export const ADR036_MSG_TYPE = 'sign/MsgSignData';
export const ADR036_FEE: StdFee = { amount: [], gas: '0' };

export interface Adr036DigestResult {
  signDocBytes: Uint8Array;
  digest: Uint8Array;
}

export function buildAdr036Digest(
  challenge: string,
  signerAddress: string,
): Adr036DigestResult {
  const messageBase64 = toBase64(new TextEncoder().encode(challenge));
  const msgs = [
    {
      type: ADR036_MSG_TYPE,
      value: { signer: signerAddress, data: messageBase64 },
    },
  ];

  const signDoc = makeSignDoc(
    msgs,
    ADR036_FEE,
    ADR036_CHAIN_ID,
    ADR036_MEMO,
    ADR036_ACCOUNT_NUMBER,
    ADR036_SEQUENCE,
  );
  const signDocBytes = serializeSignDoc(signDoc);
  const digest = new Sha256(signDocBytes).digest();

  return { signDocBytes, digest };
}
