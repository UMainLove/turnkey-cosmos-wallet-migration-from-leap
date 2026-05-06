// SPDX-License-Identifier: Apache-2.0

/**
 * Typed wrappers around the four Turnkey activities used in this demo.
 *
 *   parent-stamped:
 *     - createSubOrganizationV8
 *
 *   sub-org-stamped:
 *     - initImportWallet
 *     - importWalletCosmos (two-format accounts[] — LESSON 4)
 *     - signRawPayloadV2 (default HASH_FUNCTION_NO_OP — LESSON 9)
 *
 * Each wrapper:
 *   1. Fills timestampMs at call time.
 *   2. Reads the typed result from `activity.result.<*Result>`.
 *   3. Throws if the expected result key is missing.
 *
 * V8 is the current generated SDK target (@turnkey/http@4.0.0). The intent
 * shape is v1CreateSubOrganizationIntentV8, which keeps the layered-auth
 * pattern this demo relies on (rootUsers[].apiKeys + rootUsers[].
 * authenticators) and adds two optional fields we don't use here
 * (verificationToken, clientSignature) for the email/SMS/passkey
 * onboarding flows. The result lives at
 * activity.result.createSubOrganizationResultV8.
 */

import type { TurnkeyClient } from '@turnkey/http';
import type { TurnkeyApiTypes } from './types';

const nowMs = (): string => Date.now().toString();

export const COSMOS_DERIVATION_PATH = "m/44'/118'/0'/0/0" as const;

// --- Phase A: createSubOrganization (parent-stamped) ---

export interface CreateSubOrganizationParams {
  organizationId: string;
  subOrganizationName: string;
  rootUserName: string;
  apiKeyName: string;
  apiKeyPublicKeyHexCompressed: string;
  authenticatorName: string;
  webauthnChallenge: string;
  webauthnAttestation: TurnkeyApiTypes['v1Attestation'];
}

export async function createSubOrganizationV8(
  client: TurnkeyClient,
  params: CreateSubOrganizationParams,
): Promise<{ subOrganizationId: string; rootUserId: string }> {
  if (params.apiKeyPublicKeyHexCompressed.length !== 66) {
    throw new Error(
      `apiKeyPublicKeyHexCompressed must be 66 hex chars (compressed), got ${params.apiKeyPublicKeyHexCompressed.length}`,
    );
  }

  const response = await client.createSubOrganization({
    type: 'ACTIVITY_TYPE_CREATE_SUB_ORGANIZATION_V8',
    timestampMs: nowMs(),
    organizationId: params.organizationId,
    parameters: {
      subOrganizationName: params.subOrganizationName,
      rootUsers: [
        {
          userName: params.rootUserName,
          apiKeys: [
            {
              apiKeyName: params.apiKeyName,
              publicKey: params.apiKeyPublicKeyHexCompressed,
              curveType: 'API_KEY_CURVE_P256',
            },
          ],
          authenticators: [
            {
              authenticatorName: params.authenticatorName,
              challenge: params.webauthnChallenge,
              attestation: params.webauthnAttestation,
            },
          ],
          oauthProviders: [],
        },
      ],
      rootQuorumThreshold: 1,
    },
  });

  const result = response.activity.result.createSubOrganizationResultV8;
  if (!result) throw new Error('createSubOrganization: missing createSubOrganizationResultV8');
  const rootUserIds = result.rootUserIds;
  if (!rootUserIds || rootUserIds.length === 0) {
    throw new Error('createSubOrganization: result has no rootUserIds');
  }
  return { subOrganizationId: result.subOrganizationId, rootUserId: rootUserIds[0]! };
}

// --- Phase B step 1: initImportWallet (sub-org-stamped) ---

export async function initImportWallet(
  client: TurnkeyClient,
  params: { organizationId: string; userId: string },
): Promise<{ importBundle: string }> {
  const response = await client.initImportWallet({
    type: 'ACTIVITY_TYPE_INIT_IMPORT_WALLET',
    timestampMs: nowMs(),
    organizationId: params.organizationId,
    parameters: { userId: params.userId },
  });

  const result = response.activity.result.initImportWalletResult;
  if (!result) throw new Error('initImportWallet: missing initImportWalletResult');
  return { importBundle: result.importBundle };
}

