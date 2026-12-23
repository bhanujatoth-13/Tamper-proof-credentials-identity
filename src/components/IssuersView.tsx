'use client';

import React, { useRef, useState } from 'react';
import {
  KeyRound,
  Plus,
  Copy,
  Check,
  Download,
  Upload,
  ShieldCheck,
  RotateCcw,
  AlertCircle,
} from 'lucide-react';
import { SCHEMA_LIMITS, type IssuerIdentity, type StoredIssuerKeyBackup } from '../types';
import {
  buildKeyBackup,
  downloadJsonFile,
  hasPrivateKeyLocal,
  loadPrivateKeyLocal,
  savePrivateKeyLocal,
  verifyKeyMatchesPublic,
} from '../lib/crypto';
import { createIssuerIdentity, formatFirestoreDate, rotateIssuerKey } from '../lib/registry';

interface IssuersViewProps {
  ownerId: string;
  issuers: IssuerIdentity[];
  loading: boolean;
  onIssuersChanged: () => Promise<void>;
}

export function IssuersView({
  ownerId,
  issuers,
  loading,
  onIssuersChanged,
}: IssuersViewProps) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [organization, setOrganization] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [rotatingId, setRotatingId] = useState<string | null>(null);
  const [confirmRotateId, setConfirmRotateId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [importTargetIssuer, setImportTargetIssuer] = useState<IssuerIdentity | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setCreating(true);
    try {
      const created = await createIssuerIdentity(ownerId, {
        displayName,
        organization,
        roleTitle,
      });
      setDisplayName('');
      setOrganization('');
      setRoleTitle('');
      setShowCreateForm(false);
      setNotice(`Created ${created.did}. Private signing key saved locally in this browser.`);
      await onIssuersChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create issuer identity.');
    } finally {
      setCreating(false);
    }
  }

  function handleCopy(value: string, key: string) {
    void navigator.clipboard.writeText(value).catch(() => {});
    setCopiedId(key);
    setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1800);
  }

  function handleExportDidDoc(issuer: IssuerIdentity) {
    downloadJsonFile(`${issuer.issuerId}.did.json`, {
      '@context': ['https://www.w3.org/ns/did/v1'],
      id: issuer.did,
      controller: issuer.organization,
      name: issuer.displayName,
      verificationMethod: [
        {
          id: `${issuer.did}#key-1`,
          type: 'JsonWebKey2020',
          controller: issuer.did,
          publicKeyJwk: {
            kty: 'EC',
            crv: 'P-256',
            x: issuer.publicKeyX,
            y: issuer.publicKeyY,
          },
        },
      ],
      authentication: [`${issuer.did}#key-1`],
      assertionMethod: [`${issuer.did}#key-1`],
      status: issuer.status,
    });
  }

  function handleExportPrivateBackup(issuer: IssuerIdentity) {
    const priv = loadPrivateKeyLocal(issuer.issuerId);
    if (!priv) {
      setError('Private key is not stored in this browser. Import a backup file to restore signing.');
      return;
    }
    const backup = buildKeyBackup(issuer, priv);
    downloadJsonFile(`${issuer.issuerId}.private-key-backup.json`, backup);
    setNotice(`Exported private key backup for ${issuer.displayName}. Store it securely offline.`);
  }

  function triggerImportKey(issuer: IssuerIdentity) {
    setError(null);
    setNotice(null);
    setImportTargetIssuer(issuer);
    importInputRef.current?.click();
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !importTargetIssuer) return;

    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as StoredIssuerKeyBackup;
      if (!parsed.privateKeyJwk) {
        throw new Error('Selected file does not contain a Signet private key JWK.');
      }
      const matches = await verifyKeyMatchesPublic(
        parsed.privateKeyJwk,
        importTargetIssuer.publicKeyX,
        importTargetIssuer.publicKeyY
      );
      if (!matches) {
        throw new Error('Imported private key does not match this issuer public key.');
      }
      savePrivateKeyLocal(importTargetIssuer.issuerId, parsed.privateKeyJwk);
      setNotice(`Restored signing key custody for ${importTargetIssuer.displayName}.`);
      await onIssuersChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to import key backup.');
    } finally {
      setImportTargetIssuer(null);
    }
  }

  async function handleRotate(issuerId: string) {
    setError(null);
    setNotice(null);
    setRotatingId(issuerId);
    try {
      await rotateIssuerKey(issuerId);
      setConfirmRotateId(null);
      setNotice('Issuer key retired. Previously signed credentials remain verifiable, but no new credentials can use this key.');
      await onIssuersChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rotate issuer key.');
    } finally {
      setRotatingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleImportFile}
      />

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Issuer Keys & Identity
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage ECDSA P-256 Decentralized Identifiers. Private keys remain strictly inside your
            local browser storage.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          New Issuer DID
        </button>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3.5 text-sm text-[#B91C1C] bg-red-50/70 border border-red-200 rounded-lg"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div className="flex items-start gap-2.5 p-3.5 text-sm text-[#15803D] bg-emerald-50/70 border border-emerald-200 rounded-lg">
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      ) : null}

      {/* Create New Issuer Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreate}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Mint ECDSA P-256 Issuer Identity
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Generates a fresh asymmetric keypair using Web Crypto API and publishes the DID
                document to the registry.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Cancel
            </button>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Authority / Signer Name
              </label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.displayNameMax}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Office of the Registrar"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Organization
              </label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.organizationMax}
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="Northbridge Institute"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Role or Department (optional)
              </label>
              <input
                type="text"
                maxLength={SCHEMA_LIMITS.roleTitleMax}
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                placeholder="Academic Records"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer disabled:opacity-60"
            >
              {creating ? 'Generating Keypair…' : 'Generate Key & Publish DID'}
            </button>
          </div>
        </form>
      )}

      {/* Issuers List */}
      {loading ? (
        <div className="space-y-4">
          {[0, 1].map((i) => (
            <div key={i} className="h-36 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : issuers.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-14 text-center">
          <KeyRound className="w-7 h-7 text-slate-400 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-900">No issuer identities registered</p>
          <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
            Create an issuer DID to generate a real ECDSA P-256 signing keypair and start issuing
            tamper-proof credentials.
          </p>
          <button
            type="button"
            onClick={() => setShowCreateForm(true)}
            className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Create First Issuer DID
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {issuers.map((issuer) => {
            const hasKey = hasPrivateKeyLocal(issuer.issuerId);
            const isRotated = issuer.status === 'rotated';
            return (
              <div
                key={issuer.issuerId}
                className="bg-white border border-slate-200 rounded-xl p-6"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <h3 className="text-base font-semibold text-slate-900">
                        {issuer.displayName}
                      </h3>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="text-sm text-slate-600">{issuer.organization}</span>
                      {issuer.roleTitle ? (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="text-xs text-slate-500">{issuer.roleTitle}</span>
                        </>
                      ) : null}
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                      {isRotated ? (
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#B45309]">
                          <RotateCcw className="w-3.5 h-3.5" />
                          Rotated (Retired)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#15803D]">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Active Key
                        </span>
                      )}
                      <span className="text-slate-400">·</span>
                      <span className={hasKey ? 'text-slate-700 font-medium' : 'text-[#B45309] font-medium'}>
                        {hasKey ? 'Private key in local browser' : 'Private key missing on this device'}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono tabular-nums text-slate-500">
                        Registered {formatFirestoreDate(issuer.createdAt)}
                      </span>
                    </div>

                    <div className="mt-4 space-y-1.5 font-mono text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-slate-400 w-24 shrink-0">DID</span>
                        <span className="text-slate-800 truncate">{issuer.did}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(issuer.did, `did-${issuer.issuerId}`)}
                          className="text-slate-400 hover:text-slate-800 transition-colors cursor-pointer shrink-0"
                          title="Copy DID"
                        >
                          {copiedId === `did-${issuer.issuerId}` ? (
                            <Check className="w-3.5 h-3.5 text-[#15803D]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-slate-400 w-24 shrink-0">Fingerprint</span>
                        <span className="text-slate-600 truncate">{issuer.keyFingerprint}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(issuer.keyFingerprint, `fp-${issuer.issuerId}`)}
                          className="text-slate-400 hover:text-slate-800 transition-colors cursor-pointer shrink-0"
                          title="Copy key fingerprint"
                        >
                          {copiedId === `fp-${issuer.issuerId}` ? (
                            <Check className="w-3.5 h-3.5 text-[#15803D]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-slate-400 w-24 shrink-0">Public JWK</span>
                        <span className="text-slate-500 truncate">
                          EC / P-256 · x={issuer.publicKeyX.slice(0, 14)}… y={issuer.publicKeyY.slice(0, 14)}…
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleExportDidDoc(issuer)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-slate-500" />
                      DID Document
                    </button>

                    {hasKey ? (
                      <button
                        type="button"
                        onClick={() => handleExportPrivateBackup(issuer)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-slate-500" />
                        Backup Key
                      </button>
                    ) : !isRotated ? (
                      <button
                        type="button"
                        onClick={() => triggerImportKey(issuer)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1D4ED8] bg-white border border-[#1D4ED8]/30 rounded-lg hover:bg-blue-50 whitespace-nowrap cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Import Key
                      </button>
                    ) : null}

                    {!isRotated && confirmRotateId !== issuer.issuerId && (
                      <button
                        type="button"
                        onClick={() => setConfirmRotateId(issuer.issuerId)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#B45309] bg-white border border-slate-200 rounded-lg hover:bg-amber-50 whitespace-nowrap cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Rotate Key
                      </button>
                    )}

                    {confirmRotateId === issuer.issuerId && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleRotate(issuer.issuerId)}
                          disabled={rotatingId === issuer.issuerId}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-[#B45309] rounded-lg hover:bg-amber-700 whitespace-nowrap cursor-pointer disabled:opacity-60"
                        >
                          {rotatingId === issuer.issuerId ? 'Retiring…' : 'Confirm Retire'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRotateId(null)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
