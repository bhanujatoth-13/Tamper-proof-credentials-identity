'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Search,
  Upload,
  ShieldCheck,
  ShieldAlert,
  ShieldOff,
  CheckCircle2,
  XCircle,
  RotateCcw,
  FileCheck2,
  ArrowLeft,
  ExternalLink,
  HardDrive,
} from 'lucide-react';
import type { SignedCredentialEnvelope, VerificationResult } from '../types';
import {
  createInteractiveSampleEnvelope,
  recordToEnvelope,
  verifyCredentialEnvelope,
} from '../lib/crypto';
import { getCredentialById, getIssuerById, getRevocationById } from '../lib/registry';
import { fetchCredentialFromIpfs } from '../lib/ipfs';
import {
  getNetworkConfig,
  getSavedContractAddress,
  verifyAnchorOnAmoy,
  verifyHashOnContract,
  type ContractVerifyResult,
  type OnChainVerifyResult,
} from '../lib/polygon';
import { CertificateCard } from './CertificateCard';

interface VerifyViewProps {
  initialEnvelope?: SignedCredentialEnvelope | null;
  initialCredentialId?: string | null;
  initialChainTxHash?: string | null;
  initialChainId?: string | null;
  initialIpfsCid?: string | null;
  onBack?: () => void;
  standalone?: boolean;
}

