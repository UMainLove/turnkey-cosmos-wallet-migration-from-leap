// SPDX-License-Identifier: Apache-2.0

/**
 * POST /api/turnkey/init-import
 *
 * Phase B step 1: sub-org-stamped initImportWallet. Returns the import
 * bundle (a JSON string containing the enclave's target public key + a
 * proof-of-custody signature). The frontend feeds this to the Turnkey
 * iframe-stamper; the iframe encrypts the user's mnemonic to that target
 * key and emits an encryptedBundle that we submit to /import-wallet.
 *
 * LESSON 3: this activity is sub-org-stamped. Parent-stamped attempts
 * return permission errors per Turnkey ADR §3.4.
 */

import type { NextApiRequest, NextApiResponse } from 'next';
import {
  checkOrigin,
  handleApiError,
  loadSubOrgConfig,
  requireMethod,
} from '@/lib/api-helpers';
import { subOrgClient } from '@/lib/turnkey/client';
import { initImportWallet } from '@/lib/turnkey/activities';

interface InitImportResponseBody {
  importBundle: string;
  organizationId: string;
  userId: string;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<InitImportResponseBody | { error: string }>,
) {
  if (!requireMethod(req, res, 'POST')) return;
  if (!checkOrigin(req, res)) return;

  try {
    const config = loadSubOrgConfig();
    const client = subOrgClient(config);
    const { importBundle } = await initImportWallet(client, {
      organizationId: config.organizationId,
      userId: config.userId,
    });
    res.status(200).json({
      importBundle,
      organizationId: config.organizationId,
      userId: config.userId,
    });
  } catch (err) {
    handleApiError(res, err);
  }
}
