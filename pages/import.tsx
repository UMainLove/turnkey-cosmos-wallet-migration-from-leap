// SPDX-License-Identifier: Apache-2.0

import Head from 'next/head';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  COSMOS_HD_PATH,
  deriveBaseline,
  generateBaseline,
  type Baseline,
} from '@/lib/baseline';
import {
  uncompressedToBech32Address,
  uncompressedToCompressedHex,
} from '@/lib/cosmos/address';

type State =
  | 'idle'
  | 'generating'
  | 'mnemonic-ready'
  | 'iframe-loading'
  | 'iframe-ready'
  | 'submitting'
  | 'done'
  | 'error';

interface ImportResponse {
  walletId: string;
  uncompressedPubkeyHex: string;
  cosmosAddress: string;
}

interface InitImportResponse {
  importBundle: string;
  organizationId: string;
  userId: string;
}

interface VerificationResult {
  pubkeyMatch: boolean;
  addressMatch: boolean;
  importedCompressedHex: string;
  importedAddress: string;
}

const HRP = process.env.NEXT_PUBLIC_DEMO_CHAIN_HRP ?? 'cheqd';
const IFRAME_URL =
  process.env.NEXT_PUBLIC_TURNKEY_IMPORT_IFRAME_URL ?? 'https://import.turnkey.com';
const IFRAME_CONTAINER_ID = 'turnkey-import-iframe-container';
const IFRAME_ELEMENT_ID = 'turnkey-import-iframe';

const TESTNET_EXPLORER = 'https://testnet-explorer.cheqd.io';

