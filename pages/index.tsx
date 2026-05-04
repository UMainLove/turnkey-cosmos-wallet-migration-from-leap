// SPDX-License-Identifier: Apache-2.0

export default function Home() {
  return (
    <main className="min-h-screen flex items-center justify-center p-8 bg-gray-50">
      <div className="max-w-2xl text-center space-y-4">
        <h1 className="text-3xl font-bold text-gray-900">
          Cosmos Wallet Migration to Turnkey
        </h1>
        <p className="text-gray-600">
          Identity-preserving migration from Leap/Keplr-style mnemonics to a Turnkey
          embedded wallet, with WebAuthn-passkey signing.
        </p>
        <p className="text-sm text-gray-400">
          Scaffold complete. Phases A–D land in upcoming commits.
        </p>
      </div>
    </main>
  );
}
