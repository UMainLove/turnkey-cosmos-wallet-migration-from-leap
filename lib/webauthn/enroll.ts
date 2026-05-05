// SPDX-License-Identifier: Apache-2.0

/**
 * Browser-only WebAuthn enrollment helper for Turnkey sub-organization bootstrap.
 *
 * Calls navigator.credentials.create(), then converts the browser's
 * AuthenticatorAttestationResponse into the field shape Turnkey's
 * v1Attestation expects (base64URL-encoded credentialId / clientDataJson /
 * attestationObject + AUTHENTICATOR_TRANSPORT_* enum values).
 *
 * LESSON 2: rp.id MUST match the WebAuthn origin. For localhost dev, the
 * browser exempts WebAuthn from HTTPS — set rpId="localhost" and serve
 * over plain http. For production, rpId must be the apex domain and the
 * page must be served over HTTPS.
 */

const TURNKEY_TRANSPORT_PREFIX = 'AUTHENTICATOR_TRANSPORT_';

const VALID_BROWSER_TRANSPORTS: ReadonlySet<string> = new Set([
  'ble',
  'internal',
  'nfc',
  'usb',
  'hybrid',
]);

export interface EnrollPasskeyParams {
  rpId: string;
  rpName: string;
  userName: string;
  userDisplayName: string;
}

export interface EnrolledPasskey {
  challenge: string;
  attestation: {
    credentialId: string;
    clientDataJson: string;
    attestationObject: string;
    transports: string[];
  };
}

export async function enrollPasskey(
  params: EnrollPasskeyParams,
): Promise<EnrolledPasskey> {
  if (typeof navigator === 'undefined' || !navigator.credentials?.create) {
    throw new Error('WebAuthn is not available in this browser');
  }

  const challengeBytes = crypto.getRandomValues(new Uint8Array(32));
  const userIdBytes = crypto.getRandomValues(new Uint8Array(32));

  const credential = (await navigator.credentials.create({
    publicKey: {
      rp: { id: params.rpId, name: params.rpName },
      user: {
        id: userIdBytes,
        name: params.userName,
        displayName: params.userDisplayName,
      },
      challenge: challengeBytes,
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' },
        { alg: -257, type: 'public-key' },
      ],
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
      },
      attestation: 'none',
    },
  })) as PublicKeyCredential | null;

  if (!credential) throw new Error('navigator.credentials.create returned null');

  const response = credential.response as AuthenticatorAttestationResponse;
  const browserTransports =
    typeof response.getTransports === 'function' ? response.getTransports() : [];

  return {
    challenge: bytesToBase64Url(challengeBytes),
    attestation: {
      credentialId: bytesToBase64Url(new Uint8Array(credential.rawId)),
      clientDataJson: bytesToBase64Url(new Uint8Array(response.clientDataJSON)),
      attestationObject: bytesToBase64Url(new Uint8Array(response.attestationObject)),
      transports: mapTransports(browserTransports),
    },
  };
}

function mapTransports(browserTransports: readonly string[]): string[] {
  const mapped = browserTransports
    .filter((t) => VALID_BROWSER_TRANSPORTS.has(t))
    .map((t) => `${TURNKEY_TRANSPORT_PREFIX}${t.toUpperCase()}`);
  return mapped.length > 0 ? mapped : [`${TURNKEY_TRANSPORT_PREFIX}INTERNAL`];
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