// --- Phase B step 2: importWallet for Cosmos (sub-org-stamped) ---

/**
 * Submit ACTIVITY_TYPE_IMPORT_WALLET with the two-format accounts[] pattern.
 *
 * LESSON 4: Turnkey's ADDRESS_FORMAT enum has ADDRESS_FORMAT_COSMOS
 * (cosmos1 prefix) but no chain-specific HRP (cheqd1, juno1, osmo1).
 * Workaround: request both UNCOMPRESSED (raw 65-byte pubkey hex; we
 * bech32-re-encode client-side with the chain HRP) AND COSMOS
 * (informational — confirms the underlying 20-byte hash matches).
 */
export async function importWalletCosmos(
  client: TurnkeyClient,
  params: {
    organizationId: string;
    userId: string;
    walletName: string;
    encryptedBundle: string;
  },
): Promise<{
  walletId: string;
  uncompressedPubkeyHex: string;
  cosmosAddress: string;
}> {
  const response = await client.importWallet({
    type: 'ACTIVITY_TYPE_IMPORT_WALLET',
    timestampMs: nowMs(),
    organizationId: params.organizationId,
    parameters: {
      userId: params.userId,
      walletName: params.walletName,
      encryptedBundle: params.encryptedBundle,
      accounts: [
        {
          curve: 'CURVE_SECP256K1',
          pathFormat: 'PATH_FORMAT_BIP32',
          path: COSMOS_DERIVATION_PATH,
          addressFormat: 'ADDRESS_FORMAT_UNCOMPRESSED',
        },
        {
          curve: 'CURVE_SECP256K1',
          pathFormat: 'PATH_FORMAT_BIP32',
          path: COSMOS_DERIVATION_PATH,
          addressFormat: 'ADDRESS_FORMAT_COSMOS',
        },
      ],
    },
  });

  const result = response.activity.result.importWalletResult;
  if (!result) throw new Error('importWallet: missing importWalletResult');
  if (!result.addresses || result.addresses.length < 2) {
    throw new Error(
      `importWallet: expected 2 addresses (UNCOMPRESSED + COSMOS), got ${result.addresses?.length ?? 0}`,
    );
  }
  return {
    walletId: result.walletId,
    uncompressedPubkeyHex: result.addresses[0]!,
    cosmosAddress: result.addresses[1]!,
  };
}

// --- Phase C: signRawPayloadV2 (sub-org-stamped) ---

export type PayloadEncoding = 'PAYLOAD_ENCODING_HEXADECIMAL' | 'PAYLOAD_ENCODING_TEXT_UTF8';
export type HashFunction =
  | 'HASH_FUNCTION_NO_OP'
  | 'HASH_FUNCTION_SHA256'
  | 'HASH_FUNCTION_KECCAK256'
  | 'HASH_FUNCTION_NOT_APPLICABLE';

export async function signRawPayloadV2(
  client: TurnkeyClient,
  params: {
    organizationId: string;
    signWith: string;
    payload: string;
    encoding?: PayloadEncoding;
    hashFunction?: HashFunction;
  },
): Promise<{ r: string; s: string; v: string }> {
  const response = await client.signRawPayload({
    type: 'ACTIVITY_TYPE_SIGN_RAW_PAYLOAD_V2',
    timestampMs: nowMs(),
    organizationId: params.organizationId,
    parameters: {
      signWith: params.signWith,
      payload: params.payload,
      encoding: params.encoding ?? 'PAYLOAD_ENCODING_HEXADECIMAL',
      // LESSON 9: NO_OP because the caller pre-hashed (e.g. SHA-256 of the
      // canonical ADR-036 envelope). Passing HASH_FUNCTION_SHA256 with raw
      // bytes also works, but NO_OP gives the caller deterministic control
      // and matches what most Cosmos verifiers do internally.
      hashFunction: params.hashFunction ?? 'HASH_FUNCTION_NO_OP',
    },
  });

  const result = response.activity.result.signRawPayloadResult;
  if (!result) throw new Error('signRawPayload: missing signRawPayloadResult');
  return result;
}
