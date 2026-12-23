'use client';

import React, { useMemo, useState } from 'react';
import { Plus, Trash2, AlertCircle, ShieldCheck, KeyRound } from 'lucide-react';
import {
  SCHEMA_LABELS,
  SCHEMA_LIMITS,
  type AppView,
  type CredentialRecord,
  type CredentialSchemaType,
  type IssuerIdentity,
} from '../types';
import { hasPrivateKeyLocal, loadPrivateKeyLocal } from '../lib/crypto';
import { issueSignedCredential } from '../lib/registry';
import { CertificateCard } from './CertificateCard';

interface IssueViewProps {
  ownerId: string;
  issuers: IssuerIdentity[];
  onIssued: (credential: CredentialRecord) => Promise<void>;
  onNavigate: (view: AppView) => void;
}

interface ClaimRow {
  id: number;
  key: string;
  value: string;
}

const TEMPLATES: Record<
  CredentialSchemaType,
  { title: string; summary: string; claims: Array<{ key: string; value: string }> }
> = {
  academic: {
    title: 'Bachelor of Science in Computer Science',
    summary: 'Conferred upon completion of accredited curriculum and residency requirements.',
    claims: [
      { key: 'Degree', value: 'B.Sc. Computer Science' },
      { key: 'Standing', value: 'First Class Honors' },
      { key: 'Cohort', value: '2026' },
    ],
  },
  employment: {
    title: 'Staff Security Engineer Verification',
    summary: 'Confirms active employment standing and engineering authority level.',
    claims: [
      { key: 'Department', value: 'Platform Security' },
      { key: 'Employment Type', value: 'Full-Time' },
      { key: 'Start Date', value: '2024-03-01' },
    ],
  },
  clearance: {
    title: 'Production Vault Access Clearance',
    summary: 'Authorizes cryptographic audit and key ceremony participation.',
    claims: [
      { key: 'Clearance Level', value: 'Level 3' },
      { key: 'Scope', value: 'Key Management' },
      { key: 'Reviewer', value: 'Security Committee' },
    ],
  },
  license: {
    title: 'Certified Systems Auditor License',
    summary: 'Active license granted after passing board assessment and continuing review.',
    claims: [
      { key: 'License Number', value: 'CSA-40918' },
      { key: 'Jurisdiction', value: 'Global' },
      { key: 'Status', value: 'In Good Standing' },
    ],
  },
  membership: {
    title: 'Fellowship Board Member Pass',
    summary: 'Verifies voting membership status for the current governance cycle.',
    claims: [
      { key: 'Chapter', value: 'Cryptography WG' },
      { key: 'Tier', value: 'Voting Fellow' },
      { key: 'Cycle', value: '2026–2027' },
    ],
  },
  custom: {
    title: 'Custom Verifiable Attestation',
    summary: 'Signed attestation covering custom structured claim fields.',
    claims: [
      { key: 'Attribute', value: 'Value' },
    ],
  },
};

