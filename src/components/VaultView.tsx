'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useConnectModal } from '@rainbow-me/rainbowkit';
import { useAccount } from 'wagmi';
import {
  Search,
  ShieldCheck,
  ShieldOff,
  Clock,
  X,
  Download,
  Copy,
  Check,
  FileSearch,
  AlertCircle,
  HardDrive,
  Link2,
  ExternalLink,
  Upload,
} from 'lucide-react';
import { SCHEMA_LABELS, SCHEMA_LIMITS, type CredentialRecord } from '../types';
import { downloadJsonFile, recordToEnvelope } from '../lib/crypto';
import {
  revokeCredentialAtomically,
  saveCredentialChainAnchor,
  saveCredentialIpfsCid,
} from '../lib/registry';
import { pinCredentialToIpfs, pinFileToIpfs } from '../lib/ipfs';
import {
  EVM_NETWORKS,
  anchorCredentialOnAmoy,
  anchorHashOnContract,
  anchorRevocationOnAmoy,
  getExplorerTxUrl,
  getNetworkConfig,
  getSavedContractAddress,
  getSelectedNetworkKey,
  type Eip1193Provider,
  type NetworkKey,
  type WalletSession,
} from '../lib/polygon';
import { CertificateCard } from './CertificateCard';

interface VaultViewProps {
  ownerId: string;
  credentials: CredentialRecord[];
  loading: boolean;
  selected: CredentialRecord | null;
  wallet: WalletSession | null;
  onSelect: (cred: CredentialRecord | null) => void;
  onOpenInVerifier: (cred: CredentialRecord) => void;
  onChanged: () => Promise<void>;
}

type StatusFilter = 'all' | 'active' | 'revoked' | 'expired';

function isCredentialExpired(cred: CredentialRecord): boolean {
  if (!cred.expiresAt) return false;
  const parsed = Date.parse(cred.expiresAt);
  return !Number.isNaN(parsed) && parsed < Date.now();
}