export default function ImportPage() {
  const [state, setState] = useState<State>('idle');
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'generate' | 'paste'>('generate');
  const [pasteValue, setPasteValue] = useState('');
  const [baseline, setBaseline] = useState<Baseline | null>(null);
  const [imported, setImported] = useState<ImportResponse | null>(null);
  const [verification, setVerification] = useState<VerificationResult | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const iframeContainerRef = useRef<HTMLDivElement | null>(null);
  // IframeStamper instance — kept in a ref because it carries DOM state and
  // should survive across React re-renders.
  const stamperRef = useRef<unknown>(null);
  const ctxRef = useRef<{ organizationId: string; userId: string } | null>(null);

  useEffect(() => {
    return () => {
      const stamper = stamperRef.current as { clear?: () => void } | null;
      stamper?.clear?.();
    };
  }, []);

  async function handleGenerate() {
    setError(null);
    setState('generating');
    try {
      const result = await generateBaseline(HRP);
      setBaseline(result);
      setState('mnemonic-ready');
    } catch (err) {
      setError(messageOf(err));
      setState('error');
    }
  }

  async function handleDeriveFromPaste() {
    setError(null);
    setState('generating');
    try {
      const result = await deriveBaseline(pasteValue, HRP);
      setBaseline(result);
      setState('mnemonic-ready');
    } catch (err) {
      setError(messageOf(err));
      setState('error');
    }
  }

  async function handleInitIframe() {
    if (!baseline || !iframeContainerRef.current) return;
    setError(null);
    setState('iframe-loading');
    try {
      const initResp = await fetch('/api/turnkey/init-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!initResp.ok) {
        const body = (await initResp.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `init-import HTTP ${initResp.status}`);
      }
      const init = (await initResp.json()) as InitImportResponse;
      ctxRef.current = { organizationId: init.organizationId, userId: init.userId };

      const { IframeStamper } = await import('@turnkey/iframe-stamper');
      const stamper = new IframeStamper({
        iframeUrl: IFRAME_URL,
        iframeElementId: IFRAME_ELEMENT_ID,
        iframeContainer: iframeContainerRef.current,
      });
      stamperRef.current = stamper;
      await stamper.init();

      const ok = await stamper.injectImportBundle(
        init.importBundle,
        init.organizationId,
        init.userId,
      );
      if (!ok) throw new Error('iframe rejected the import bundle');

      setState('iframe-ready');
    } catch (err) {
      setError(messageOf(err));
      setState('error');
    }
  }

  async function handleSubmit() {
    if (!baseline) return;
    const stamper = stamperRef.current as
      | { extractWalletEncryptedBundle: () => Promise<string> }
      | null;
    if (!stamper) {
      setError('iframe is not initialized');
      setState('error');
      return;
    }

    setError(null);
    setState('submitting');
    try {
      const encryptedBundle = await stamper.extractWalletEncryptedBundle();
      if (!encryptedBundle) throw new Error('iframe returned an empty encrypted bundle');

      const importResp = await fetch('/api/turnkey/import-wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ encryptedBundle }),
      });
      if (!importResp.ok) {
        const body = (await importResp.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `import-wallet HTTP ${importResp.status}`);
      }
      const data = (await importResp.json()) as ImportResponse;
      setImported(data);

      const importedCompressedHex = uncompressedToCompressedHex(data.uncompressedPubkeyHex);
      const importedAddress = uncompressedToBech32Address(data.uncompressedPubkeyHex, HRP);
      setVerification({
        pubkeyMatch: importedCompressedHex === baseline.compressedPubkeyHex,
        addressMatch: importedAddress === baseline.address,
        importedCompressedHex,
        importedAddress,
      });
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
        <title>Phase B: Import — Wallet Migration</title>
      </Head>
      <main className="min-h-screen p-8 bg-gray-50">
        <div className="max-w-3xl mx-auto space-y-6">
          <header>
            <p className="text-sm text-gray-500 mb-1">Phase B</p>
            <h1 className="text-3xl font-bold text-gray-900">
              Import a Cosmos mnemonic into Turnkey
            </h1>
            <p className="text-gray-600 mt-2">
              Generates a fresh 12-word BIP39 mnemonic (or accepts an existing one),
              derives the baseline pubkey + <code className="font-mono">{HRP}1...</code>{' '}
              address locally, then imports it into Turnkey via the hosted iframe-stamper.
              The mnemonic never leaves the iframe as plaintext — the iframe encrypts
              it to the enclave&apos;s target key before emitting an encrypted bundle.
            </p>
          </header>

          <section className="bg-white border border-gray-200 rounded p-4 space-y-2">
            <h2 className="font-semibold text-gray-900">Pre-flight</h2>
            <dl className="text-sm grid grid-cols-[10rem_1fr] gap-y-1">
              <dt className="text-gray-500">Chain HRP</dt>
              <dd className="font-mono">{HRP}</dd>
              <dt className="text-gray-500">HD path</dt>
              <dd className="font-mono">{COSMOS_HD_PATH}</dd>
              <dt className="text-gray-500">Iframe URL</dt>
              <dd className="font-mono break-all">{IFRAME_URL}</dd>
            </dl>
          </section>

          <section className="bg-white border border-gray-200 rounded p-4 space-y-3">
            <h2 className="font-semibold text-gray-900">Step 1 — Baseline mnemonic</h2>
            <div className="flex gap-3 text-sm">
              <button
                onClick={() => setMode('generate')}
                className={`px-3 py-1 border rounded ${mode === 'generate' ? 'bg-blue-600 text-white border-blue-600' : 'border-gray-300'}`}
              >
                Generate fresh
              </button>
              <button
                onClick={() => setMode('paste')}
                className={`px-3 py-1 border rounded ${mode === 'paste' ? 'bg-blue-600 text-white border-blue-600' : 'border-gray-300'}`}
              >
                Paste existing
              </button>
            </div>

            {mode === 'generate' ? (
              <button
                onClick={handleGenerate}
                disabled={state === 'generating'}
                className="px-4 py-2 bg-blue-600 text-white rounded font-medium hover:bg-blue-700 disabled:bg-gray-300"
              >
                {state === 'generating' && !baseline
                  ? 'Generating…'
                  : 'Generate 12-word mnemonic'}
              </button>
            ) : (
              <div className="space-y-2">
                <textarea
                  value={pasteValue}
                  onChange={(e) => setPasteValue(e.target.value)}
                  placeholder="Paste 12 or 24 words separated by spaces…"
                  rows={3}
                  className="w-full font-mono text-sm border border-gray-300 rounded p-2"
                />
                <button
                  onClick={handleDeriveFromPaste}
                  disabled={state === 'generating' || pasteValue.trim().length === 0}
                  className="px-4 py-2 bg-blue-600 text-white rounded font-medium hover:bg-blue-700 disabled:bg-gray-300"
                >
                  Derive baseline values
                </button>
              </div>
            )}

            {baseline && (
              <div className="space-y-2 pt-2 border-t border-gray-100">
                <Field
                  label="Mnemonic (testnet only — never use on mainnet)"
                  value={baseline.mnemonic}
                  mono
                  copyAs="mnemonic"
                  onCopy={copy}
                  copiedLabel={copied}
                />
                <Field
                  label="Compressed pubkey (33 bytes / 66 hex)"
                  value={baseline.compressedPubkeyHex}
                  mono
                  copyAs="compressed pubkey"
                  onCopy={copy}
                  copiedLabel={copied}
                />
                <Field
                  label="Uncompressed pubkey (65 bytes / 130 hex)"
                  value={baseline.uncompressedPubkeyHex}
                  mono
                  copyAs="uncompressed pubkey"
                  onCopy={copy}
                  copiedLabel={copied}
                />
                <Field
                  label={`Address (${baseline.hrp}1…)`}
                  value={baseline.address}
                  mono
                  copyAs="address"
                  onCopy={copy}
                  copiedLabel={copied}
                  link={`${TESTNET_EXPLORER}/accounts/${baseline.address}`}
                />
              </div>
            )}
          </section>

          {baseline && (
            <section className="bg-white border border-gray-200 rounded p-4 space-y-3">
              <h2 className="font-semibold text-gray-900">Step 2 — Initialize the iframe</h2>
              <p className="text-sm text-gray-600">
                Loads the Turnkey-hosted import iframe and injects the encryption
                target. The iframe will appear below; paste the same mnemonic from
                step 1 into <strong>that</strong> iframe (not into our own page) — the
                seed is encrypted inside Turnkey&apos;s domain before crossing to ours.
              </p>
              <button
                onClick={handleInitIframe}
                disabled={state === 'iframe-loading' || state === 'iframe-ready'}
                className="px-4 py-2 bg-blue-600 text-white rounded font-medium hover:bg-blue-700 disabled:bg-gray-300"
              >
                {state === 'iframe-loading'
                  ? 'Initializing iframe…'
                  : state === 'iframe-ready'
                    ? '✓ Iframe ready'
                    : 'Initialize iframe'}
              </button>
              <div
                id={IFRAME_CONTAINER_ID}
                ref={iframeContainerRef}
                className="border border-gray-300 rounded mt-2 min-h-[160px] bg-gray-50"
              />
            </section>
          )}

          {state === 'iframe-ready' || state === 'submitting' || state === 'done' ? (
            <section className="bg-white border border-gray-200 rounded p-4 space-y-3">
              <h2 className="font-semibold text-gray-900">Step 3 — Confirm the import</h2>
              <p className="text-sm text-gray-600">
                Once you&apos;ve pasted the mnemonic into the iframe above, click confirm.
                The iframe will emit an encryptedBundle that we forward to{' '}
                <code className="font-mono">/api/turnkey/import-wallet</code> for the
                sub-org-stamped <code className="font-mono">ACTIVITY_TYPE_IMPORT_WALLET</code>.
              </p>
              <button
                onClick={handleSubmit}
                disabled={state !== 'iframe-ready'}
                className="px-4 py-2 bg-blue-600 text-white rounded font-medium hover:bg-blue-700 disabled:bg-gray-300"
              >
                {state === 'submitting'
                  ? 'Submitting…'
                  : state === 'done'
                    ? '✓ Done'
                    : 'Confirm import'}
              </button>
            </section>
          ) : null}

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">
              <strong>Error:</strong> {error}
            </div>
          )}

          {state === 'done' && verification && imported && baseline && (
            <ResultPanel
              baseline={baseline}
              imported={imported}
              verification={verification}
              copy={copy}
              copied={copied}
            />
          )}
        </div>
      </main>
    </>
  );
}