export function IssueView({ ownerId, issuers, onIssued, onNavigate }: IssueViewProps) {
  const usableIssuers = useMemo(
    () => issuers.filter((i) => i.status === 'active' && hasPrivateKeyLocal(i.issuerId)),
    [issuers]
  );

  const [selectedIssuerId, setSelectedIssuerId] = useState(usableIssuers[0]?.issuerId || '');
  const [schemaType, setSchemaType] = useState<CredentialSchemaType>('academic');
  const [title, setTitle] = useState(TEMPLATES.academic.title);
  const [holderName, setHolderName] = useState('');
  const [holderDid, setHolderDid] = useState('');
  const [summary, setSummary] = useState(TEMPLATES.academic.summary);
  const [expiresAt, setExpiresAt] = useState(() =>
    new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [claims, setClaims] = useState<ClaimRow[]>(
    TEMPLATES.academic.claims.map((c, idx) => ({ id: idx + 1, ...c }))
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successId, setSuccessId] = useState<string | null>(null);

  const activeIssuer =
    usableIssuers.find((i) => i.issuerId === selectedIssuerId) || usableIssuers[0] || null;

  function applyTemplate(nextType: CredentialSchemaType) {
    setSchemaType(nextType);
    const tpl = TEMPLATES[nextType];
    setTitle(tpl.title);
    setSummary(tpl.summary);
    setClaims(tpl.claims.map((c, idx) => ({ id: Date.now() + idx, ...c })));
  }

  function addClaimRow() {
    if (claims.length >= SCHEMA_LIMITS.maxClaims) return;
    setClaims((prev) => [...prev, { id: Date.now(), key: '', value: '' }]);
  }

  function updateClaim(id: number, field: 'key' | 'value', val: string) {
    setClaims((prev) => prev.map((row) => (row.id === id ? { ...row, [field]: val } : row)));
  }

  function removeClaim(id: number) {
    setClaims((prev) => prev.filter((row) => row.id !== id));
  }

  const claimsMap = useMemo(() => {
    const out: Record<string, string> = {};
    for (const row of claims) {
      if (row.key.trim() && row.value.trim()) {
        out[row.key.trim()] = row.value.trim();
      }
    }
    return out;
  }, [claims]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessId(null);

    if (!activeIssuer) {
      setError('Select an active issuer identity with its private key stored in this browser.');
      return;
    }

    const privateKeyJwk = loadPrivateKeyLocal(activeIssuer.issuerId);
    if (!privateKeyJwk) {
      setError('Private signing key not found in local browser storage. Import your key backup first.');
      return;
    }

    setSubmitting(true);
    try {
      const issued = await issueSignedCredential(ownerId, activeIssuer, privateKeyJwk, {
        schemaType,
        title,
        holderName,
        holderDid,
        summary,
        claims: claimsMap,
        expiresAt,
      });
      setSuccessId(issued.credentialId);
      setHolderName('');
      setHolderDid('');
      await onIssued(issued);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to issue signed credential.');
    } finally {
      setSubmitting(false);
    }
  }

  if (usableIssuers.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Issue Credential</h1>
          <p className="mt-1 text-sm text-slate-600">
            Sign and register a tamper-proof verifiable credential using an active ECDSA P-256 key.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-xl">
          <KeyRound className="w-7 h-7 text-slate-400 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-slate-900">
            Active signing key required
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
            {issuers.length === 0
              ? 'Create an Issuer DID first to generate an ECDSA P-256 keypair inside your browser.'
              : 'None of your active Issuer DIDs have a private signing key loaded in this browser. Import a backup or create a new Issuer DID.'}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('issuers')}
            className="mt-5 px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
          >
            Go to Issuer Keys
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Issue Credential</h1>
        <p className="mt-1 text-sm text-slate-600">
          Compose structured claims, sign with your local ECDSA P-256 private key, and register the
          verifiable envelope.
        </p>
      </div>

      <div className="grid xl:grid-cols-12 gap-8 items-start">
        {/* Form Column */}
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 text-sm text-[#B91C1C] bg-red-50/70 border border-red-200 rounded-lg"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          ) : null}

          {successId ? (
            <div className="flex items-center justify-between gap-3 p-3 text-sm text-[#15803D] bg-emerald-50/70 border border-emerald-200 rounded-lg">
              <div className="flex items-start gap-2.5 min-w-0">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="truncate">
                  Signed and registered <span className="font-mono font-medium">{successId}</span>.
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('vault')}
                className="text-xs font-medium text-[#15803D] underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open dossier
              </button>
            </div>
          ) : null}

          {/* Template selector */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-2">Schema Template</label>
            <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100 rounded-lg">
              {(Object.keys(SCHEMA_LABELS) as CredentialSchemaType[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => applyTemplate(key)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    schemaType === key
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {SCHEMA_LABELS[key].split(' ')[0]}
                </button>
              ))}
            </div>
          </div>

          {/* Issuer selector */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Signing Authority (Issuer DID)
            </label>
            <select
              value={activeIssuer?.issuerId || ''}
              onChange={(e) => setSelectedIssuerId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
            >
              {usableIssuers.map((iss) => (
                <option key={iss.issuerId} value={iss.issuerId}>
                  {iss.displayName} — {iss.organization} ({iss.did.slice(0, 22)}…)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Credential Title
            </label>
            <input
              type="text"
              required
              minLength={SCHEMA_LIMITS.titleMin}
              maxLength={SCHEMA_LIMITS.titleMax}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Holder Full Name
              </label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.holderNameMax}
                value={holderName}
                onChange={(e) => setHolderName(e.target.value)}
                placeholder="Jordan Ellis"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Holder DID (optional)
              </label>
              <input
                type="text"
                maxLength={SCHEMA_LIMITS.holderDidMax}
                value={holderDid}
                onChange={(e) => setHolderDid(e.target.value)}
                placeholder="did:signet:..."
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Summary Statement
            </label>
            <textarea
              rows={2}
              maxLength={SCHEMA_LIMITS.summaryMax}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Expiration Date (leave blank for non-expiring)
            </label>
            <input
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full sm:w-52 px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
            />
          </div>

          {/* Dynamic Claims */}
          <div className="pt-2 border-t border-slate-200">
            <div className="flex items-center justify-between mb-3">
              <label className="text-xs font-medium text-slate-700">
                Signed Claims ({claims.length}/{SCHEMA_LIMITS.maxClaims})
              </label>
              <button
                type="button"
                onClick={addClaimRow}
                disabled={claims.length >= SCHEMA_LIMITS.maxClaims}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF] cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                Add field
              </button>
            </div>

            <div className="space-y-2.5">
              {claims.map((row) => (
                <div key={row.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Field name"
                    maxLength={SCHEMA_LIMITS.claimKeyMax}
                    value={row.key}
                    onChange={(e) => updateClaim(row.id, 'key', e.target.value)}
                    className="w-2/5 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                  />
                  <input
                    type="text"
                    placeholder="Value"
                    maxLength={SCHEMA_LIMITS.claimValueMax}
                    value={row.value}
                    onChange={(e) => updateClaim(row.id, 'value', e.target.value)}
                    className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                  />
                  <button
                    type="button"
                    onClick={() => removeClaim(row.id)}
                    aria-label="Remove claim"
                    className="p-1.5 text-slate-400 hover:text-[#B91C1C] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Signing & Registering…' : 'Sign & Issue Credential'}
            </button>
          </div>
        </form>

        {/* Live Certificate Preview Column */}
        <div className="xl:col-span-6 xl:sticky xl:top-24 space-y-3">
          <p className="text-xs font-medium text-slate-500">Live Certificate Preview</p>
          <CertificateCard
            credentialId="PREVIEW"
            schemaType={schemaType}
            title={title}
            issuerName={activeIssuer?.displayName || 'Authorized Signer'}
            issuerOrg={activeIssuer?.organization || 'Organization'}
            issuerDid={activeIssuer?.did || 'did:signet:pending'}
            holderName={holderName || 'Recipient Name'}
            holderDid={holderDid}
            summary={summary}
            claims={claimsMap}
            issuedAt={new Date().toISOString().slice(0, 10)}
            expiresAt={expiresAt}
          />
          <p className="text-xs text-slate-500 leading-relaxed">
            Upon submission, all fields above are serialized into canonical JSON, hashed with
            SHA-256, and signed using your local ECDSA P-256 private key.
          </p>
        </div>
      </div>
    </div>
  );
}
