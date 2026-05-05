// SPDX-License-Identifier: Apache-2.0

import Head from 'next/head';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type {
  SignedChallenge,
  SignerConfig,
  SignerContext,
} from '@/lib/signer/turnkey-signer';

type State =
  | 'preparing'
  | 'ready'
  | 'signing'
  | 'verifying'
  | 'done'
  | 'error';

interface SignConfigResponse {
  organizationId: string;
  signWith: string;
  apiBaseUrl: string;
}

interface VerificationResult {
  ok: boolean;
  error?: string;
}

const RP_ID = process.env.NEXT_PUBLIC_TURNKEY_RP_ID ?? 'localhost';
const HRP = process.env.NEXT_PUBLIC_DEMO_CHAIN_HRP ?? 'cheqd';
const TESTNET_EXPLORER = 'https://testnet-explorer.cheqd.io';

const DEFAULT_CHALLENGE = `wallet-migration-demo-login-${Date.now()}`;

export default function SignPage() {
  const [state, setState] = useState<State>('preparing');
  const [error, setError] = useState<string | null>(null);
  const [ctx, setCtx] = useState<SignerContext | null>(null);
  const [config, setConfig] = useState<SignerConfig | null>(null);
  const [challenge, setChallenge] = useState<string>(DEFAULT_CHALLENGE);
  const [signed, setSigned] = useState<SignedChallenge | null>(null);
  const [verification, setVerification] = useState<VerificationResult | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    void prepare();
  }, []);

  async function prepare() {
    setError(null);
    setState('preparing');
    try {
      const resp = await fetch('/api/turnkey/sign-config');
      if (!resp.ok) {
        const body = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `sign-config HTTP ${resp.status}`);
      }
      const cfg = (await resp.json()) as SignConfigResponse;
      const signerConfig: SignerConfig = {
        organizationId: cfg.organizationId,
        signWith: cfg.signWith,
        apiBaseUrl: cfg.apiBaseUrl,
        rpId: RP_ID,
        prefix: HRP,
      };
      setConfig(signerConfig);

      const { buildSignerContext } = await import('@/lib/signer/turnkey-signer');
      const builtCtx = await buildSignerContext(signerConfig);
      setCtx(builtCtx);
      setState('ready');
    } catch (err) {
      setError(messageOf(err));
      setState('error');
    }
  }

  async function handleSign() {
    if (!ctx) return;
    setError(null);
    setState('signing');
    try {
      const { signAdr036 } = await import('@/lib/signer/turnkey-signer');
      const result = await signAdr036(ctx, challenge);
      setSigned(result);

      setState('verifying');
      const { verifyAdr036 } = await import('@/lib/signer/verify');
      const ok = await verifyAdr036({
        challenge: result.challenge,
        signerAddress: result.address,
        signatureBase64: result.signatureBase64,
        pubkeyHexCompressed: result.pubkeyHexCompressed,
      });
      setVerification({ ok });
      setState('done');
    } catch (err) {
      setError(messageOf(err));
      setState('error');
    }
  }

  async function copy(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      setError('clipboard write failed; copy manually');
    }
  }

  return (
    <>
      <Head>
        <title>Phase C: Sign — Wallet Migration</title>
      </Head>
      <main className="min-h-screen p-8 bg-gray-50">
        <div className="max-w-3xl mx-auto space-y-6">
          <header>
            <p className="text-sm text-gray-500 mb-1">Phase C</p>
            <h1 className="text-3xl font-bold text-gray-900">
              Sign an ADR-036 challenge with your passkey
            </h1>
            <p className="text-gray-600 mt-2">
              Builds a Turnkey signer over the WebAuthn passkey enrolled in Phase A,
              points it at the wallet imported in Phase B, and signs an ADR-036
              (signArbitrary) challenge. The signature is verified locally against
              the canonical envelope so you can prove the round-trip end-to-end.
            </p>
            <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded p-2 mt-2">
              <strong>Sig budget:</strong> each signature here burns 1 of your
              free-tier 25 signatures. <code className="font-mono">init_*</code>,{' '}
              <code className="font-mono">create_*</code>, and{' '}
              <code className="font-mono">import_*</code> activities are not billed;
              only <code className="font-mono">sign_raw_payload</code> is.
            </p>
          </header>

          {ctx && config && (
            <section className="bg-white border border-gray-200 rounded p-4 space-y-2">
              <h2 className="font-semibold text-gray-900">Signer context</h2>
              <dl className="text-sm grid grid-cols-[10rem_1fr] gap-y-1">
                <dt className="text-gray-500">Sub-org ID</dt>
                <dd className="font-mono break-all">{config.organizationId}</dd>
                <dt className="text-gray-500">rp.id</dt>
                <dd className="font-mono">{config.rpId}</dd>
                <dt className="text-gray-500">Chain HRP</dt>
                <dd className="font-mono">{config.prefix}</dd>
                <dt className="text-gray-500">Address</dt>
                <dd className="font-mono break-all">
                  {ctx.address}{' '}
                  <a
                    href={`${TESTNET_EXPLORER}/accounts/${ctx.address}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-600 underline ml-1"
                  >
                    explorer ↗
                  </a>
                </dd>
              </dl>
            </section>
          )}

          <section className="bg-white border border-gray-200 rounded p-4 space-y-3">
            <h2 className="font-semibold text-gray-900">Challenge</h2>
            <textarea
              value={challenge}
              onChange={(e) => setChallenge(e.target.value)}
              rows={2}
              className="w-full font-mono text-sm border border-gray-300 rounded p-2"
              placeholder="The string the receiver will challenge you to sign…"
            />
            <button
              onClick={handleSign}
              disabled={state !== 'ready' || challenge.trim().length === 0}
              className="px-4 py-2 bg-blue-600 text-white rounded font-medium hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
            >
              {state === 'preparing' && 'Preparing signer…'}
              {state === 'ready' && 'Sign with passkey (burns 1 sig)'}
              {state === 'signing' && 'Touch your passkey…'}
              {state === 'verifying' && 'Verifying signature…'}
              {state === 'done' && '✓ Done — start over below'}
              {state === 'error' && 'Retry'}
            </button>
          </section>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">
              <strong>Error:</strong> {error}
            </div>
          )}

          {state === 'done' && signed && verification && (
            <ResultPanel
              signed={signed}
              verification={verification}
              hrp={HRP}
              copy={copy}
              copied={copied}
              onSignAgain={() => {
                setSigned(null);
                setVerification(null);
                setChallenge(`wallet-migration-demo-login-${Date.now()}`);
                setState('ready');
              }}
            />
          )}
        </div>
      </main>
    </>
  );
}

interface ResultPanelProps {
  signed: SignedChallenge;
  verification: VerificationResult;
  hrp: string;
  copy: (label: string, text: string) => Promise<void>;
  copied: string | null;
  onSignAgain: () => void;
}

function ResultPanel({ signed, verification, hrp, copy, copied, onSignAgain }: ResultPanelProps) {
  const fixture = {
    chainHrp: hrp,
    challenge: signed.challenge,
    address: signed.address,
    publicKeyHexCompressed: signed.pubkeyHexCompressed,
    signatureBase64: signed.signatureBase64,
    digestHex: signed.digestHex,
  };
  const fixtureJson = JSON.stringify(fixture, null, 2);

  return (
    <section
      className={`border rounded p-4 space-y-3 ${
        verification.ok
          ? 'bg-green-50 border-green-300'
          : 'bg-red-50 border-red-300'
      }`}
    >
      <div className="flex items-baseline justify-between">
        <h2 className={`font-semibold ${verification.ok ? 'text-green-900' : 'text-red-900'}`}>
          {verification.ok
            ? '✓ Signature verified locally'
            : '✗ Signature verification FAILED locally'}
        </h2>
        <button
          onClick={onSignAgain}
          className="text-sm px-3 py-1 border border-gray-300 rounded bg-white hover:bg-gray-50"
        >
          Sign another (1 sig)
        </button>
      </div>

      <div className="space-y-2 text-sm">
        <Field label="Challenge" value={signed.challenge} />
        <Field label="Address" value={signed.address} mono />
        <Field
          label="Compressed pubkey"
          value={signed.pubkeyHexCompressed}
          mono
        />
        <Field
          label="Digest (SHA-256 of canonical envelope)"
          value={signed.digestHex}
          mono
        />
        <Field
          label="Signature (raw r||s, base64)"
          value={signed.signatureBase64}
          mono
        />
      </div>

      <div className="space-y-2 pt-2 border-t border-green-200">
        <div className="flex items-baseline justify-between">
          <h3 className="font-semibold text-gray-900">
            Fixture for{' '}
            <code className="font-mono text-sm">tests/fixtures/demo-baseline.json</code>
          </h3>
          <button
            onClick={() => copy('fixture', fixtureJson)}
            className="text-sm px-3 py-1 border border-gray-300 rounded bg-white hover:bg-gray-50"
          >
            {copied === 'fixture' ? '✓ Copied' : 'Copy JSON'}
          </button>
        </div>
        <pre className="bg-gray-900 text-gray-100 text-xs font-mono rounded p-3 overflow-x-auto whitespace-pre">
{fixtureJson}
        </pre>
        <p className="text-sm text-gray-700">
          Save this JSON as{' '}
          <code className="font-mono">tests/fixtures/demo-baseline.json</code> — C9
          adds a replay test that reads the file and re-runs{' '}
          <code className="font-mono">verifyAdr036</code> against it as a regression
          anchor for the on-the-wire format.
        </p>
        <p className="text-sm text-gray-700">
          Back to <Link href="/" className="text-blue-700 underline">overview</Link>.
        </p>
      </div>
    </section>
  );
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <div className="text-gray-500">{label}</div>
      <div
        className={`${mono ? 'font-mono' : ''} bg-white/70 border border-gray-200 rounded p-2 break-all`}
      >
        {value}
      </div>
    </div>
  );
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : 'unknown error';
}