export function VaultView({
  ownerId,
  credentials,
  loading,
  selected,
  wallet,
  onSelect,
  onOpenInVerifier,
  onChanged,
}: VaultViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showRevokeForm, setShowRevokeForm] = useState(false);
  const [revokeReason, setRevokeReason] = useState('');
  const [anchorRevokeOnChain, setAnchorRevokeOnChain] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [pinningId, setPinningId] = useState<string | null>(null);
  const [anchoringId, setAnchoringId] = useState<string | null>(null);
  const certFileRef = useRef<HTMLInputElement>(null);
  const { connector, isConnected } = useAccount();
  const { openConnectModal } = useConnectModal();
  const [web3Message, setWeb3Message] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [selectedNetKey, setSelectedNetKey] = useState<NetworkKey>('amoy');

  useEffect(() => {
    setSelectedNetKey(getSelectedNetworkKey());
  }, []);

  const activeNet = EVM_NETWORKS[selectedNetKey];
  const selectedChainNet = selected?.chainId ? getNetworkConfig(selected.chainId) : activeNet;

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return credentials
      .filter((cred) => {
        if (statusFilter === 'active') return cred.status === 'active' && !isCredentialExpired(cred);
        if (statusFilter === 'revoked') return cred.status === 'revoked';
        if (statusFilter === 'expired') return cred.status === 'active' && isCredentialExpired(cred);
        return true;
      })
      .filter((cred) => {
        if (!q) return true;
        return (
          cred.title.toLowerCase().includes(q) ||
          cred.holderName.toLowerCase().includes(q) ||
          cred.credentialId.toLowerCase().includes(q) ||
          cred.issuerDid.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.issuedAt || '').localeCompare(a.issuedAt || ''));
  }, [credentials, searchQuery, statusFilter]);

  function handleCopy(value: string, key: string) {
    void navigator.clipboard.writeText(value).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  }

  function handleDownload(cred: CredentialRecord) {
    downloadJsonFile(`${cred.credentialId}.vc.json`, recordToEnvelope(cred));
  }

  async function handlePinIpfs(cred: CredentialRecord) {
    setWeb3Message(null);
    setPinningId(cred.credentialId);
    try {
      const result = await pinCredentialToIpfs(recordToEnvelope(cred));
      await saveCredentialIpfsCid(cred.credentialId, result.cid);
      await onChanged();
      onSelect({ ...cred, ipfsCid: result.cid });
      setWeb3Message({ kind: 'ok', text: `Pinned to IPFS: ${result.cid}` });
    } catch (err) {
      setWeb3Message({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to pin credential to IPFS.',
      });
    } finally {
      setPinningId(null);
    }
  }

  async function handleUploadCertFile(cred: CredentialRecord, file: File) {
    setWeb3Message(null);
    setPinningId(cred.credentialId);
    try {
      const result = await pinFileToIpfs(file, cred.credentialId);
      await saveCredentialIpfsCid(cred.credentialId, result.cid);
      await onChanged();
      onSelect({ ...cred, ipfsCid: result.cid });
      setWeb3Message({
        kind: 'ok',
        text: `Uploaded ${result.fileName} to Pinata IPFS (${result.cid}). Now click Anchor to store the CID on-chain.`,
      });
    } catch (err) {
      setWeb3Message({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to upload certificate file to IPFS.',
      });
    } finally {
      setPinningId(null);
    }
  }

  async function handleAnchorOnChain(cred: CredentialRecord) {
    setWeb3Message(null);
    if (!isConnected) {
      openConnectModal?.();
      setWeb3Message({
        kind: 'err',
        text: 'Connect a wallet via RainbowKit first, then click Anchor again.',
      });
      return;
    }
    setAnchoringId(cred.credentialId);
    const targetKey = getSelectedNetworkKey();
    const targetNet = EVM_NETWORKS[targetKey];
    setSelectedNetKey(targetKey);
    try {
      const walletProvider = (await connector?.getProvider().catch(() => null)) as
        | Eip1193Provider
        | null;
      const contractAddress = getSavedContractAddress(targetKey);
      const txResult = contractAddress
        ? await anchorHashOnContract(
            contractAddress,
            cred.canonicalDigest,
            targetKey,
            walletProvider,
            cred.ipfsCid || ''
          )
        : await anchorCredentialOnAmoy(
            cred.credentialId,
            cred.canonicalDigest,
            cred.ipfsCid || '',
            targetKey,
            walletProvider
          );
      await saveCredentialChainAnchor(cred.credentialId, {
        txHash: txResult.txHash,
        chainId: txResult.chainId,
        walletAddress: txResult.walletAddress,
      });
      await onChanged();
      onSelect({
        ...cred,
        chainTxHash: txResult.txHash,
        chainId: String(txResult.chainId),
        anchorWallet: txResult.walletAddress,
      });
      setWeb3Message({
        kind: 'ok',
        text: contractAddress
          ? `Issued bytes32 hash on ${targetNet.shortName} SignetRegistry (${txResult.txHash.slice(0, 12)}…).`
          : `Anchored on ${targetNet.chainName} (${txResult.txHash.slice(0, 12)}…).`,
      });
    } catch (err) {
      setWeb3Message({
        kind: 'err',
        text: err instanceof Error ? err.message : `Unable to anchor credential on ${targetNet.shortName}.`,
      });
    } finally {
      setAnchoringId(null);
    }
  }

  async function handleRevoke() {
    if (!selected) return;
    setRevokeError(null);
    setRevoking(true);
    try {
      let revokeTxHash: string | undefined;
      if (anchorRevokeOnChain && selected.chainTxHash) {
        if (!isConnected) {
          openConnectModal?.();
          throw new Error('Connect a wallet via RainbowKit to record an on-chain revocation.');
        }
        const walletProvider = (await connector?.getProvider().catch(() => null)) as
          | Eip1193Provider
          | null;
        const tx = await anchorRevocationOnAmoy(
          selected.credentialId,
          selected.canonicalDigest,
          revokeReason,
          selected.chainId || selectedNetKey,
          walletProvider
        );
        revokeTxHash = tx.txHash;
      }

      await revokeCredentialAtomically(ownerId, selected, revokeReason, revokeTxHash);
      setShowRevokeForm(false);
      setRevokeReason('');
      setAnchorRevokeOnChain(false);
      await onChanged();
      onSelect({
        ...selected,
        status: 'revoked',
        revocationReason: revokeReason.trim(),
        ...(revokeTxHash ? { revokeTxHash } : {}),
      });
    } catch (err) {
      setRevokeError(err instanceof Error ? err.message : 'Unable to revoke credential.');
    } finally {
      setRevoking(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Credential Vault</h1>
        <p className="mt-1 text-sm text-slate-600">
          Inspect cryptographic proofs, pin envelopes to IPFS, anchor digests on Polygon Amoy or
          Ethereum Sepolia, or revoke credentials permanently.
        </p>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            placeholder="Search title, holder, ID, or DID…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'active', label: 'Active' },
              { id: 'expired', label: 'Expired' },
              { id: 'revoked', label: 'Revoked' },
            ] as Array<{ id: StatusFilter; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-11 bg-slate-100 rounded-md animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">No matching credentials</p>
            <p className="mt-1 text-sm text-slate-500">
              {credentials.length === 0
                ? 'Issue your first credential to populate this registry.'
                : 'Try adjusting your search term or status filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="px-6 py-3">Credential</th>
                  <th className="px-4 py-3">Holder</th>
                  <th className="px-4 py-3">Schema</th>
                  <th className="px-4 py-3">Anchors</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Issued</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((cred) => {
                  const expired = isCredentialExpired(cred);
                  const anchorLabels: string[] = [];
                  if (cred.ipfsCid) anchorLabels.push('IPFS');
                  if (cred.chainTxHash) {
                    anchorLabels.push(cred.chainId === '11155111' ? 'Sepolia' : 'Amoy');
                  }
                  return (
                    <tr
                      key={cred.credentialId}
                      onClick={() => {
                        setShowRevokeForm(false);
                        setRevokeError(null);
                        setWeb3Message(null);
                        onSelect(cred);
                      }}
                      className="hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <td className="px-6 py-3.5">
                        <p className="font-medium text-slate-900">{cred.title}</p>
                        <p className="font-mono text-xs text-slate-400 mt-0.5">
                          {cred.credentialId}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-slate-700">{cred.holderName}</td>
                      <td className="px-4 py-3.5 text-xs text-slate-500">
                        {SCHEMA_LABELS[cred.schemaType]}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-500 whitespace-nowrap">
                        {anchorLabels.length > 0 ? anchorLabels.join(' · ') : 'Off-chain'}
                      </td>
                      <td className="px-4 py-3.5">
                        {cred.status === 'revoked' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B91C1C]">
                            <ShieldOff className="w-3.5 h-3.5" />
                            Revoked
                          </span>
                        ) : expired ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B45309]">
                            <Clock className="w-3.5 h-3.5" />
                            Expired
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Valid
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                        {cred.issuedAt}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Credential Dossier Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
          onClick={() => onSelect(null)}
        >
          <div
            className="w-full max-w-3xl bg-[#F6F7F9] border border-slate-200 rounded-2xl shadow-xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-slate-900 truncate">
                  Credential Dossier
                </h2>
                <p className="font-mono text-xs text-slate-500 truncate mt-0.5">
                  {selected.credentialId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelect(null)}
                aria-label="Close dossier"
                className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              <CertificateCard
                credentialId={selected.credentialId}
                schemaType={selected.schemaType}
                title={selected.title}
                issuerName={selected.issuerName}
                issuerOrg={selected.issuerOrg}
                issuerDid={selected.issuerDid}
                holderName={selected.holderName}
                holderDid={selected.holderDid}
                summary={selected.summary}
                claims={selected.claims}
                issuedAt={selected.issuedAt}
                expiresAt={selected.expiresAt}
                status={selected.status}
                canonicalDigest={selected.canonicalDigest}
              />

              {selected.status === 'revoked' && (
                <div className="bg-red-50/70 border border-red-200 rounded-xl p-4 text-sm text-[#B91C1C]">
                  <p className="font-semibold">This credential has been permanently revoked.</p>
                  <p className="mt-1 text-red-800">{selected.revocationReason}</p>
                  {selected.revokeTxHash ? (
                    <a
                      href={getExplorerTxUrl(selected.revokeTxHash, selected.chainId)}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-flex items-center gap-1 font-mono text-xs text-[#B91C1C] underline"
                    >
                      View Revocation Tx on {selectedChainNet.explorerName}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : null}
                </div>
              )}

              {web3Message ? (
                <div
                  className={`flex items-start gap-2.5 p-3 text-xs rounded-lg border ${
                    web3Message.kind === 'ok'
                      ? 'bg-emerald-50/70 border-emerald-200 text-[#15803D]'
                      : 'bg-red-50/70 border-red-200 text-[#B91C1C]'
                  }`}
                >
                  {web3Message.kind === 'ok' ? (
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span className="break-all">{web3Message.text}</span>
                </div>
              ) : null}

              {/* Web3 Anchoring Panel */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Decentralized Anchors (IPFS + {selected.chainTxHash ? selectedChainNet.shortName : activeNet.shortName})
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Pin the signed envelope to Pinata IPFS and anchor its SHA-256 digest on{' '}
                      {selected.chainTxHash ? selectedChainNet.chainName : activeNet.chainName}.
                    </p>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                  {/* IPFS Slot */}
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                      <HardDrive className="w-3.5 h-3.5" />
                      IPFS (Pinata)
                    </p>
                    {selected.ipfsCid ? (
                      <div className="space-y-1">
                        <p className="font-mono text-xs text-slate-800 break-all">
                          {selected.ipfsCid}
                        </p>
                        <a
                          href={`https://gateway.pinata.cloud/ipfs/${encodeURIComponent(selected.ipfsCid)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
                        >
                          Open IPFS Gateway
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    ) : selected.status === 'active' ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          ref={certFileRef}
                          type="file"
                          accept="application/pdf,image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) void handleUploadCertFile(selected, f);
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => certFileRef.current?.click()}
                          disabled={pinningId === selected.credentialId}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer disabled:opacity-60"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          {pinningId === selected.credentialId ? 'Uploading…' : 'Upload PDF / Image'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePinIpfs(selected)}
                          disabled={pinningId === selected.credentialId}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60"
                        >
                          <HardDrive className="w-3.5 h-3.5 text-slate-500" />
                          Pin JSON
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">Not pinned</p>
                    )}
                  </div>

                  {/* Blockchain Anchor Slot */}
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5" />
                      {selected.chainTxHash ? selectedChainNet.chainName : activeNet.chainName}
                    </p>
                    {selected.chainTxHash ? (
                      <div className="space-y-1">
                        <p className="font-mono text-xs text-slate-800 truncate">
                          {selected.chainTxHash}
                        </p>
                        <a
                          href={getExplorerTxUrl(selected.chainTxHash, selected.chainId)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
                        >
                          View on {selectedChainNet.explorerName}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    ) : selected.status === 'active' ? (
                      <button
                        type="button"
                        onClick={() => handleAnchorOnChain(selected)}
                        disabled={anchoringId === selected.credentialId}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60"
                      >
                        <Link2 className="w-3.5 h-3.5 text-slate-500" />
                        {anchoringId === selected.credentialId
                          ? 'Waiting for Wallet…'
                          : `Anchor on ${activeNet.shortName}`}
                      </button>
                    ) : (
                      <p className="text-xs text-slate-400">Not anchored</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Action Bar */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onOpenInVerifier(selected)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
                >
                  <FileSearch className="w-3.5 h-3.5" />
                  Inspect & Test Tamper
                </button>

                <button
                  type="button"
                  onClick={() => handleDownload(selected)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-slate-500" />
                  Download .vc.json
                </button>

                <button
                  type="button"
                  onClick={() =>
                    handleCopy(
                      `${window.location.origin}/?verify=${encodeURIComponent(selected.credentialId)}`,
                      'link'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  {copiedKey === 'link' ? (
                    <Check className="w-3.5 h-3.5 text-[#15803D]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-slate-500" />
                  )}
                  {copiedKey === 'link' ? 'Copied Link' : 'Copy Verify Link'}
                </button>

                {selected.status === 'active' && !showRevokeForm && (
                  <button
                    type="button"
                    onClick={() => setShowRevokeForm(true)}
                    className="ml-auto inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#B91C1C] bg-white border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer"
                  >
                    <ShieldOff className="w-3.5 h-3.5" />
                    Revoke Credential
                  </button>
                )}
              </div>

              {/* Atomic Revocation Confirmation Panel */}
              {showRevokeForm && selected.status === 'active' && (
                <div className="bg-white border border-red-200 rounded-xl p-5 space-y-3">
                  <p className="text-sm font-semibold text-slate-900">
                    Revoke credential permanently
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Revocation writes an immutable entry to the public revocation ledger and locks
                    this credential forever. It cannot be undone.
                  </p>
                  {revokeError ? (
                    <p className="flex items-center gap-1.5 text-xs text-[#B91C1C]">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      {revokeError}
                    </p>
                  ) : null}
                  <input
                    type="text"
                    placeholder="Reason for revocation (e.g., Reissued with corrected record)"
                    maxLength={SCHEMA_LIMITS.reasonMax}
                    value={revokeReason}
                    onChange={(e) => setRevokeReason(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-200 focus:border-[#B91C1C]"
                  />
                  {selected.chainTxHash && (
                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={anchorRevokeOnChain}
                        onChange={(e) => setAnchorRevokeOnChain(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      Also record revocation transaction on {selectedChainNet.chainName}
                      {wallet?.networkKey === selectedChainNet.key ? '' : ' (opens wallet)'}
                    </label>
                  )}
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowRevokeForm(false);
                        setRevokeError(null);
                      }}
                      className="px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleRevoke}
                      disabled={revoking || revokeReason.trim().length < SCHEMA_LIMITS.reasonMin}
                      className="px-4 py-1.5 text-xs font-medium text-white bg-[#B91C1C] rounded-lg hover:bg-red-800 cursor-pointer disabled:opacity-50"
                    >
                      {revoking ? 'Revoking…' : 'Confirm Revocation'}
                    </button>
                  </div>
                </div>
              )}

              {/* Cryptographic Proof Details */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5 font-mono text-xs">
                <p className="font-sans text-xs font-semibold text-slate-900 mb-3">
                  Cryptographic Proof Envelope
                </p>
                <div className="grid sm:grid-cols-12 gap-1">
                  <span className="sm:col-span-3 text-slate-400">Algorithm</span>
                  <span className="sm:col-span-9 text-slate-800">ECDSA P-256 / SHA-256 (ES256)</span>
                </div>
                <div className="grid sm:grid-cols-12 gap-1">
                  <span className="sm:col-span-3 text-slate-400">SHA-256 Digest</span>
                  <span className="sm:col-span-9 text-slate-700 break-all">
                    {selected.canonicalDigest}
                  </span>
                </div>
                <div className="grid sm:grid-cols-12 gap-1">
                  <span className="sm:col-span-3 text-slate-400">Signature</span>
                  <span className="sm:col-span-9 text-slate-700 break-all">
                    {selected.signature}
                  </span>
                </div>
                <div className="grid sm:grid-cols-12 gap-1">
                  <span className="sm:col-span-3 text-slate-400">Key Fingerprint</span>
                  <span className="sm:col-span-9 text-slate-700 break-all">
                    {selected.keyFingerprint}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
