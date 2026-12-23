'use client';

import { ArrowUpRight, Plus, KeyRound, ShieldCheck, ShieldOff, FileSearch } from 'lucide-react';
import { SCHEMA_LABELS, type AppView, type CredentialRecord, type IssuerIdentity, type RevocationRecord } from '../types';
import { hasPrivateKeyLocal } from '../lib/crypto';
import { formatFirestoreDate } from '../lib/registry';

interface OverviewViewProps {
  issuers: IssuerIdentity[];
  credentials: CredentialRecord[];
  revocations: RevocationRecord[];
  loading: boolean;
  onNavigate: (view: AppView) => void;
  onSelectCredential: (cred: CredentialRecord) => void;
}

export function OverviewView({
  issuers,
  credentials,
  revocations,
  loading,
  onNavigate,
  onSelectCredential,
}: OverviewViewProps) {
  const activeCredentials = credentials.filter((c) => c.status === 'active').length;
  const activeIssuers = issuers.filter((i) => i.status === 'active');
  const keysInLocalCustody = activeIssuers.filter((i) => hasPrivateKeyLocal(i.issuerId)).length;

  const recentCredentials = [...credentials]
    .sort((a, b) => (b.issuedAt || '').localeCompare(a.issuedAt || ''))
    .slice(0, 6);

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Registry Overview</h1>
          <p className="mt-1 text-sm text-slate-600">
            Cryptographic identity inventory, signed credentials, and live revocation status.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('verify')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileSearch className="w-3.5 h-3.5 text-slate-500" />
            Verify Credential
          </button>
          <button
            type="button"
            onClick={() => onNavigate(issuers.length === 0 ? 'issuers' : 'issue')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {issuers.length === 0 ? 'Create Issuer DID' : 'Issue Credential'}
          </button>
        </div>
      </div>

      {/* Flat Hairline KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        {[
          {
            label: 'Active Credentials',
            value: loading ? '—' : String(activeCredentials),
            hint: `${credentials.length} total issued`,
          },
          {
            label: 'Active Issuer DIDs',
            value: loading ? '—' : String(activeIssuers.length),
            hint: `${issuers.length} total registered`,
          },
          {
            label: 'Signing Keys on Device',
            value: loading ? '—' : `${keysInLocalCustody} / ${activeIssuers.length}`,
            hint: 'Stored in local browser',
          },
          {
            label: 'Revoked Records',
            value: loading ? '—' : String(revocations.length),
            hint: 'Immutable audit entries',
          },
        ].map((metric) => (
          <div key={metric.label} className="p-5">
            <p className="text-xs text-slate-500">{metric.label}</p>
            <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {metric.value}
            </p>
            <p className="mt-1 text-xs text-slate-400">{metric.hint}</p>
          </div>
        ))}
      </div>

      {/* Quick Action Notice when no issuer DID exists yet */}
      {!loading && issuers.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <KeyRound className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Create your first Issuer Identity (DID) to begin signing
              </h2>
              <p className="mt-1 text-sm text-slate-600 max-w-xl">
                Mint an ECDSA P-256 keypair in your browser. Your private signing key stays locally
                on this device while your public DID document is published for verification.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('issuers')}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Create Issuer DID
          </button>
        </div>
      )}

      {/* Recent Credentials Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 className="text-sm font-semibold text-slate-900">Recent Credentials</h2>
          <button
            type="button"
            onClick={() => onNavigate('vault')}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF] transition-colors cursor-pointer"
          >
            View all
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-10 bg-slate-100 rounded-md animate-pulse" />
            ))}
          </div>
        ) : recentCredentials.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">No credentials issued yet</p>
            <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
              Once you create an issuer identity, signed credentials will appear here with their
              SHA-256 digest and verification link.
            </p>
            <button
              type="button"
              onClick={() => onNavigate(issuers.length === 0 ? 'issuers' : 'issue')}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {issuers.length === 0 ? 'Set Up First Issuer' : 'Issue First Credential'}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="px-6 py-3">Credential</th>
                  <th className="px-4 py-3">Holder</th>
                  <th className="px-4 py-3">Schema</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Issued</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {recentCredentials.map((cred) => {
                  const isRevoked = cred.status === 'revoked';
                  return (
                    <tr
                      key={cred.credentialId}
                      onClick={() => onSelectCredential(cred)}
                      className="hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <td className="px-6 py-3.5">
                        <p className="font-medium text-slate-900">{cred.title}</p>
                        <p className="font-mono text-xs text-slate-400 mt-0.5">
                          {cred.credentialId}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-slate-700">{cred.holderName}</td>
                      <td className="px-4 py-3.5 text-slate-500 text-xs">
                        {SCHEMA_LABELS[cred.schemaType]}
                      </td>
                      <td className="px-4 py-3.5">
                        {isRevoked ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B91C1C]">
                            <ShieldOff className="w-3.5 h-3.5" />
                            Revoked
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Valid
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                        {cred.issuedAt || formatFirestoreDate(cred.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
