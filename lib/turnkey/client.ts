// SPDX-License-Identifier: Apache-2.0

/**
 * Turnkey TurnkeyClient builders for backend (API-key-stamped) flows.
 *
 * Two builders, named explicitly per LESSON 3:
 *
 *   parentOrgClient — parent-org credentials. The parent's only writable
 *     activity against any sub-org is ACTIVITY_TYPE_CREATE_SUB_ORGANIZATION.
 *     Per Turnkey ADR §3.4, the parent is read-only against sub-orgs;
 *     attempting any other activity (initImportWallet, importWallet,
 *     signRawPayload) returns a permission error.
 *
 *   subOrgClient — sub-org-resident API key credentials. Runs every
 *     wallet activity (initImportWallet, importWallet, signRawPayload).
 *
 * The two functions are intentionally distinct (rather than a single
 * factory with a flag) so call-sites self-document which scope they're
 * targeting. Mixing scopes is the most common Phase B/C bug — it's worth
 * the extra symbol.
 *
 * The browser-side WebAuthn-stamped client lives in
 * lib/signer/turnkey-signer.ts. That's the one the user touches with a
 * passkey; this file is backend-only.
 */

import { TurnkeyClient } from '@turnkey/http';
import { stamp, type ApiKeypair } from './stamper';
import type { TurnkeyClientConfig } from './types';

/**
 * Implements @turnkey/http's TStamper interface structurally:
 *   { stamp: (input: string) => Promise<{ stampHeaderName, stampHeaderValue }> }
 *
 * TStamper is not re-exported from @turnkey/http's top-level index (lives
 * in dist/base.d.ts), so we conform via structural typing — TurnkeyClient's
 * constructor accepts any object with this shape.
 */
export class ApiKeyStamper {
  private readonly keypair: ApiKeypair;

  constructor(keypair: ApiKeypair) {
    this.keypair = keypair;
  }

  async stamp(input: string): Promise<{ stampHeaderName: string; stampHeaderValue: string }> {
    const header = await stamp(input, this.keypair);
    return {
      stampHeaderName: header.name,
      stampHeaderValue: header.value,
    };
  }
}

export function parentOrgClient(config: TurnkeyClientConfig): TurnkeyClient {
  return buildClient(config);
}

export function subOrgClient(config: TurnkeyClientConfig): TurnkeyClient {
  return buildClient(config);
}

function buildClient(config: TurnkeyClientConfig): TurnkeyClient {
  const stamper = new ApiKeyStamper({
    publicKeyHexCompressed: config.publicKeyHexCompressed,
    privateKeyHex: config.privateKeyHex,
  });
  return new TurnkeyClient({ baseUrl: config.baseUrl }, stamper);
}
