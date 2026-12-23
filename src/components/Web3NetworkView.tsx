'use client';

import { useRef, useEffect, useState } from 'react';
import {
  Wallet,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  HardDrive,
  RefreshCw,
  Download,
  FileCode2,
  Upload,
  Link2,
} from 'lucide-react';
import { useAccountModal, useChainModal, useConnectModal } from '@rainbow-me/rainbowkit';
import { useAccount, useDisconnect, useSwitchChain } from 'wagmi';
import {
  EVM_NETWORKS,
  SIGNET_REGISTRY_SOURCE,
  anchorCredentialOnAmoy,
  anchorHashOnContract,
  clearSavedContractAddress,
  getExplorerAddressUrl,
  getSavedContractAddress,
  getSelectedNetworkKey,
  saveContractAddress,
  setSelectedNetworkKey,
  testContractConnection,
  type AnchorTxResult,
  type Eip1193Provider,
  type NetworkKey,
  type WalletSession,
} from '../lib/polygon';
import { isWalletConnectConfigured } from '../lib/wagmi';
import {
  getIpfsStatus,
  pinFileToIpfs,
  type FilePinResult,
  type IpfsStatus,
} from '../lib/ipfs';

interface Web3NetworkViewProps {
  wallet: WalletSession | null;
  anchoredCount: number;
  pinnedCount: number;
}

