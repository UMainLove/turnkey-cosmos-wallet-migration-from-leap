// SPDX-License-Identifier: Apache-2.0

/**
 * GET /api/turnkey/sign-config
 *
 * Returns the non-secret signer config the frontend needs to construct
 * a WebauthnStamper-stamped TurnkeyClient (organizationId, signWith,
 * apiBaseUrl).
 *
 * NOT auth-protected (LESSON 6): this endpoint is the FIRST call in a
 * re-auth flow on a logged-out session — auth requires a signature,
 * signature requires the signer context, signer context requires
 * sign-config. Chicken-and-egg. The values it returns are non-secret
 * (a sub-org UUID and a public key); same-origin enforcement via the
 * Origin header is sufficient CSRF protection.
 */

import type { NextApiRequest, NextApiResponse } from 'next';
import { checkOrigin, handleApiError, requireEnv, requireMethod } from '@/lib/api-helpers';

interface SignConfigResponseBody {
  organizationId: string;
  signWith: string;
  apiBaseUrl: string;
}

const DEFAULT_API_BASE_URL = 'https://api.turnkey.com';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<SignConfigResponseBody | { error: string }>,
) {
  if (!requireMethod(req, res, 'GET')) return;
  if (!checkOrigin(req, res)) return;

  try {
    res.status(200).json({
      organizationId: requireEnv('TURNKEY_SUBORG_ID'),
      signWith: requireEnv('TURNKEY_DEMO_SIGN_WITH_PUBKEY'),
      apiBaseUrl: process.env.TURNKEY_API_BASE_URL ?? DEFAULT_API_BASE_URL,
    });
  } catch (err) {
    handleApiError(res, err);
  }
}
