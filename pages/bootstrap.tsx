// SPDX-License-Identifier: Apache-2.0

import Head from 'next/head';
import Link from 'next/link';
import { useState } from 'react';
import { enrollPasskey } from '@/lib/webauthn/enroll';

interface BootstrapResult {
  subOrganizationId: string;
  userId: string;
  apiKey: {
    publicKeyHexCompressed: string;
    privateKeyHex: string;
  };
}

type State = 'idle' | 'enrolling' | 'submitting' | 'done' | 'error';

const RP_ID = process.env.NEXT_PUBLIC_TURNKEY_RP_ID ?? 'localhost';

export default function BootstrapPage() {
  const [state, setState] = useState<State>('idle');
  const [result, setResult] = useState<BootstrapResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleStart() {
    setError(null);
    setResult(null);
    try {
      setState('enrolling');
      const enrolled = await enrollPasskey({
        rpId: RP_ID,
        rpName: 'Wallet Migration Demo',
        userName: 'demo-user',
        userDisplayName: 'Demo User',
      });

      setState('submitting');
      const response = await fetch('/api/turnkey/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          webauthnChallenge: enrolled.challenge,
          webauthnAttestation: enrolled.attestation,
        }),
      });

      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error ?? `HTTP ${response.status}`);
      }

      const data = (await response.json()) as BootstrapResult;
      setResult(data);
      setState('done');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'unknown error';
      setError(message);
      setState('error');
    }
  }

  async function copyEnvBlock() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(envBlock(result));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('clipboard write failed; copy manually from the block below');
    }
  }

  const busy = state === 'enrolling' || state === 'submitting';

  return (
    <>
      <Head>
        <title>Phase A: Bootstrap — Wallet Migration</title>
      </Head>
      <main className="min-h-screen p-8 bg-gray-50">
        <div className="max-w-3xl mx-auto space-y-6">
          <header>
            <p className="text-sm text-gray-500 mb-1">Phase A</p>
            <h1 className="text-3xl font-bold text-gray-900">
              Bootstrap a Turnkey sub-organization
            </h1>
            <p className="text-gray-600 mt-2">
              Enrolls a WebAuthn passkey on this device, then creates a Turnkey sub-organization
              with two layered authenticators: the passkey (frontend-stamped) and a freshly-generated
              P-256 API key (backend-stamped, used in Phase B&apos;s headless import flow).
            </p>
          </header>

          <section className="bg-white border border-gray-200 rounded p-4 space-y-2">
            <h2 className="font-semibold text-gray-900">Pre-flight</h2>
            <dl className="text-sm grid grid-cols-[10rem_1fr] gap-y-1">
              <dt className="text-gray-500">rp.id</dt>
              <dd className="font-mono">{RP_ID}</dd>
              <dt className="text-gray-500">Endpoint</dt>
              <dd className="font-mono">POST /api/turnkey/bootstrap</dd>
            </dl>
            <p className="text-xs text-gray-500 pt-1">
              The passkey is bound to <code className="font-mono">{RP_ID}</code> — using the same
              passkey from a different origin will fail.
            </p>
          </section>

          <section className="space-y-3">
            <button
              onClick={handleStart}
              disabled={busy || state === 'done'}
              className="px-4 py-2 bg-blue-600 text-white rounded font-medium hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
            >
              {state === 'idle' && 'Enroll passkey & create sub-organization'}
              {state === 'enrolling' && 'Touch your passkey…'}
              {state === 'submitting' && 'Creating sub-organization…'}
              {state === 'done' && '✓ Done'}
              {state === 'error' && 'Retry'}
            </button>
            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">
                <strong>Error:</strong> {error}
              </div>
            )}
          </section>

          {result && (
            <section className="bg-white border border-gray-200 rounded p-4 space-y-3">
              <div className="flex items-baseline justify-between">
                <h2 className="font-semibold text-gray-900">Sub-organization created</h2>
                <button
                  onClick={copyEnvBlock}
                  className="text-sm px-3 py-1 border border-gray-300 rounded hover:bg-gray-50"
                >
                  {copied ? '✓ Copied' : 'Copy .env block'}
                </button>
              </div>
              <p className="text-sm text-gray-600">
                Append these values to your <code className="font-mono bg-gray-100 px-1">.env</code>{' '}
                file, then restart{' '}
                <code className="font-mono bg-gray-100 px-1">pnpm dev</code> so the new vars are
                picked up. The private key is shown <strong>only once</strong> — back it up now if
                you plan to re-use this sub-org across sessions.
              </p>
              <pre className="bg-gray-900 text-gray-100 text-xs font-mono rounded p-3 overflow-x-auto whitespace-pre">
{envBlock(result)}
              </pre>
              <p className="text-sm text-gray-600">
                Next:{' '}
                <Link href="/import" className="text-blue-600 underline">
                  Phase B — import a wallet →
                </Link>
              </p>
            </section>
          )}
        </div>
      </main>
    </>
  );
}

function envBlock(result: BootstrapResult): string {
  return `TURNKEY_SUBORG_ID=${result.subOrganizationId}
TURNKEY_SUBORG_USER_ID=${result.userId}
TURNKEY_SUBORG_API_PUBLIC_KEY=${result.apiKey.publicKeyHexCompressed}
TURNKEY_SUBORG_API_PRIVATE_KEY=${result.apiKey.privateKeyHex}`;
}