export function VerifyView({
  initialEnvelope,
  initialCredentialId,
  initialChainTxHash,
  initialChainId,
  initialIpfsCid,
  onBack,
  standalone = false,
}: VerifyViewProps) {
  const [lookupInput, setLookupInput] = useState(initialCredentialId || initialIpfsCid || '');
  const [jsonText, setJsonText] = useState('');
  const [originalJson, setOriginalJson] = useState('');
  const [sourceLabel, setSourceLabel] = useState<string>('');
  const [parsedEnvelope, setParsedEnvelope] = useState<SignedCredentialEnvelope | null>(null);
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [chainResult, setChainResult] = useState<OnChainVerifyResult | null>(null);
  const [contractResult, setContractResult] = useState<ContractVerifyResult | null>(null);
  const [chainTxHash, setChainTxHash] = useState<string>(initialChainTxHash || '');
  const [chainId, setChainId] = useState<string>(initialChainId || '');
  const [ipfsCid, setIpfsCid] = useState<string>(initialIpfsCid || '');
  const [checking, setChecking] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [checkRegistry, setCheckRegistry] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const anchorStateRef = useRef({ txHash: initialChainTxHash || '', chainId: initialChainId || '', cid: initialIpfsCid || '' });
  const lastInitialEnvRef = useRef<SignedCredentialEnvelope | null>(null);
  const lastInitialIdRef = useRef<string | null>(null);

  useEffect(() => {
    anchorStateRef.current = { txHash: chainTxHash, chainId, cid: ipfsCid };
  }, [chainTxHash, chainId, ipfsCid]);

  const runVerification = useCallback(
    async (
      rawJson: string,
      shouldCheckRegistry: boolean,
      anchorOverride?: { txHash?: string; chainId?: string; cid?: string }
    ) => {
      setLookupError(null);
      if (!rawJson.trim()) {
        setParsedEnvelope(null);
        setResult(null);
        setChainResult(null);
        setContractResult(null);
        return;
      }

      let envelope: SignedCredentialEnvelope;
      try {
        envelope = JSON.parse(rawJson) as SignedCredentialEnvelope;
      } catch {
        setParsedEnvelope(null);
        setChainResult(null);
        setContractResult(null);
        setResult({
          overallValid: false,
          digestMatches: false,
          signatureValid: false,
          keyFingerprintMatches: false,
          issuerBoundInRegistry: null,
          issuerKeyActive: null,
          revoked: false,
          revocationReason: '',
          expired: false,
          computedDigest: '',
          claimedDigest: '',
          computedFingerprint: '',
          canonicalJson: '',
          errorMessage: 'Malformed JSON — unable to parse credential envelope.',
        });
        return;
      }

      setParsedEnvelope(envelope);
      setChecking(true);

      try {
        let registryState:
          | {
              issuerExists: boolean;
              issuerKeyMatches: boolean;
              issuerStatus: 'active' | 'rotated' | null;
              revoked: boolean;
              revocationReason: string;
            }
          | undefined;

        let activeTxHash = anchorOverride?.txHash ?? anchorStateRef.current.txHash;
        let activeChainId = anchorOverride?.chainId ?? anchorStateRef.current.chainId;
        let activeCid = anchorOverride?.cid ?? anchorStateRef.current.cid;

        if (shouldCheckRegistry && envelope?.credential?.issuerId && envelope?.credential?.credentialId) {
          const [issuer, revocation, liveRecord] = await Promise.all([
            getIssuerById(envelope.credential.issuerId).catch(() => null),
            getRevocationById(envelope.credential.credentialId).catch(() => null),
            getCredentialById(envelope.credential.credentialId).catch(() => null),
          ]);

          if (liveRecord?.chainTxHash && !activeTxHash) {
            activeTxHash = liveRecord.chainTxHash;
            setChainTxHash(liveRecord.chainTxHash);
          }
          if (liveRecord?.chainId && !activeChainId) {
            activeChainId = liveRecord.chainId;
            setChainId(liveRecord.chainId);
          }
          if (liveRecord?.ipfsCid && !activeCid) {
            activeCid = liveRecord.ipfsCid;
            setIpfsCid(liveRecord.ipfsCid);
          }

          if (issuer) {
            const matches =
              issuer.did === envelope.credential.issuerDid &&
              issuer.publicKeyX === envelope.proof?.publicKeyJwk?.x &&
              issuer.publicKeyY === envelope.proof?.publicKeyJwk?.y &&
              issuer.keyFingerprint === envelope.proof?.keyFingerprint;

            registryState = {
              issuerExists: true,
              issuerKeyMatches: matches,
              issuerStatus: issuer.status,
              revoked: Boolean(revocation),
              revocationReason: revocation?.reason || '',
            };
          } else if (revocation) {
            registryState = {
              issuerExists: false,
              issuerKeyMatches: false,
              issuerStatus: null,
              revoked: true,
              revocationReason: revocation.reason,
            };
          }
        }

        const verified = await verifyCredentialEnvelope(envelope, registryState);
        setResult(verified);

        const targetNet = getNetworkConfig(activeChainId || undefined);

        if (activeTxHash && verified.computedDigest) {
          const onChain = await verifyAnchorOnAmoy(
            activeTxHash,
            verified.computedDigest,
            activeCid || undefined,
            targetNet.key
          );
          setChainResult(onChain);
        } else {
          setChainResult(null);
        }

        const savedContract = getSavedContractAddress(targetNet.key);
        if (savedContract && verified.computedDigest) {
          const cRes = await verifyHashOnContract(
            savedContract,
            verified.computedDigest,
            targetNet.key
          );
          setContractResult(cRes);
        } else {
          setContractResult(null);
        }
      } finally {
        setChecking(false);
      }
    },
    []
  );

  // Load initial envelope from Vault dossier
  useEffect(() => {
    if (initialEnvelope && lastInitialEnvRef.current !== initialEnvelope) {
      lastInitialEnvRef.current = initialEnvelope;
      const formatted = JSON.stringify(initialEnvelope, null, 2);
      setJsonText(formatted);
      setOriginalJson(formatted);
      setSourceLabel('Loaded from Vault');
      setChainTxHash(initialChainTxHash || '');
      setChainId(initialChainId || '');
      setIpfsCid(initialIpfsCid || '');
      setCheckRegistry(true);
      void runVerification(formatted, true, {
        txHash: initialChainTxHash || '',
        chainId: initialChainId || '',
        cid: initialIpfsCid || '',
      });
    }
  }, [initialEnvelope, initialChainTxHash, initialChainId, initialIpfsCid, runVerification]);

  // Unified lookup: supports Credential ID (SGN-...) OR IPFS CID (bafk.../Qm...)
  const performLookup = useCallback(
    async (valueToFind: string) => {
      const trimmed = valueToFind.trim().replace(/^ipfs:\/\//, '');
      if (!trimmed) return;
      setLookupError(null);
      setChecking(true);

      const looksLikeCid = /^(Qm[1-9A-HJ-NP-Za-km-z]{40,}|baf[a-z2-7]{40,})$/i.test(trimmed);

      try {
        if (looksLikeCid) {
          const ipfsRes = await fetchCredentialFromIpfs(trimmed);
          const formatted = JSON.stringify(ipfsRes.envelope, null, 2);
          setJsonText(formatted);
          setOriginalJson(formatted);
          setIpfsCid(ipfsRes.cid);
          setSourceLabel(`Loaded from IPFS (${ipfsRes.cid.slice(0, 12)}…)`);
          setCheckRegistry(true);
          await runVerification(formatted, true, { cid: ipfsRes.cid });
          return;
        }

        const record = await getCredentialById(trimmed);
        if (!record) {
          setLookupError(`No credential found with ID "${trimmed}" in the registry.`);
          setChecking(false);
          return;
        }
        const env = recordToEnvelope(record);
        const formatted = JSON.stringify(env, null, 2);
        setJsonText(formatted);
        setOriginalJson(formatted);
        setChainTxHash(record.chainTxHash || '');
        setChainId(record.chainId || '');
        setIpfsCid(record.ipfsCid || '');
        setSourceLabel('Live Registry Record');
        setCheckRegistry(true);
        await runVerification(formatted, true, {
          txHash: record.chainTxHash || '',
          chainId: record.chainId || '',
          cid: record.ipfsCid || '',
        });
      } catch (err) {
        setLookupError(err instanceof Error ? err.message : 'Unable to look up credential.');
        setChecking(false);
      }
    },
    [runVerification]
  );

  useEffect(() => {
    if (initialCredentialId && !initialEnvelope && lastInitialIdRef.current !== initialCredentialId) {
      lastInitialIdRef.current = initialCredentialId;
      void performLookup(initialCredentialId);
    }
  }, [initialCredentialId, initialEnvelope, performLookup]);

  async function handleLoadSample() {
    setLookupError(null);
    setChainTxHash('');
    setChainId('');
    setIpfsCid('');
    setChainResult(null);
    setContractResult(null);
    const sample = await createInteractiveSampleEnvelope();
    const formatted = JSON.stringify(sample, null, 2);
    setJsonText(formatted);
    setOriginalJson(formatted);
    setSourceLabel('Interactive Local ECDSA Sample');
    setCheckRegistry(false);
    await runVerification(formatted, false, { txHash: '', chainId: '', cid: '' });
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    file
      .text()
      .then((text) => {
        setChainTxHash('');
        setChainId('');
        setIpfsCid('');
        setChainResult(null);
        setContractResult(null);
        setJsonText(text);
        setOriginalJson(text);
        setSourceLabel(`Uploaded: ${file.name}`);
        setCheckRegistry(true);
        void runVerification(text, true, { txHash: '', chainId: '', cid: '' });
      })
      .catch(() => {
        setLookupError('Unable to read the selected file.');
      });
  }

  function handleTamperOneField() {
    if (!parsedEnvelope) return;
    const clone = JSON.parse(jsonText) as SignedCredentialEnvelope;
    const claimKeys = Object.keys(clone.credential.claims || {});
    if (claimKeys.length > 0) {
      const k = claimKeys[0];
      clone.credential.claims[k] = `${clone.credential.claims[k]} (Altered)`;
    } else {
      clone.credential.holderName = `${clone.credential.holderName} Jr.`;
    }
    const tampered = JSON.stringify(clone, null, 2);
    setJsonText(tampered);
    void runVerification(tampered, checkRegistry);
  }

  function handleRestoreOriginal() {
    if (!originalJson) return;
    setJsonText(originalJson);
    void runVerification(originalJson, checkRegistry);
  }

  const isModified = Boolean(originalJson && jsonText !== originalJson);

  return (
    <div className={standalone ? 'min-h-screen bg-[#F6F7F9]' : ''}>
      {standalone && (
        <header className="sticky top-0 z-30 bg-[#F6F7F9]/90 backdrop-blur-md border-b border-slate-200/80">
          <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
            <button
              type="button"
              onClick={onBack}
              className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Signet
            </button>
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
          </div>
        </header>
      )}

      <div className={standalone ? 'max-w-[1200px] mx-auto px-6 py-10 space-y-6' : 'space-y-6'}>
        <input
          ref={fileRef}
          type="file"
          accept=".json,.vc.json,application/json"
          className="hidden"
          onChange={handleFileChange}
        />

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Verify & Tamper Lab
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Validate any Signet credential’s SHA-256 digest, ECDSA P-256 signature, issuer DID
              binding, and live revocation status.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1D4ED8] bg-white border border-[#1D4ED8]/30 rounded-lg hover:bg-blue-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              Load Signed Sample
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-slate-500" />
              Upload .vc.json
            </button>
          </div>
        </div>

        {/* Registry & IPFS Lookup Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void performLookup(lookupInput);
          }}
          className="flex flex-col sm:flex-row gap-2.5 bg-white border border-slate-200 rounded-xl p-3"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="Look up Credential ID (SGN-2026-...) or IPFS CID (bafk.../Qm...)"
              className="w-full pl-9 pr-3 py-2 text-sm font-mono bg-transparent focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={checking || !lookupInput.trim()}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            Lookup & Verify
          </button>
        </form>

        {lookupError ? (
          <p className="text-sm text-[#B91C1C]" role="alert">
            {lookupError}
          </p>
        ) : null}

        {/* Verdict Banner when result exists */}
        {result && (
          <div
            className={`border rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              result.overallValid
                ? 'bg-emerald-50/70 border-emerald-200'
                : result.revoked
                  ? 'bg-red-50/70 border-red-200'
                  : 'bg-red-50/70 border-red-200'
            }`}
          >
            <div className="flex items-start gap-3">
              {result.overallValid ? (
                <ShieldCheck className="w-6 h-6 text-[#15803D] shrink-0 mt-0.5" />
              ) : result.revoked ? (
                <ShieldOff className="w-6 h-6 text-[#B91C1C] shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="w-6 h-6 text-[#B91C1C] shrink-0 mt-0.5" />
              )}
              <div>
                <h2
                  className={`text-base font-semibold ${
                    result.overallValid ? 'text-[#15803D]' : 'text-[#B91C1C]'
                  }`}
                >
                  {result.overallValid
                    ? 'Authentic — Cryptographic Proof Valid'
                    : result.revoked
                      ? 'Revoked — No Longer Valid'
                      : result.expired
                        ? 'Expired — Credential Validity Ended'
                        : 'Tampered — Signature Verification Failed'}
                </h2>
                <p className="mt-0.5 text-sm text-slate-700">
                  {result.errorMessage
                    ? result.errorMessage
                    : result.overallValid
                      ? 'Every character matches the signed canonical SHA-256 digest and ECDSA P-256 public key.'
                      : result.revoked
                        ? `Reason recorded in ledger: ${result.revocationReason}`
                        : !result.digestMatches || !result.signatureValid
                          ? 'One or more fields were altered after signing. The recomputed SHA-256 digest no longer matches the signature.'
                          : result.expired
                            ? 'The cryptographic signature is intact, but the expiration date has passed.'
                            : 'Issuer public key does not match the registered DID document.'}
                </p>
              </div>
            </div>

            {originalJson && (
              <div className="flex items-center gap-2 shrink-0">
                {!isModified ? (
                  <button
                    type="button"
                    onClick={handleTamperOneField}
                    className="px-3.5 py-2 text-xs font-medium text-[#B91C1C] bg-white border border-red-200 rounded-lg hover:bg-red-50 whitespace-nowrap cursor-pointer"
                  >
                    Simulate Tamper
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleRestoreOriginal}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restore Original
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Two-Column Verification Workspace */}
        <div className="grid xl:grid-cols-12 gap-8 items-start">
          {/* Left: Editable JSON Envelope (Tamper Lab) */}
          <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900">Credential Envelope JSON</p>
                {sourceLabel ? (
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">{sourceLabel}</p>
                ) : null}
              </div>
              {isModified ? (
                <span className="text-xs font-medium text-[#B91C1C] shrink-0">Modified locally</span>
              ) : null}
            </div>

            <textarea
              spellCheck={false}
              value={jsonText}
              onChange={(e) => {
                setJsonText(e.target.value);
                void runVerification(e.target.value, checkRegistry);
              }}
              placeholder="Paste a Signet Verifiable Credential JSON envelope here, upload a .vc.json file, or click Load Signed Sample above."
              className="w-full h-[380px] p-4 font-mono text-xs leading-relaxed text-slate-800 bg-slate-50/50 focus:outline-none focus:bg-white resize-y"
            />
          </div>

          {/* Right: 4-Point Cryptographic Checklist + Certificate Card */}
          <div className="xl:col-span-6 space-y-6">
            {result ? (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <h3 className="text-sm font-semibold text-slate-900">Verification Checks</h3>

                <ul className="divide-y divide-slate-100 text-sm">
                  <li className="py-3 flex items-start justify-between gap-4">
                    <div>
                      <p className="font-medium text-slate-900">Canonical SHA-256 Digest</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Recomputed hash matches the signed proof digest
                      </p>
                    </div>
                    {result.digestMatches ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                        Match
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B91C1C] shrink-0">
                        <XCircle className="w-4 h-4" />
                        Mismatch
                      </span>
                    )}
                  </li>

                  <li className="py-3 flex items-start justify-between gap-4">
                    <div>
                      <p className="font-medium text-slate-900">ECDSA P-256 Signature</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Verified mathematically against embedded public key
                      </p>
                    </div>
                    {result.signatureValid ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                        Valid
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B91C1C] shrink-0">
                        <XCircle className="w-4 h-4" />
                        Invalid
                      </span>
                    )}
                  </li>

                  <li className="py-3 flex items-start justify-between gap-4">
                    <div>
                      <p className="font-medium text-slate-900">Issuer Key Fingerprint</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {result.issuerBoundInRegistry === true
                          ? 'Bound to registered DID document in Signet registry'
                          : result.issuerBoundInRegistry === false
                            ? 'Public key does not match registered DID document'
                            : 'Public key self-consistent (local sample, not registered)'}
                      </p>
                    </div>
                    {result.keyFingerprintMatches && result.issuerBoundInRegistry !== false ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                        Verified
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B91C1C] shrink-0">
                        <XCircle className="w-4 h-4" />
                        Failed
                      </span>
                    )}
                  </li>

                  <li className="py-3 flex items-start justify-between gap-4">
                    <div>
                      <p className="font-medium text-slate-900">Revocation & Expiration</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {result.revoked
                          ? 'Credential appears on the immutable revocation ledger'
                          : result.expired
                            ? 'Expiration date has passed'
                            : 'Not revoked and within validity window'}
                      </p>
                    </div>
                    {!result.revoked && !result.expired ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                        Active
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B91C1C] shrink-0">
                        <XCircle className="w-4 h-4" />
                        {result.revoked ? 'Revoked' : 'Expired'}
                      </span>
                    )}
                  </li>

                  {contractResult && (
                    <li className="py-3 flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900">
                          SignetRegistry.sol ({contractResult.networkName})
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 break-all">
                          {contractResult.exists
                            ? `Issuer ${contractResult.issuer?.slice(0, 8)}…${contractResult.issuer?.slice(-6)} · ${
                                contractResult.timestamp
                                  ? new Date(contractResult.timestamp * 1000).toLocaleString()
                                  : 'Recorded'
                              }`
                            : contractResult.error || 'Hash not registered on this contract yet'}
                        </p>
                        {contractResult.ipfsCid ? (
                          <a
                            href={`https://gateway.pinata.cloud/ipfs/${encodeURIComponent(contractResult.ipfsCid)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 mr-3 inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
                          >
                            CID {contractResult.ipfsCid.slice(0, 10)}…
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : null}
                        <a
                          href={contractResult.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
                        >
                          View Contract on {contractResult.explorerName}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                      {contractResult.exists ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] shrink-0">
                          <CheckCircle2 className="w-4 h-4" />
                          Verified
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 shrink-0">
                          Not Found
                        </span>
                      )}
                    </li>
                  )}

                  {chainResult && (
                    <li className="py-3 flex items-start justify-between gap-4">
                      <div>
                        <p className="font-medium text-slate-900">
                          {chainResult.networkName} On-Chain Proof
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {chainResult.found && chainResult.confirmed && chainResult.decoded && chainResult.digestMatches
                            ? `Confirmed in block #${chainResult.blockNumber ?? '—'} on ${chainResult.networkName}`
                            : chainResult.found && !chainResult.decoded
                              ? `Transaction confirmed on ${chainResult.networkName} (smart contract / non-calldata record)`
                              : chainResult.error || 'On-chain calldata digest mismatch'}
                        </p>
                        <a
                          href={chainResult.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
                        >
                          View on {chainResult.explorerName}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                      {chainResult.confirmed && chainResult.decoded && chainResult.digestMatches ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] shrink-0">
                          <CheckCircle2 className="w-4 h-4" />
                          Anchored
                        </span>
                      ) : chainResult.confirmed && !chainResult.decoded ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 shrink-0">
                          Confirmed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B91C1C] shrink-0">
                          <XCircle className="w-4 h-4" />
                          Mismatch
                        </span>
                      )}
                    </li>
                  )}

                  {ipfsCid && (
                    <li className="py-3 flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900">IPFS Content Address</p>
                        <p className="font-mono text-[11px] text-slate-500 mt-0.5 truncate">
                          {ipfsCid}
                        </p>
                        <a
                          href={`https://gateway.pinata.cloud/ipfs/${encodeURIComponent(ipfsCid)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
                        >
                          Open on IPFS Gateway
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 shrink-0">
                        <HardDrive className="w-4 h-4 text-slate-500" />
                        Pinned
                      </span>
                    </li>
                  )}
                </ul>

                {/* Side-by-side digest comparison */}
                {result.computedDigest && (
                  <div className="pt-3 border-t border-slate-200 space-y-2 font-mono text-[11px]">
                    <div>
                      <p className="text-slate-400 font-sans mb-0.5">Signed Digest (Proof)</p>
                      <p className="text-slate-700 break-all">{result.claimedDigest || '—'}</p>
                    </div>
                    <div>
                      <p className="text-slate-400 font-sans mb-0.5">Recomputed SHA-256 Digest</p>
                      <p
                        className={`break-all ${
                          result.digestMatches ? 'text-[#15803D]' : 'text-[#B91C1C] font-medium'
                        }`}
                      >
                        {result.computedDigest}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
                <ShieldCheck className="w-7 h-7 text-slate-400 mx-auto mb-3" />
                <p className="text-sm font-medium text-slate-900">Ready to verify</p>
                <p className="mt-1 text-sm text-slate-500 max-w-sm mx-auto">
                  Paste a credential JSON, enter an ID above, or load a live ECDSA-signed sample to
                  inspect cryptographic proof and test tamper detection.
                </p>
              </div>
            )}

            {parsedEnvelope?.credential && (
              <CertificateCard
                compact
                credentialId={parsedEnvelope.credential.credentialId}
                schemaType={parsedEnvelope.credential.schemaType}
                title={parsedEnvelope.credential.title}
                issuerName={parsedEnvelope.credential.issuerName}
                issuerOrg={parsedEnvelope.credential.issuerOrg}
                issuerDid={parsedEnvelope.credential.issuerDid}
                holderName={parsedEnvelope.credential.holderName}
                holderDid={parsedEnvelope.credential.holderDid}
                summary={parsedEnvelope.credential.summary}
                claims={parsedEnvelope.credential.claims || {}}
                issuedAt={parsedEnvelope.credential.issuedAt}
                expiresAt={parsedEnvelope.credential.expiresAt}
                status={result?.revoked ? 'revoked' : 'active'}
                canonicalDigest={parsedEnvelope.proof?.canonicalDigest}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