interface FieldProps {
  label: string;
  value: string;
  mono?: boolean;
  copyAs?: string;
  onCopy?: (label: string, text: string) => void;
  copiedLabel?: string | null;
  link?: string;
}

function Field({ label, value, mono, copyAs, onCopy, copiedLabel, link }: FieldProps) {
  return (
    <div className="text-sm">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-gray-500">{label}</span>
        <div className="flex items-center gap-2">
          {link && (
            <a
              href={link}
              target="_blank"
              rel="noreferrer"
              className="text-blue-600 underline text-xs"
            >
              explorer ↗
            </a>
          )}
          {copyAs && onCopy && (
            <button
              onClick={() => onCopy(copyAs, value)}
              className="text-xs text-gray-600 hover:text-gray-900 border border-gray-300 rounded px-2 py-0.5"
            >
              {copiedLabel === copyAs ? '✓' : 'Copy'}
            </button>
          )}
        </div>
      </div>
      <div
        className={`${mono ? 'font-mono' : ''} bg-gray-50 border border-gray-100 rounded p-2 mt-1 break-all`}
      >
        {value}
      </div>
    </div>
  );
}

interface ResultPanelProps {
  baseline: Baseline;
  imported: ImportResponse;
  verification: VerificationResult;
  copy: (label: string, text: string) => Promise<void>;
  copied: string | null;
}

