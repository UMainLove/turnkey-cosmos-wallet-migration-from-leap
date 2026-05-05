// SPDX-License-Identifier: Apache-2.0

/**
 * Shared helpers for the Turnkey-backed Next.js API route handlers:
 *   - Method enforcement
 *   - Same-origin CSRF gate (LESSON 6 — sign-config in particular)
 *   - Env-var loading for parent-org and sub-org Turnkey credentials
 *   - Uniform error responses
 */

import type { NextApiRequest, NextApiResponse } from 'next';
import type { TurnkeyClientConfig } from './turnkey/types';

const DEFAULT_API_BASE_URL = 'https://api.turnkey.com';

export type AllowedMethod = 'GET' | 'POST';

export function requireMethod(
  req: NextApiRequest,
  res: NextApiResponse,
  method: AllowedMethod,
): boolean {
  if (req.method !== method) {
    res.setHeader('Allow', method);
    res.status(405).json({ error: `method ${req.method ?? 'unknown'} not allowed` });
    return false;
  }
  return true;
}

/**
 * Same-origin CSRF gate. Browser-initiated requests carry an Origin header;
 * if present, it must match `http(s)://<host>` for this app. Server-to-
 * server callers (curl, fetch from another backend) typically send no
 * Origin header — those are allowed.
 */
export function checkOrigin(req: NextApiRequest, res: NextApiResponse): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  const host = req.headers.host;
  if (!host) {
    res.status(400).json({ error: 'host header missing' });
    return false;
  }
  if (origin === `http://${host}` || origin === `https://${host}`) return true;
  res.status(403).json({ error: 'origin not allowed' });
  return false;
}

export class EnvMissingError extends Error {
  readonly envName: string;
  constructor(envName: string) {
    super(`required env var missing: ${envName}`);
    this.envName = envName;
  }
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || value.length === 0) throw new EnvMissingError(name);
  return value;
}

export interface ParentOrgConfig extends TurnkeyClientConfig {
  organizationId: string;
}

export function loadParentOrgConfig(): ParentOrgConfig {
  return {
    baseUrl: process.env.TURNKEY_API_BASE_URL ?? DEFAULT_API_BASE_URL,
    organizationId: requireEnv('TURNKEY_PARENT_ORG_ID'),
    publicKeyHexCompressed: requireEnv('TURNKEY_PARENT_API_PUBLIC_KEY'),
    privateKeyHex: requireEnv('TURNKEY_PARENT_API_PRIVATE_KEY'),
  };
}

export interface SubOrgConfig extends TurnkeyClientConfig {
  organizationId: string;
  userId: string;
}

export function loadSubOrgConfig(): SubOrgConfig {
  return {
    baseUrl: process.env.TURNKEY_API_BASE_URL ?? DEFAULT_API_BASE_URL,
    organizationId: requireEnv('TURNKEY_SUBORG_ID'),
    userId: requireEnv('TURNKEY_SUBORG_USER_ID'),
    publicKeyHexCompressed: requireEnv('TURNKEY_SUBORG_API_PUBLIC_KEY'),
    privateKeyHex: requireEnv('TURNKEY_SUBORG_API_PRIVATE_KEY'),
  };
}

export function handleApiError(res: NextApiResponse, err: unknown): void {
  if (err instanceof EnvMissingError) {
    res.status(500).json({ error: `server not configured: ${err.envName} not set` });
    return;
  }
  const message = err instanceof Error ? err.message : 'unknown error';
  console.error('[api] error:', err);
  res.status(500).json({ error: message });
}
