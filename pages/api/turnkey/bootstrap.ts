// SPDX-License-Identifier: Apache-2.0

/**
 * POST /api/turnkey/bootstrap
 *
 * Phase A: parent-stamped createSubOrganization with layered authenticators.
 *
 * Generates a fresh P-256 keypair (the sub-org API key — backend-stamped,
 * for headless import flow) and registers it alongside the user's WebAuthn
 * passkey (frontend-stamped, for production sign flow). Returns the
 * sub-organization ID, root user ID, and the freshly-generated keypair.
 *
 * The caller is expected to persist the returned keypair to .env as:
 *   TURNKEY_SUBORG_API_PUBLIC_KEY  (publicKeyHexCompressed)
 *   TURNKEY_SUBORG_API_PRIVATE_KEY (privateKeyHex)
 *
 * Subsequent sub-org-stamped activities (initImportWallet, importWallet,
 * signRawPayload via backend) consume those env vars.
 */

import type { NextApiRequest, NextApiResponse } from 'next';
import {
  checkOrigin,
  handleApiError,
  loadParentOrgConfig,
  requireMethod,
} from '@/lib/api-helpers';
import { parentOrgClient } from '@/lib/turnkey/client';
import { generateApiKeypair } from '@/lib/turnkey/stamper';
import { createSubOrganizationV8 } from '@/lib/turnkey/activities';
import type { TurnkeyApiTypes } from '@/lib/turnkey/types';

interface BootstrapRequestBody {
  subOrganizationName?: string;
  rootUserName?: string;
  apiKeyName?: string;
  authenticatorName?: string;
  webauthnChallenge: string;
  webauthnAttestation: TurnkeyApiTypes['v1Attestation'];
}

interface BootstrapResponseBody {
  subOrganizationId: string;
  userId: string;
  apiKey: {
    publicKeyHexCompressed: string;
    privateKeyHex: string;
  };
}

const DEFAULTS = {
  subOrganizationName: 'demo-wallet-suborg',
  rootUserName: 'demo-user',
  apiKeyName: 'demo-server-stamp',
  authenticatorName: 'demo-passkey',
} as const;

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<BootstrapResponseBody | { error: string }>,
) {
  if (!requireMethod(req, res, 'POST')) return;
  if (!checkOrigin(req, res)) return;

  try {
    const body = req.body as BootstrapRequestBody | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'request body is required' });
      return;
    }
    if (!body.webauthnChallenge || typeof body.webauthnChallenge !== 'string') {
      res.status(400).json({ error: 'webauthnChallenge is required' });
      return;
    }
    if (!body.webauthnAttestation || typeof body.webauthnAttestation !== 'object') {
      res.status(400).json({ error: 'webauthnAttestation is required' });
      return;
    }

    const parentConfig = loadParentOrgConfig();
    const apiKey = await generateApiKeypair();
    const client = parentOrgClient(parentConfig);

    const { subOrganizationId, rootUserId } = await createSubOrganizationV8(client, {
      organizationId: parentConfig.organizationId,
      subOrganizationName: body.subOrganizationName ?? DEFAULTS.subOrganizationName,
      rootUserName: body.rootUserName ?? DEFAULTS.rootUserName,
      apiKeyName: body.apiKeyName ?? DEFAULTS.apiKeyName,
      apiKeyPublicKeyHexCompressed: apiKey.publicKeyHexCompressed,
      authenticatorName: body.authenticatorName ?? DEFAULTS.authenticatorName,
      webauthnChallenge: body.webauthnChallenge,
      webauthnAttestation: body.webauthnAttestation,
    });

    res.status(200).json({
      subOrganizationId,
      userId: rootUserId,
      apiKey,
    });
  } catch (err) {
    handleApiError(res, err);
  }
}
