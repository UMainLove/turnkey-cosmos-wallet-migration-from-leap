// SPDX-License-Identifier: Apache-2.0

/**
 * POST /api/turnkey/import-wallet
 *
 * Phase B step 2: sub-org-stamped importWallet (LESSON 3) with the
 * two-format accounts[] pattern (LESSON 4). Returns the new wallet ID,
 * the uncompressed pubkey hex, and the cosmos1... address.
 *
 * The caller compresses the pubkey and re-encodes the address with the
 * chain's HRP (e.g. cheqd1...) on the client side.
 *
 * Body:
 *   - encryptedBundle: string (from the Turnkey iframe-stamper)
 *   - walletName?: string (default "demo-imported")
 *
 * Persist the response to .env as:
 *   TURNKEY_WALLET_ID                 = walletId
 *   TURNKEY_DEMO_SIGN_WITH_PUBKEY     = uncompressedPubkeyHex
 *   TURNKEY_DEMO_COSMOS_ADDRESS       = cosmosAddress (informational)
 */

import type { NextApiRequest, NextApiResponse } from 'next';
import {
  checkOrigin,
  handleApiError,
  loadSubOrgConfig,
  requireMethod,
} from '@/lib/api-helpers';
import { subOrgClient } from '@/lib/turnkey/client';
import { importWalletCosmos } from '@/lib/turnkey/activities';

interface ImportWalletRequestBody {
  encryptedBundle: string;
  walletName?: string;
}

interface ImportWalletResponseBody {
  walletId: string;
  uncompressedPubkeyHex: string;
  cosmosAddress: string;
}

const DEFAULT_WALLET_NAME = 'demo-imported';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ImportWalletResponseBody | { error: string }>,
) {
  if (!requireMethod(req, res, 'POST')) return;
  if (!checkOrigin(req, res)) return;

  try {
    const body = req.body as ImportWalletRequestBody | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'request body is required' });
      return;
    }
    if (!body.encryptedBundle || typeof body.encryptedBundle !== 'string') {
      res.status(400).json({ error: 'encryptedBundle is required' });
      return;
    }

    const config = loadSubOrgConfig();
    const client = subOrgClient(config);
    const result = await importWalletCosmos(client, {
      organizationId: config.organizationId,
      userId: config.userId,
      walletName: body.walletName ?? DEFAULT_WALLET_NAME,
      encryptedBundle: body.encryptedBundle,
    });

    res.status(200).json({
      walletId: result.walletId,
      uncompressedPubkeyHex: result.uncompressedPubkeyHex,
      cosmosAddress: result.cosmosAddress,
    });
  } catch (err) {
    handleApiError(res, err);
  }
}