export function Web3NetworkView({
  wallet,
  anchoredCount,
  pinnedCount,
}: Web3NetworkViewProps) {
  const { openConnectModal } = useConnectModal();
  const { openAccountModal } = useAccountModal();
  const { openChainModal } = useChainModal();
  const { connector } = useAccount();
  const { switchChainAsync, isPending: switching } = useSwitchChain();
  const { disconnect } = useDisconnect();

  const [selectedNetwork, setSelectedNetwork] = useState<NetworkKey>('amoy');
  const [ipfsStatus, setIpfsStatus] = useState<IpfsStatus | null>(null);
  const [loadingIpfs, setLoadingIpfs] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedContract, setCopiedContract] = useState(false);

  const [contractInput, setContractInput] = useState('');
  const [savedContract, setSavedContract] = useState<string | null>(null);
  const [contractCheck, setContractCheck] = useState<'idle' | 'checking' | 'ok' | 'missing'>('idle');
  const [contractMsg, setContractMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadedPin, setUploadedPin] = useState<FilePinResult | null>(null);
  const [anchoringFile, setAnchoringFile] = useState(false);
  const [fileTxResult, setFileTxResult] = useState<AnchorTxResult | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [copiedCid, setCopiedCid] = useState(false);

  const activeNet = EVM_NETWORKS[selectedNetwork];
  const isOnTargetNetwork = wallet?.networkKey === selectedNetwork;

  async function refreshIpfsStatus() {
    setLoadingIpfs(true);
    try {
      const status = await getIpfsStatus();
      setIpfsStatus(status);
    } finally {
      setLoadingIpfs(false);
    }
  }

  useEffect(() => {
    void refreshIpfsStatus();
    const savedKey = getSelectedNetworkKey();
    setSelectedNetwork(savedKey);
    const existing = getSavedContractAddress(savedKey);
    if (existing) {
      setSavedContract(existing);
      setContractInput(existing);
    }
  }, []);

  function handleSelectNetwork(nextKey: NetworkKey) {
    setSelectedNetwork(nextKey);
    setSelectedNetworkKey(nextKey);
    setError(null);
    setContractCheck('idle');
    setContractMsg(null);
    const existing = getSavedContractAddress(nextKey);
    setSavedContract(existing);
    setContractInput(existing || '');
  }

  async function handleSwitchNetwork() {
    setError(null);
    try {
      await switchChainAsync({ chainId: activeNet.chainIdDecimal });
    } catch (err) {
      setError(err instanceof Error ? err.message : `Unable to switch to ${activeNet.shortName}.`);
    }
  }

  function handleCopyContract() {
    void navigator.clipboard.writeText(SIGNET_REGISTRY_SOURCE).catch(() => {});
    setCopiedContract(true);
    setTimeout(() => setCopiedContract(false), 1800);
  }

  function handleDownloadContract() {
    const blob = new Blob([SIGNET_REGISTRY_SOURCE], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'SignetRegistry.sol';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function handleSaveContract(e: React.FormEvent) {
    e.preventDefault();
    setContractMsg(null);
    setContractCheck('checking');
    try {
      const clean = saveContractAddress(contractInput, selectedNetwork);
      setSavedContract(clean);
      const hasCode = await testContractConnection(clean, selectedNetwork);
      if (hasCode) {
        setContractCheck('ok');
        setContractMsg(
          `Contract bytecode verified on ${activeNet.shortName}. Issuance and verification will call issue(bytes32, string ipfsCid) and verify(bytes32).`
        );
      } else {
        setContractCheck('missing');
        setContractMsg(
          `Address saved, though no bytecode was found on ${activeNet.shortName} yet. Double-check the network and address.`
        );
      }
    } catch (err) {
      setContractCheck('idle');
      setContractMsg(err instanceof Error ? err.message : 'Invalid contract address.');
    }
  }

  function handleClearContract() {
    clearSavedContractAddress(selectedNetwork);
    setSavedContract(null);
    setContractInput('');
    setContractCheck('idle');
    setContractMsg(
      `Cleared ${activeNet.shortName} contract address. Signet will use zero-deploy transactions.`
    );
  }

  function handleSelectCertFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] || null;
    e.target.value = '';
    setFileError(null);
    setFileTxResult(null);
    setUploadedPin(null);
    setSelectedFile(file);
  }

  async function handleUploadCertToPinata() {
    if (!selectedFile) return;
    setFileError(null);
    setFileTxResult(null);
    setUploadingFile(true);
    try {
      const result = await pinFileToIpfs(selectedFile);
      setUploadedPin(result);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Unable to upload file to Pinata IPFS.');
    } finally {
      setUploadingFile(false);
    }
  }

  async function handleStoreCidOnChain() {
    if (!uploadedPin) return;
    setFileError(null);
    if (!wallet) {
      openConnectModal?.();
      setFileError('Connect a wallet via RainbowKit first, then click Store CID On-Chain.');
      return;
    }
    setAnchoringFile(true);
    try {
      const walletProvider = (await connector?.getProvider().catch(() => null)) as
        | Eip1193Provider
        | null;
      const contractAddress = getSavedContractAddress(selectedNetwork);
      const txResult = contractAddress
        ? await anchorHashOnContract(
            contractAddress,
            uploadedPin.sha256,
            selectedNetwork,
            walletProvider,
            uploadedPin.cid
          )
        : await anchorCredentialOnAmoy(
            `CERT-${uploadedPin.sha256.slice(0, 10).toUpperCase()}`,
            uploadedPin.sha256,
            uploadedPin.cid,
            selectedNetwork,
            walletProvider
          );
      setFileTxResult(txResult);
    } catch (err) {
      setFileError(
        err instanceof Error ? err.message : `Unable to store CID on ${activeNet.shortName}.`
      );
    } finally {
      setAnchoringFile(false);
    }
  }

  function handleCopyCid(cid: string) {
    void navigator.clipboard.writeText(cid).catch(() => {});
    setCopiedCid(true);
    setTimeout(() => setCopiedCid(false), 1800);
  }

  const walletNativeSymbol =
    wallet?.chainId === EVM_NETWORKS.sepolia.chainIdDecimal ? 'ETH' : 'POL';

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Blockchain & IPFS
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Anchor SHA-256 document hashes on Polygon Amoy (recommended, ~2s confirmations) or
            Ethereum Sepolia, and pin envelopes to IPFS via Pinata.
          </p>
        </div>

        {/* Network Switcher */}
        <div
          role="tablist"
          aria-label="Select blockchain testnet"
          className="inline-flex items-center p-1 bg-slate-100 rounded-lg self-start shrink-0"
        >
          {(['amoy', 'sepolia'] as NetworkKey[]).map((key) => {
            const net = EVM_NETWORKS[key];
            const active = selectedNetwork === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectNetwork(key)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {net.shortName}
              </button>
            );
          })}
        </div>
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

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs text-slate-500">Target Network</p>
          <p className="mt-1.5 text-base font-semibold text-slate-900">{activeNet.shortName}</p>
          <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-400">
            Chain {activeNet.chainIdDecimal} · {activeNet.avgBlockTime}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Contract Mode</p>
          <p className="mt-1.5 text-base font-semibold text-slate-900">
            {savedContract ? 'SignetRegistry.sol' : 'Zero-Deploy Tx'}
          </p>
          <p className="mt-0.5 font-mono text-xs text-slate-400 truncate">
            {savedContract ? `${savedContract.slice(0, 8)}…${savedContract.slice(-4)}` : 'Optional'}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Anchored On-Chain</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {anchoredCount}
          </p>
          <p className="mt-0.5 text-xs text-slate-400">Permanent tx proofs</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Pinned to IPFS</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {pinnedCount}
          </p>
          <p className="mt-0.5 text-xs text-slate-400">Content-addressed CIDs</p>
        </div>
      </div>

      {/* Two-Column Setup Cards */}
      <div className="grid lg:grid-cols-2 gap-6 items-stretch">
        {/* Active Network Wallet Card */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Wallet className="w-5 h-5 text-[#1D4ED8]" />
                <h2 className="text-base font-semibold text-slate-900">
                  Wallet (RainbowKit + Wagmi)
                </h2>
              </div>
              {isOnTargetNetwork ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                  <CheckCircle2 className="w-4 h-4" />
                  Connected
                </span>
              ) : wallet ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B45309]">
                  <AlertCircle className="w-4 h-4" />
                  Wrong Network
                </span>
              ) : (
                <span className="text-xs text-slate-500">Disconnected</span>
              )}
            </div>

            {wallet ? (
              <div className="space-y-2.5 font-mono text-xs border-t border-slate-100 pt-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-400 font-sans">Wallet</span>
                  <span className="text-slate-800 font-sans font-medium">
                    {connector?.name || 'Connected EVM Wallet'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-400 font-sans">Address</span>
                  <a
                    href={getExplorerAddressUrl(wallet.address, wallet.chainId)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-slate-900 hover:text-[#1D4ED8]"
                  >
                    {wallet.address.slice(0, 8)}…{wallet.address.slice(-6)}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-400 font-sans">Chain ID</span>
                  <button
                    type="button"
                    onClick={() => openChainModal?.()}
                    className="text-slate-800 tabular-nums hover:text-[#1D4ED8] cursor-pointer underline decoration-slate-300 underline-offset-2"
                  >
                    {wallet.chainId}
                  </button>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-400 font-sans">Balance</span>
                  <span className="text-slate-900 font-medium tabular-nums">
                    {wallet.balancePol} {walletNativeSymbol}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-600 leading-relaxed">
                Connect MetaMask, Coinbase Wallet, Rabby, Brave, or another EVM wallet through
                RainbowKit + Wagmi to switch networks and sign on-chain anchors for{' '}
                {activeNet.shortName} ({activeNet.avgBlockTime}).
              </p>
            )}

            <p className="text-xs text-slate-500">
              {isWalletConnectConfigured
                ? 'WalletConnect Cloud QR pairing is active for mobile wallets.'
                : 'Browser wallets work instantly. Add NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID to enable mobile QR pairing via WalletConnect.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-4 border-t border-slate-100">
            {!wallet ? (
              <button
                type="button"
                onClick={() => openConnectModal?.()}
                className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
              >
                Connect Wallet
              </button>
            ) : !isOnTargetNetwork ? (
              <>
                <button
                  type="button"
                  onClick={handleSwitchNetwork}
                  disabled={switching}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#B45309] rounded-lg hover:bg-amber-700 cursor-pointer disabled:opacity-60"
                >
                  {switching ? 'Switching…' : `Switch to ${activeNet.shortName}`}
                </button>
                <button
                  type="button"
                  onClick={() => openAccountModal?.()}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Account
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => openAccountModal?.()}
                  className="px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Manage Wallet
                </button>
                <button
                  type="button"
                  onClick={() => disconnect()}
                  className="px-3.5 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Disconnect
                </button>
              </>
            )}

            <a
              href={activeNet.faucetUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Get Testnet {activeNet.nativeCurrency.symbol}
              <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
            </a>
          </div>
        </section>

        {/* IPFS (Pinata) Card */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <HardDrive className="w-5 h-5 text-[#1D4ED8]" />
                <h2 className="text-base font-semibold text-slate-900">IPFS Storage (Pinata)</h2>
              </div>
              {loadingIpfs ? (
                <span className="text-xs text-slate-400">Checking…</span>
              ) : ipfsStatus?.configured ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                  <CheckCircle2 className="w-4 h-4" />
                  Server Configured
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B45309]">
                  <AlertCircle className="w-4 h-4" />
                  Secret Needed
                </span>
              )}
            </div>

            <p className="text-sm text-slate-600 leading-relaxed">
              Signed credential envelopes are pinned server-side through{' '}
              <span className="font-mono text-xs text-slate-800">/api/ipfs/pin</span> so your{' '}
              <span className="font-mono text-xs text-slate-800">PINATA_JWT</span> never reaches the
              browser.
            </p>

            <div className="space-y-2 font-mono text-xs border-t border-slate-100 pt-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-400 font-sans">Gateway</span>
                <span className="text-slate-700 truncate">
                  {ipfsStatus?.gateway || 'https://gateway.pinata.cloud'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-400 font-sans">Required Secret</span>
                <span className="text-slate-800">PINATA_JWT</span>
              </div>
            </div>

            {!loadingIpfs && !ipfsStatus?.configured && (
              <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3 leading-relaxed">
                Add <span className="font-mono font-medium">PINATA_JWT</span> in AI Studio{' '}
                <strong>Settings → Secrets</strong> (and optional{' '}
                <span className="font-mono font-medium">PINATA_GATEWAY</span>) to enable live IPFS
                pinning from any Credential Dossier.
              </p>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={refreshIpfsStatus}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
              Recheck Status
            </button>
            <a
              href="https://app.pinata.cloud/developers/api-keys"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
            >
              Pinata API Keys
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </section>
      </div>

      {/* Upload PDF / Image Certificate -> Pinata IPFS CID -> On-Chain */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Upload className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Upload Certificate File to IPFS & Anchor CID
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Upload a PDF, PNG, JPEG, or WebP certificate (max 10 MB) to Pinata to receive its
                content hash (CID) and SHA-256 digest, then record both permanently on{' '}
                {activeNet.shortName}.
              </p>
            </div>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            onChange={handleSelectCertFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap self-start sm:self-auto cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-slate-500" />
            {selectedFile ? 'Choose Another File' : 'Select PDF / Image'}
          </button>
        </div>

        {selectedFile ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900 truncate">{selectedFile.name}</p>
              <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                {selectedFile.type || 'file'} · {(selectedFile.size / 1024).toFixed(1)} KB
              </p>
            </div>
            <button
              type="button"
              onClick={handleUploadCertToPinata}
              disabled={uploadingFile}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <HardDrive className="w-3.5 h-3.5" />
              {uploadingFile ? 'Uploading to Pinata…' : 'Upload to Pinata IPFS'}
            </button>
          </div>
        ) : null}

        {fileError ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3 text-xs text-[#B91C1C] bg-red-50/70 border border-red-200 rounded-lg"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words">{fileError}</span>
          </div>
        ) : null}

        {uploadedPin ? (
          <div className="border border-emerald-200 bg-emerald-50/40 rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                <CheckCircle2 className="w-4 h-4" />
                Pinned to Pinata IPFS
              </span>
              <a
                href={uploadedPin.gatewayUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
              >
                Open File on Gateway
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="space-y-2 font-mono text-xs">
              <div className="flex items-start justify-between gap-3">
                <span className="text-slate-500 font-sans shrink-0">IPFS CID</span>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-slate-900 break-all text-right">{uploadedPin.cid}</span>
                  <button
                    type="button"
                    onClick={() => handleCopyCid(uploadedPin.cid)}
                    aria-label="Copy IPFS CID"
                    className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer shrink-0"
                  >
                    {copiedCid ? (
                      <Check className="w-3.5 h-3.5 text-[#15803D]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-slate-500 font-sans shrink-0">SHA-256</span>
                <span className="text-slate-700 break-all text-right">
                  0x{uploadedPin.sha256}
                </span>
              </div>
            </div>

            <div className="pt-2 border-t border-emerald-200/70 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-600">
                {savedContract
                  ? `Calls SignetRegistry.issue(bytes32, ipfsCid) on ${activeNet.shortName}.`
                  : `Stores SHA-256 + CID permanently in calldata on ${activeNet.shortName}.`}
              </p>
              <button
                type="button"
                onClick={handleStoreCidOnChain}
                disabled={anchoringFile}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <Link2 className="w-3.5 h-3.5" />
                {anchoringFile ? 'Waiting for Wallet…' : `Store CID on ${activeNet.shortName}`}
              </button>
            </div>
          </div>
        ) : null}

        {fileTxResult ? (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-white border border-emerald-200 rounded-lg text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#15803D]">
              <CheckCircle2 className="w-4 h-4" />
              CID & SHA-256 stored on {activeNet.shortName} (block #{fileTxResult.blockNumber ?? '—'})
            </span>
            <a
              href={fileTxResult.explorerUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
            >
              View on {activeNet.explorerName}
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        ) : null}
      </section>

      {/* Minimal Solidity Smart Contract + Remix IDE Deployment */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <FileCode2 className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                SignetRegistry.sol — {activeNet.shortName} Contract
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Maps each SHA-256 document hash (<span className="font-mono">bytes32</span>) to its
                issuer address and block timestamp. Saved separately per network.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href="https://remix.ethereum.org/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1D4ED8] bg-white border border-[#1D4ED8]/30 rounded-lg hover:bg-blue-50 whitespace-nowrap"
            >
              Open Remix IDE
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={handleDownloadContract}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              Download .sol
            </button>
            <button
              type="button"
              onClick={handleCopyContract}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              {copiedContract ? (
                <Check className="w-3.5 h-3.5 text-[#15803D]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-500" />
              )}
              {copiedContract ? 'Copied' : 'Copy Solidity'}
            </button>
          </div>
        </div>

        {/* 3-step Remix IDE guide */}
        <div className="px-6 py-4 grid sm:grid-cols-3 gap-5 border-b border-slate-200 bg-slate-50/40 text-xs">
          <div>
            <p className="font-mono text-slate-400">01.</p>
            <p className="mt-1 font-medium text-slate-900">Compile in Remix IDE</p>
            <p className="mt-0.5 text-slate-600 leading-relaxed">
              Create <span className="font-mono">SignetRegistry.sol</span>, paste the code below,
              and compile with Solidity <span className="font-mono">0.8.24</span>.
            </p>
          </div>
          <div>
            <p className="font-mono text-slate-400">02.</p>
            <p className="mt-1 font-medium text-slate-900">Deploy to {activeNet.shortName}</p>
            <p className="mt-0.5 text-slate-600 leading-relaxed">
              Choose <strong>Injected Provider - MetaMask</strong> on Chain ID{' '}
              <span className="font-mono">{activeNet.chainIdDecimal}</span> and click Deploy.
            </p>
          </div>
          <div>
            <p className="font-mono text-slate-400">03.</p>
            <p className="mt-1 font-medium text-slate-900">Paste Deployed Address</p>
            <p className="mt-0.5 text-slate-600 leading-relaxed">
              Save the {activeNet.shortName} address below to issue and verify hashes directly
              against your deployed contract.
            </p>
          </div>
        </div>

        {/* Connect deployed contract address */}
        <form
          onSubmit={handleSaveContract}
          className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center gap-3"
        >
          <input
            type="text"
            value={contractInput}
            onChange={(e) => setContractInput(e.target.value)}
            placeholder={`Paste ${activeNet.shortName} SignetRegistry address (0x...)`}
            className="flex-1 px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
          />
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="submit"
              disabled={!contractInput.trim() || contractCheck === 'checking'}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              {contractCheck === 'checking' ? 'Checking…' : 'Save & Verify Contract'}
            </button>
            {savedContract && (
              <button
                type="button"
                onClick={handleClearContract}
                className="px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        </form>

        {contractMsg ? (
          <div
            className={`px-6 py-3 border-b border-slate-200 text-xs flex items-center justify-between gap-3 ${
              contractCheck === 'ok'
                ? 'bg-emerald-50/60 text-[#15803D]'
                : 'bg-amber-50/60 text-[#B45309]'
            }`}
          >
            <span>{contractMsg}</span>
            {savedContract ? (
              <a
                href={getExplorerAddressUrl(savedContract, selectedNetwork)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium underline shrink-0"
              >
                {activeNet.explorerName}
                <ExternalLink className="w-3 h-3" />
              </a>
            ) : null}
          </div>
        ) : null}

        <pre className="p-5 font-mono text-xs leading-relaxed text-slate-800 bg-slate-50/60 overflow-x-auto">
          {SIGNET_REGISTRY_SOURCE}
        </pre>
      </section>
    </div>
  );
}
