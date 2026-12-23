'use client';

import { QRCodeSVG } from 'qrcode.react';
import { ShieldCheck, ShieldOff, Clock } from 'lucide-react';
import { SCHEMA_LABELS, type CredentialSchemaType } from '../types';

export interface CertificateCardProps {
  credentialId: string;
  schemaType: CredentialSchemaType;
  title: string;
  issuerName: string;
  issuerOrg: string;
  issuerDid: string;
  holderName: string;
  holderDid?: string;
  summary?: string;
  claims: Record<string, string>;
  issuedAt: string;
  expiresAt?: string;
  status?: 'active' | 'revoked';
  canonicalDigest?: string;
  compact?: boolean;
  qrValue?: string;
}

export function SignetEmblem({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect x="2" y="2" width="32" height="32" rx="8" stroke="currentColor" strokeWidth="1.5" />
      <path d="M18 7L27 12.2V23.8L18 29L9 23.8V12.2L18 7Z" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="18" cy="18" r="3.5" fill="currentColor" />
    </svg>
  );
}

export function CertificateCard({
  credentialId,
  schemaType,
  title,
  issuerName,
  issuerOrg,
  issuerDid,
  holderName,
  holderDid,
  summary,
  claims,
  issuedAt,
  expiresAt,
  status = 'active',
  canonicalDigest,
  compact = false,
  qrValue,
}: CertificateCardProps) {
  const isExpired = Boolean(expiresAt && !Number.isNaN(Date.parse(expiresAt)) && Date.parse(expiresAt) < Date.now());
  const entries = Object.entries(claims).filter(([k, v]) => k.trim() && v.trim());

  const statusMeta =
    status === 'revoked'
      ? { icon: ShieldOff, label: 'Revoked', color: 'text-[#B91C1C]' }
      : isExpired
        ? { icon: Clock, label: 'Expired', color: 'text-[#B45309]' }
        : { icon: ShieldCheck, label: 'Cryptographically Signed', color: 'text-[#15803D]' };

  const StatusIcon = statusMeta.icon;
  const verifyUrl =
    qrValue ||
    (typeof window !== 'undefined'
      ? `${window.location.origin}/?verify=${encodeURIComponent(credentialId)}`
      : `https://signet.local/?verify=${encodeURIComponent(credentialId)}`);

  return (
    <article
      className={`certificate-surface border border-slate-200 rounded-xl ${
        compact ? 'p-5' : 'p-6 sm:p-8'
      } transition-colors`}
    >
      <div className="border border-slate-200/80 rounded-lg p-5 sm:p-6">
        {/* Top Row: Emblem + Quiet Status */}
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-slate-200/80">
          <div className="flex items-center gap-3 min-w-0">
            <SignetEmblem className="w-8 h-8 text-[#1D4ED8] shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 truncate">
                {issuerOrg || 'Issuing Authority'}
              </p>
              <p className="text-xs text-slate-400 truncate mt-0.5">
                {SCHEMA_LABELS[schemaType]}
              </p>
            </div>
          </div>

          <div className={`inline-flex items-center gap-1.5 text-xs font-medium shrink-0 ${statusMeta.color}`}>
            <StatusIcon className="w-3.5 h-3.5 shrink-0" />
            <span className="whitespace-nowrap">{statusMeta.label}</span>
          </div>
        </div>

        {/* Title & Recipient */}
        <div className="py-5">
          <h3
            className={`font-semibold tracking-tight text-slate-900 leading-snug ${
              compact ? 'text-lg' : 'text-xl sm:text-2xl'
            }`}
          >
            {title || 'Untitled Credential'}
          </h3>

          <div className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-slate-600">
            <span className="text-slate-500">Issued to</span>
            <span className="font-semibold text-slate-900">{holderName || 'Recipient Name'}</span>
            {holderDid ? (
              <span className="font-mono text-xs text-slate-400 truncate max-w-full">
                {holderDid}
              </span>
            ) : null}
          </div>

          {summary ? (
            <p className="mt-3 text-sm text-slate-600 leading-relaxed max-w-[65ch]">{summary}</p>
          ) : null}
        </div>

        {/* Claims Grid */}
        {entries.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-4 py-4 border-t border-slate-200/80">
            {entries.map(([key, val]) => (
              <div key={key} className="min-w-0">
                <p className="text-xs text-slate-500 truncate">{key}</p>
                <p className="text-sm font-medium text-slate-900 mt-0.5 break-words">{val}</p>
              </div>
            ))}
          </div>
        )}

        {/* Footer: Issuer Signature Metadata + QR Code */}
        <div className="pt-5 mt-2 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-end justify-between gap-5">
          <div className="space-y-2 min-w-0 text-xs">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-600">
              <span className="font-medium text-slate-900">{issuerName || 'Authorized Signer'}</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="font-mono tabular-nums text-slate-500">
                Issued {issuedAt || '—'}
              </span>
              {expiresAt ? (
                <>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="font-mono tabular-nums text-slate-500">
                    Expires {expiresAt}
                  </span>
                </>
              ) : null}
            </div>

            <div className="space-y-1 font-mono text-[11px] text-slate-500">
              <p className="truncate">
                <span className="text-slate-400">ID </span>
                <span className="text-slate-700">{credentialId}</span>
              </p>
              <p className="truncate">
                <span className="text-slate-400">DID </span>
                <span className="text-slate-600">{issuerDid}</span>
              </p>
              {canonicalDigest ? (
                <p className="truncate">
                  <span className="text-slate-400">SHA-256 </span>
                  <span className="text-slate-600">
                    {canonicalDigest.slice(0, 24)}…{canonicalDigest.slice(-8)}
                  </span>
                </p>
              ) : (
                <p className="text-slate-400">Digest & ECDSA P-256 signature computed upon issuance</p>
              )}
            </div>
          </div>

          <div className="shrink-0 flex flex-col items-start sm:items-end gap-1.5">
            <div className="p-2 bg-white border border-slate-200 rounded-lg">
              <QRCodeSVG
                value={verifyUrl}
                size={compact ? 64 : 76}
                level="M"
                bgColor="#FFFFFF"
                fgColor="#0F172A"
              />
            </div>
            <span className="text-[11px] text-slate-400">Scan to verify</span>
          </div>
        </div>
      </div>
    </article>
  );
}
