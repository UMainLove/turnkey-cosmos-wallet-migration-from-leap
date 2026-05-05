// SPDX-License-Identifier: Apache-2.0

import Head from 'next/head';
import Link from 'next/link';

interface Phase {
  letter: string;
  title: string;
  description: string;
  href: string;
  cta: string;
}

const PHASES: Phase[] = [
  {
    letter: 'A',
    title: 'Bootstrap',
    description:
      'Enroll a WebAuthn passkey on this device and create a Turnkey sub-organization with a layered API key (parent-stamped). Not billed.',
    href: '/bootstrap',
    cta: 'Open Phase A →',
  },
  {
    letter: 'B',
    title: 'Import',
    description:
      'Generate a fresh BIP39 mnemonic locally, derive its baseline values, and import it into Turnkey via the iframe-stamper. Verify identity preservation (compressed pubkey + cheqd1 address byte-equal). Not billed.',
    href: '/import',
    cta: 'Open Phase B →',
  },
  {
    letter: 'C',
    title: 'Sign',
    description:
      'Sign an ADR-036 (signArbitrary) challenge via your passkey-stamped sub-org wallet. Verify locally with @cosmjs/crypto. 1 free-tier sig per call.',
    href: '/sign',
    cta: 'Open Phase C →',
  },
];

export default function Home() {
  return (
    <>
      <Head>
        <title>Cosmos Wallet Migration to Turnkey</title>
      </Head>
      <main className="min-h-screen p-8 bg-gray-50">
        <div className="max-w-3xl mx-auto space-y-8">
          <header className="text-center space-y-3">
            <h1 className="text-3xl font-bold text-gray-900">
              Cosmos Wallet Migration to Turnkey
            </h1>
            <p className="text-gray-600">
              Identity-preserving migration from Leap/Keplr-style mnemonics to a
              Turnkey embedded wallet, with WebAuthn-passkey signing.
            </p>
          </header>

          <section className="grid gap-4">
            {PHASES.map((phase) => (
              <Link
                key={phase.letter}
                href={phase.href}
                className="block bg-white border border-gray-200 rounded p-5 hover:border-blue-300 hover:shadow-sm transition"
              >
                <div className="flex items-start gap-4">
                  <div className="flex-none w-10 h-10 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center">
                    {phase.letter}
                  </div>
                  <div className="flex-1 space-y-1">
                    <h2 className="font-semibold text-gray-900">
                      Phase {phase.letter} — {phase.title}
                    </h2>
                    <p className="text-sm text-gray-600">{phase.description}</p>
                    <p className="text-sm text-blue-600 pt-1">{phase.cta}</p>
                  </div>
                </div>
              </Link>
            ))}
          </section>

          <footer className="text-center text-xs text-gray-500 pt-4 border-t border-gray-200">
            <p>
              Run phases in order. Each phase appends new env vars to{' '}
              <code className="font-mono">.env</code> on success — restart{' '}
              <code className="font-mono">pnpm dev</code> between phases to pick them
              up. See{' '}
              <a
                href="https://github.com/UMainLove/turnkey-cosmos-wallet-migration-from-leap"
                target="_blank"
                rel="noreferrer"
                className="text-blue-600 underline"
              >
                README
              </a>{' '}
              for the full architecture narrative.
            </p>
          </footer>
        </div>
      </main>
    </>
  );
}
