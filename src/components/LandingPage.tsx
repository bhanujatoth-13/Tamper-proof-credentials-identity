'use client';

import { ArrowRight, KeyRound, ShieldCheck, FileSearch } from 'lucide-react';
import { SignetEmblem } from './CertificateCard';

interface LandingPageProps {
  onSignIn: () => void;
  onOpenVerify: () => void;
  signingIn: boolean;
  authError: string | null;
}

const HERO_IMAGE = '/images/signet_hero_seal.jpg';

export function LandingPage({
  onSignIn,
  onOpenVerify,
  signingIn,
  authError,
}: LandingPageProps) {
  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones, gap-8, single-line controls */}
      <header className="sticky top-0 z-30 bg-[#F6F7F9]/90 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Signet
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#how-it-works"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Architecture
            </a>
            <a
              href="#capabilities"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#custody"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Key Custody
            </a>
            <button
              type="button"
              onClick={onOpenVerify}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Verifier
            </button>
          </nav>

          <button
            type="button"
            onClick={onSignIn}
            disabled={signingIn}
            className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {signingIn ? 'Signing in…' : 'Sign In'}
          </button>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Split */}
        <section className="max-w-[1200px] mx-auto px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium text-[#1D4ED8] mb-4">
                ECDSA P-256 Verifiable Registry
              </p>

              <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.1] max-w-xl">
                Credentials that prove themselves without guesswork.
              </h1>

              <p className="mt-5 text-base text-slate-600 leading-relaxed max-w-[54ch]">
                Signet binds Decentralized Identifiers to real browser-custodied ECDSA P-256 keys.
                Every issued record carries a canonical SHA-256 digest, digital signature, and live
                revocation check—so a single altered character fails verification instantly.
              </p>

              {authError ? (
                <p className="mt-4 text-sm text-[#B91C1C]" role="alert">
                  {authError}
                </p>
              ) : null}

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={signingIn}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {signingIn ? 'Opening Google Sign-In…' : 'Open Issuer Workspace'}
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onOpenVerify}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <FileSearch className="w-4 h-4 text-slate-500" />
                  Verify & Tamper Lab
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[280px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100 relative">
                <img
                  src={HERO_IMAGE}
                  alt="Machined aluminum and cobalt ceramic geometric signet seal beside an embossed cotton credential card"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* 4-column stack specification strip */}
          <div className="mt-12 pt-8 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-8">
            <div>
              <p className="text-xs text-slate-500">Blockchain Anchor</p>
              <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                Polygon Amoy
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Web3 Client</p>
              <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                Ethers.js v6
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Decentralized Storage</p>
              <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                IPFS (Pinata)
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Signature Proof</p>
              <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                ECDSA P-256
              </p>
            </div>
          </div>
        </section>

        {/* Architecture section */}
        <section id="how-it-works" className="border-t border-slate-200 bg-white">
          <div className="max-w-[1200px] mx-auto px-6 py-16">
            <div className="max-w-2xl">
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
                Four steps from authority key to verifiable proof.
              </h2>
              <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
                Every check executes directly in the verifier’s browser using the Web Crypto API,
                paired with live public key and revocation lookup.
              </p>
            </div>

            <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-8 border-t border-slate-200 pt-8">
              {[
                {
                  num: '01.',
                  title: 'Mint Authority DID',
                  body: 'Generate an ECDSA P-256 keypair in browser memory. Publish only the public coordinates and thumbprint.',
                },
                {
                  num: '02.',
                  title: 'Canonicalize Claims',
                  body: 'Sort credential fields deterministically into canonical JSON and compute a 256-bit SHA-256 digest.',
                },
                {
                  num: '03.',
                  title: 'Sign & Register',
                  body: 'Produce an ES256 signature with your local private key and record the envelope, QR code, and status.',
                },
                {
                  num: '04.',
                  title: 'Verify or Revoke',
                  body: 'Third parties validate signature, DID binding, expiry, and immutable revocation records in real time.',
                },
              ].map((step) => (
                <div key={step.num}>
                  <p className="font-mono text-xs text-slate-400 tabular-nums">{step.num}</p>
                  <h3 className="mt-2 text-base font-semibold text-slate-900">{step.title}</h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">{step.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Capabilities & Custody */}
        <section id="capabilities" className="max-w-[1200px] mx-auto px-6 py-16">
          <div className="grid md:grid-cols-3 gap-8">
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <KeyRound className="w-5 h-5 text-[#1D4ED8] mb-4" />
              <h3 className="text-base font-semibold text-slate-900">Zero-Knowledge Key Custody</h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Private signing keys never leave your device or touch the database. Export encrypted
                or JSON key backups and rotate retired keys cleanly at any time.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <ShieldCheck className="w-5 h-5 text-[#1D4ED8] mb-4" />
              <h3 className="text-base font-semibold text-slate-900">Atomic Revocation Ledger</h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Revoking a credential atomically writes an append-only audit entry and locks the
                credential permanently. Revoked records cannot be silently re-activated.
              </p>
            </div>

            <div id="custody" className="bg-white border border-slate-200 rounded-xl p-6">
              <FileSearch className="w-5 h-5 text-[#1D4ED8] mb-4" />
              <h3 className="text-base font-semibold text-slate-900">Interactive Tamper Lab</h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Paste any exported credential or load a live signed sample, modify a single claim
                or character, and observe the digest and ECDSA verification fail immediately.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1200px] mx-auto px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <SignetEmblem className="w-4 h-4 text-slate-400" />
            <span>Signet Credential Registry</span>
          </div>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={onOpenVerify}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              Public Verifier
            </button>
            <button
              type="button"
              onClick={onSignIn}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              Sign In with Google
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
