// SPDX-License-Identifier: Apache-2.0

/**
 * Local convenience types layered over @turnkey/http's generated definitions.
 *
 * The Turnkey API surface is fully typed via `TurnkeyApiTypes` (the OpenAPI-
 * derived definitions). Re-exporting that namespace here gives the rest of
 * the codebase a single import target without each file pulling in
 * @turnkey/http directly.
 */

export type { TurnkeyApiTypes, TActivityResponse, TSignature } from '@turnkey/http';

export interface TurnkeyApiCredentials {
  publicKeyHexCompressed: string;
  privateKeyHex: string;
}

export interface TurnkeyClientConfig {
  baseUrl: string;
  publicKeyHexCompressed: string;
  privateKeyHex: string;
}

export interface CreatedSubOrganization {
  subOrganizationId: string;
  rootUserId: string;
}

export interface InitImportResult {
  importBundle: string;
}

export interface ImportedWallet {
  walletId: string;
  uncompressedPubkeyHex: string;
  cosmosAddress: string;
}

export interface RawPayloadSignature {
  r: string;
  s: string;
  v: string;
}
