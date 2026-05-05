// SPDX-License-Identifier: Apache-2.0

import Link from 'next/link';

export default function Home() {
  return (
    <main className="min-h-screen flex items-center justify-center p-8 bg-gray-50">
      <div className="max-w-2xl text-center space-y-6">
        <div className="space-y-3">
          <h1 className="text-3xl font-bold text-gray-900">
            Cosmos Wallet Migration to Turnkey
          </h1>
          <p className="text-gray-600">
            Identity-preserving migration from Leap/Keplr-style mnemonics to a Turnkey
            embedded wallet, with WebAuthn-passkey signing.
          </p>
        </div>
        <Link
          href="/bootstrap"
          className="inline-block px-5 py-2 bg-blue-600 text-white rounded font-medium hover:bg-blue-700"
        >
          Start with Phase A: Bootstrap →
        </Link>
        <p className="text-xs text-gray-400">
          Phases B–D land in upcoming commits.
        </p>
      </div>
    </main>
  );
}
