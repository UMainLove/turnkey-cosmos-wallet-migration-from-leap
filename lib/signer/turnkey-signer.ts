// SPDX-License-Identifier: Apache-2.0

/**
 * Browser-only Turnkey signer for ADR-036 (signArbitrary) challenges.
 *
 * Pairs WebauthnStamper (passkey-prompts the user once per stamp) with
 * TurnkeyDirectWallet.initWithPublicKey (LESSON 7 — local bech32 derive,
 * no Turnkey round-trip and no billed sig at connect time).
 *
 * For each challenge:
 *   1. Build the canonical ADR-036 sign-doc + SHA-256 digest
 *      (pure helpers in lib/signer/adr036.ts).
 *   2. Submit signRawPayloadV2 with HASH_FUNCTION_NO_OP (LESSON 9).
 *   3. Concatenate r||s and base64-encode (LESSON 10 — raw, NOT DER).
 *
 * This module imports browser-only deps (WebauthnStamper). Do NOT import
 * it from API route handlers or server-side code; use lib/turnkey/client.ts
 * + activities.ts for the backend HTTP layer.
 */

import { TurnkeyClient } from '@turnkey/http';
import { WebauthnStamper } from '@turnkey/webauthn-stamper';
import { TurnkeyDirectWallet } from '@turnkey/cosmjs';
import { fromHex, toBase64, toHex } from '@cosmjs/encoding';
import { buildAdr036Digest } from './adr036';
import { signRawPayloadV2 } from '../turnkey/activities';

export interface SignerConfig {
  organizationId: string;
  signWith: string;
  apiBaseUrl: string;
  rpId: string;
  prefix: string;
}

export interface SignerContext {
  client: TurnkeyClient;
  organizationId: string;
  signWith: string;
  address: string;
  pubkey: Uint8Array;
}

export interface SignedChallenge {
  challenge: string;
  digestHex: string;
  signatureBase64: string;
  pubkeyHexCompressed: string;
  address: string;
}

export async function buildSignerContext(config: SignerConfig): Promise<SignerContext> {
  const stamper = new WebauthnStamper({ rpId: config.rpId });
  const client = new TurnkeyClient({ baseUrl: config.apiBaseUrl }, stamper);

  const wallet = TurnkeyDirectWallet.initWithPublicKey({
    config: {
      client,
      organizationId: config.organizationId,
      signWith: config.signWith,
    },
    prefix: config.prefix,
  });

  const [account] = await wallet.getAccounts();
  if (!account) throw new Error('TurnkeyDirectWallet returned no accounts');

  return {
    client,
    organizationId: config.organizationId,
    signWith: config.signWith,
    address: account.address,
    pubkey: account.pubkey,
  };
}

export async function signAdr036(
  ctx: SignerContext,
  challenge: string,
): Promise<SignedChallenge> {
  const { digest } = buildAdr036Digest(challenge, ctx.address);

  const sig = await signRawPayloadV2(ctx.client, {
    organizationId: ctx.organizationId,
    signWith: ctx.signWith,
    payload: toHex(digest),
    encoding: 'PAYLOAD_ENCODING_HEXADECIMAL',
    hashFunction: 'HASH_FUNCTION_NO_OP',
  });

  // LESSON 10: raw r||s (IEEE 1363, 64 bytes), base64-encoded — NOT DER.
  const rs = new Uint8Array([...fromHex(sig.r), ...fromHex(sig.s)]);

  return {
    challenge,
    digestHex: toHex(digest),
    signatureBase64: toBase64(rs),
    pubkeyHexCompressed: toHex(ctx.pubkey),
    address: ctx.address,
  };
}