function ResultPanel({ baseline, imported, verification, copy, copied }: ResultPanelProps) {
  const allMatch = verification.pubkeyMatch && verification.addressMatch;
  return (
    <section
      className={`border rounded p-4 space-y-3 ${
        allMatch
          ? 'bg-green-50 border-green-300'
          : 'bg-red-50 border-red-300'
      }`}
    >
      <h2 className={`font-semibold ${allMatch ? 'text-green-900' : 'text-red-900'}`}>
        {allMatch
          ? '✓ Identity preserved — migration verified'
          : '✗ MIGRATION FAILED — values do not match'}
      </h2>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-gray-500">
            <th className="pb-1">Field</th>
            <th className="pb-1">Baseline</th>
            <th className="pb-1">Imported</th>
            <th className="pb-1">Match</th>
          </tr>
        </thead>
        <tbody className="font-mono text-xs">
          <tr>
            <td className="pr-2 text-gray-600 font-sans">Compressed pubkey</td>
            <td className="pr-2 break-all">{baseline.compressedPubkeyHex}</td>
            <td className="pr-2 break-all">{verification.importedCompressedHex}</td>
            <td>{verification.pubkeyMatch ? '✓' : '✗'}</td>
          </tr>
          <tr>
            <td className="pr-2 text-gray-600 font-sans">{baseline.hrp}1 address</td>
            <td className="pr-2 break-all">{baseline.address}</td>
            <td className="pr-2 break-all">{verification.importedAddress}</td>
            <td>{verification.addressMatch ? '✓' : '✗'}</td>
          </tr>
        </tbody>
      </table>
      <p className="text-sm text-gray-700">
        Turnkey&apos;s <code className="font-mono">ADDRESS_FORMAT_COSMOS</code> result
        (informational): <code className="font-mono">{imported.cosmosAddress}</code>{' '}
        — same 20-byte hash as the {baseline.hrp}1 address above, only the bech32
        prefix differs.
      </p>
      {allMatch && (
        <>
          <div className="flex items-baseline justify-between">
            <h3 className="font-semibold text-gray-900">Append to .env</h3>
            <button
              onClick={() => copy('env', envBlock(imported))}
              className="text-sm px-3 py-1 border border-gray-300 rounded hover:bg-white bg-white/70"
            >
              {copied === 'env' ? '✓ Copied' : 'Copy block'}
            </button>
          </div>
          <pre className="bg-gray-900 text-gray-100 text-xs font-mono rounded p-3 overflow-x-auto whitespace-pre">
{envBlock(imported)}
          </pre>
          <p className="text-sm text-gray-700">
            Restart <code className="font-mono">pnpm dev</code> to pick up the new
            vars, then proceed to{' '}
            <Link href="/sign" className="text-blue-700 underline">
              Phase C — sign an ADR-036 challenge →
            </Link>
          </p>
        </>
      )}
    </section>
  );
}

function envBlock(imported: ImportResponse): string {
  return `TURNKEY_WALLET_ID=${imported.walletId}
TURNKEY_DEMO_SIGN_WITH_PUBKEY=${imported.uncompressedPubkeyHex}
TURNKEY_DEMO_COSMOS_ADDRESS=${imported.cosmosAddress}`;
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : 'unknown error';
}
