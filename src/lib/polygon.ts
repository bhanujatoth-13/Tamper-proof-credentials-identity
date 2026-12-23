import {
  BrowserProvider,
  Contract,
  JsonRpcProvider,
  formatEther,
  hexlify,
  isAddress,
  toUtf8Bytes,
  toUtf8String,
} from 'ethers';

export const SIGNET_CONTRACT_STORAGE_KEY = 'signet_amoy_registry_contract_v1';

export const SIGNET_REGISTRY_ABI = [
  'function issue(bytes32 docHash, string calldata ipfsCid) external',
  'function verify(bytes32 docHash) external view returns (bool exists, address issuer, uint256 timestamp, string memory ipfsCid)',
  'function records(bytes32 docHash) external view returns (address issuer, uint256 timestamp, string ipfsCid)',
  'event DocumentIssued(bytes32 indexed docHash, address indexed issuer, uint256 timestamp, string ipfsCid)',
] as const;

export const SIGNET_REGISTRY_SOURCE = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title SignetRegistry
 * @notice Minimal certificate registry mapping a document's SHA-256 hash (bytes32)
 *         to its issuing wallet address, block timestamp, and optional IPFS CID.
 *         Deploy directly in Remix IDE or Hardhat on Polygon Amoy (80002) or Ethereum Sepolia (11155111).
 */
contract SignetRegistry {
    struct Record {
        address issuer;
        uint256 timestamp;
        string ipfsCid;
    }

    mapping(bytes32 => Record) public records;

    event DocumentIssued(
        bytes32 indexed docHash,
        address indexed issuer,
        uint256 timestamp,
        string ipfsCid
    );

    /**
     * @notice Permanently records a document's SHA-256 hash and Pinata IPFS CID on-chain.
     */
    function issue(bytes32 docHash, string calldata ipfsCid) external {
        require(docHash != bytes32(0), "Invalid hash");
        require(records[docHash].timestamp == 0, "Hash already issued");

        records[docHash] = Record({
            issuer: msg.sender,
            timestamp: block.timestamp,
            ipfsCid: ipfsCid
        });

        emit DocumentIssued(docHash, msg.sender, block.timestamp, ipfsCid);
    }

    /**
     * @notice Checks whether a document hash exists on-chain and returns its issuer, timestamp, and IPFS CID.
     */
    function verify(bytes32 docHash)
        external
        view
        returns (
            bool exists,
            address issuer,
            uint256 timestamp,
            string memory ipfsCid
        )
    {
        Record memory record = records[docHash];
        return (record.timestamp != 0, record.issuer, record.timestamp, record.ipfsCid);
    }
}`;

export interface ContractVerifyResult {
  exists: boolean;
  issuer: string | null;
  timestamp: number | null;
  ipfsCid: string | null;
  contractAddress: string;
  explorerUrl: string;
  explorerName: string;
  networkName: string;
  error: string | null;
}

export type NetworkKey = 'amoy' | 'sepolia';

export interface EvmNetworkConfig {
  key: NetworkKey;
  shortName: string;
  chainIdDecimal: number;
  chainIdHex: string;
  chainName: string;
  rpcUrl: string;
  rpcNetworkName: string;
  explorerBaseUrl: string;
  explorerName: string;
  faucetUrl: string;
  avgBlockTime: string;
  nativeCurrency: {
    name: string;
    symbol: string;
    decimals: number;
  };
}

export const EVM_NETWORKS: Record<NetworkKey, EvmNetworkConfig> = {
  amoy: {
    key: 'amoy',
    shortName: 'Polygon Amoy',
    chainIdDecimal: 80002,
    chainIdHex: '0x13882',
    chainName: 'Polygon Amoy Testnet',
    rpcUrl: 'https://rpc-amoy.polygon.technology',
    rpcNetworkName: 'matic-amoy',
    explorerBaseUrl: 'https://amoy.polygonscan.com',
    explorerName: 'Polygonscan',
    faucetUrl: 'https://faucet.polygon.technology/',
    avgBlockTime: '~2s blocks',
    nativeCurrency: {
      name: 'POL',
      symbol: 'POL',
      decimals: 18,
    },
  },
  sepolia: {
    key: 'sepolia',
    shortName: 'Ethereum Sepolia',
    chainIdDecimal: 11155111,
    chainIdHex: '0xaa36a7',
    chainName: 'Ethereum Sepolia Testnet',
    rpcUrl: 'https://ethereum-sepolia-rpc.publicnode.com',
    rpcNetworkName: 'sepolia',
    explorerBaseUrl: 'https://sepolia.etherscan.io',
    explorerName: 'Etherscan',
    faucetUrl: 'https://www.alchemy.com/faucets/ethereum-sepolia',
    avgBlockTime: '~12s blocks',
    nativeCurrency: {
      name: 'Sepolia ETH',
      symbol: 'ETH',
      decimals: 18,
    },
  },
};

export const POLYGON_AMOY = EVM_NETWORKS.amoy;

const SELECTED_NETWORK_KEY = 'signet_selected_evm_network_v1';

export function getSelectedNetworkKey(): NetworkKey {
  if (typeof window === 'undefined') return 'amoy';
  const saved = window.localStorage.getItem(SELECTED_NETWORK_KEY);
  return saved === 'sepolia' ? 'sepolia' : 'amoy';
}

export function setSelectedNetworkKey(key: NetworkKey): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(SELECTED_NETWORK_KEY, key);
  }
}

export function getNetworkConfig(keyOrChainId?: NetworkKey | number | string | null): EvmNetworkConfig {
  if (keyOrChainId === 'sepolia' || keyOrChainId === 11155111 || keyOrChainId === '11155111') {
    return EVM_NETWORKS.sepolia;
  }
  if (keyOrChainId === 'amoy' || keyOrChainId === 80002 || keyOrChainId === '80002') {
    return EVM_NETWORKS.amoy;
  }
  return EVM_NETWORKS[getSelectedNetworkKey()];
}

function getContractStorageKey(networkKey?: NetworkKey): string {
  const key = networkKey || getSelectedNetworkKey();
  return key === 'amoy' ? SIGNET_CONTRACT_STORAGE_KEY : `${SIGNET_CONTRACT_STORAGE_KEY}_${key}`;
}

export function getSavedContractAddress(networkKey?: NetworkKey): string | null {
  if (typeof window === 'undefined') return null;
  const saved = window.localStorage.getItem(getContractStorageKey(networkKey))?.trim() || '';
  return isAddress(saved) ? saved : null;
}

export function saveContractAddress(address: string, networkKey?: NetworkKey): string {
  const clean = address.trim();
  if (!isAddress(clean)) {
    throw new Error('Enter a valid 0x Ethereum/Polygon contract address (42 characters).');
  }
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(getContractStorageKey(networkKey), clean);
  }
  return clean;
}

export function clearSavedContractAddress(networkKey?: NetworkKey): void {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(getContractStorageKey(networkKey));
  }
}

export function toBytes32Digest(sha256Hex: string): string {
  const clean = sha256Hex.trim().replace(/^0x/, '').toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(clean)) {
    throw new Error('Document digest must be a 64-character SHA-256 hex string.');
  }
  return `0x${clean}`;
}

export interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
}

declare global {
  interface Window {
    ethereum?: Eip1193Provider;
  }
}

export interface WalletSession {
  address: string;
  chainId: number;
  balancePol: string;
  isAmoy: boolean;
  networkKey: NetworkKey | null;
}

export interface AnchorTxResult {
  txHash: string;
  chainId: number;
  walletAddress: string;
  blockNumber: number | null;
  explorerUrl: string;
}

export interface DecodedAnchorPayload {
  kind: 'anchor' | 'revoke';
  credentialId: string;
  digest: string;
  extra: string;
}

export interface OnChainVerifyResult {
  found: boolean;
  confirmed: boolean;
  blockNumber: number | null;
  sender: string | null;
  decoded: DecodedAnchorPayload | null;
  digestMatches: boolean | null;
  cidMatches: boolean | null;
  explorerUrl: string;
  explorerName: string;
  networkName: string;
  error: string | null;
}

export function getExplorerTxUrl(txHash: string, chainIdOrKey?: NetworkKey | number | string | null): string {
  return `${getNetworkConfig(chainIdOrKey).explorerBaseUrl}/tx/${txHash}`;
}

export function getExplorerAddressUrl(address: string, chainIdOrKey?: NetworkKey | number | string | null): string {
  return `${getNetworkConfig(chainIdOrKey).explorerBaseUrl}/address/${address}`;
}

export function hasInjectedWallet(): boolean {
  return typeof window !== 'undefined' && Boolean(window.ethereum);
}

export function encodeAnchorCalldata(
  credentialId: string,
  canonicalDigest: string,
  ipfsCid = ''
): string {
  const cleanDigest = canonicalDigest.replace(/^0x/, '').toLowerCase();
  const payload = `SIGNET:v1|${credentialId}|0x${cleanDigest}|${ipfsCid}`;
  return hexlify(toUtf8Bytes(payload));
}

export function encodeRevokeCalldata(
  credentialId: string,
  canonicalDigest: string,
  reason: string
): string {
  const cleanDigest = canonicalDigest.replace(/^0x/, '').toLowerCase();
  const safeReason = reason.replace(/\|/g, ' ').slice(0, 120);
  const payload = `SIGNET:REVOKE:v1|${credentialId}|0x${cleanDigest}|${safeReason}`;
  return hexlify(toUtf8Bytes(payload));
}

export function decodeSignetCalldata(hexData: string): DecodedAnchorPayload | null {
  try {
    if (!hexData || hexData === '0x') return null;
    const text = toUtf8String(hexData);
    const parts = text.split('|');
    if (parts[0] === 'SIGNET:v1' && parts.length >= 3) {
      return {
        kind: 'anchor',
        credentialId: parts[1] || '',
        digest: (parts[2] || '').replace(/^0x/, '').toLowerCase(),
        extra: parts[3] || '',
      };
    }
    if (parts[0] === 'SIGNET:REVOKE:v1' && parts.length >= 3) {
      return {
        kind: 'revoke',
        credentialId: parts[1] || '',
        digest: (parts[2] || '').replace(/^0x/, '').toLowerCase(),
        extra: parts[3] || '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function switchToNetwork(
  keyOrChainId?: NetworkKey | number | string | null,
  customProvider?: Eip1193Provider | null
): Promise<EvmNetworkConfig> {
  const ethereum = customProvider ?? window.ethereum;
  if (!ethereum) {
    throw new Error('No Web3 wallet connected. Connect a wallet via RainbowKit first.');
  }

  const target = getNetworkConfig(keyOrChainId);

  try {
    await ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: target.chainIdHex }],
    });
  } catch (err) {
    const code = (err as { code?: number })?.code;
    if (code === 4902) {
      await ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: target.chainIdHex,
            chainName: target.chainName,
            rpcUrls: [target.rpcUrl],
            nativeCurrency: target.nativeCurrency,
            blockExplorerUrls: [target.explorerBaseUrl],
          },
        ],
      });
    } else {
      throw err;
    }
  }

  return target;
}

export async function switchToPolygonAmoy(): Promise<void> {
  await switchToNetwork('amoy');
}

export async function readCurrentWalletSession(): Promise<WalletSession | null> {
  if (!window.ethereum) return null;
  const provider = new BrowserProvider(window.ethereum);
  const accounts = (await window.ethereum.request({ method: 'eth_accounts' })) as string[];
  if (!accounts || accounts.length === 0) return null;

  const network = await provider.getNetwork();
  const chainId = Number(network.chainId);
  const address = accounts[0];
  let balancePol = '0.0000';
  try {
    const bal = await provider.getBalance(address);
    balancePol = Number(formatEther(bal)).toFixed(4);
  } catch {
    balancePol = '—';
  }

  const networkKey: NetworkKey | null =
    chainId === EVM_NETWORKS.amoy.chainIdDecimal
      ? 'amoy'
      : chainId === EVM_NETWORKS.sepolia.chainIdDecimal
        ? 'sepolia'
        : null;

  return {
    address,
    chainId,
    balancePol,
    isAmoy: chainId === EVM_NETWORKS.amoy.chainIdDecimal,
    networkKey,
  };
}

export async function connectPolygonWallet(networkKey?: NetworkKey): Promise<WalletSession> {
  if (!window.ethereum) {
    throw new Error('No EVM wallet detected. Install MetaMask to anchor credentials on-chain.');
  }
  const provider = new BrowserProvider(window.ethereum);
  await provider.send('eth_requestAccounts', []);
  await switchToNetwork(networkKey ?? getSelectedNetworkKey());
  const session = await readCurrentWalletSession();
  if (!session) {
    throw new Error('Wallet connection did not return an account.');
  }
  return session;
}

export async function anchorCredentialOnAmoy(
  credentialId: string,
  canonicalDigest: string,
  ipfsCid = '',
  networkKey?: NetworkKey,
  customProvider?: Eip1193Provider | null
): Promise<AnchorTxResult> {
  const target = getNetworkConfig(networkKey);
  const ethereum = customProvider ?? window.ethereum;
  if (!ethereum) {
    throw new Error(`Connect a wallet via RainbowKit to anchor credentials on ${target.chainName}.`);
  }

  await switchToNetwork(target.key, ethereum);
  const provider = new BrowserProvider(ethereum);
  const signer = await provider.getSigner();
  const address = await signer.getAddress();
  const data = encodeAnchorCalldata(credentialId, canonicalDigest, ipfsCid);

  // Zero-value self-transaction embeds the immutable SHA-256 digest & optional IPFS CID on-chain
  const tx = await signer.sendTransaction({
    to: address,
    value: 0n,
    data,
  });

  const receipt = await tx.wait(1);
  return {
    txHash: tx.hash,
    chainId: target.chainIdDecimal,
    walletAddress: address,
    blockNumber: receipt?.blockNumber ?? null,
    explorerUrl: getExplorerTxUrl(tx.hash, target.key),
  };
}

export async function anchorRevocationOnAmoy(
  credentialId: string,
  canonicalDigest: string,
  reason: string,
  networkKeyOrChainId?: NetworkKey | number | string | null,
  customProvider?: Eip1193Provider | null
): Promise<AnchorTxResult> {
  const target = getNetworkConfig(networkKeyOrChainId);
  const ethereum = customProvider ?? window.ethereum;
  if (!ethereum) {
    throw new Error(`Connect a wallet via RainbowKit to record revocation proofs on ${target.chainName}.`);
  }

  await switchToNetwork(target.key, ethereum);
  const provider = new BrowserProvider(ethereum);
  const signer = await provider.getSigner();
  const address = await signer.getAddress();
  const data = encodeRevokeCalldata(credentialId, canonicalDigest, reason);

  const tx = await signer.sendTransaction({
    to: address,
    value: 0n,
    data,
  });

  const receipt = await tx.wait(1);
  return {
    txHash: tx.hash,
    chainId: target.chainIdDecimal,
    walletAddress: address,
    blockNumber: receipt?.blockNumber ?? null,
    explorerUrl: getExplorerTxUrl(tx.hash, target.key),
  };
}

// Smart contract anchoring via deployed SignetRegistry.sol: issue(bytes32 docHash, string ipfsCid)
export async function anchorHashOnContract(
  contractAddress: string,
  canonicalDigest: string,
  networkKey?: NetworkKey,
  customProvider?: Eip1193Provider | null,
  ipfsCid = ''
): Promise<AnchorTxResult> {
  const target = getNetworkConfig(networkKey);
  const ethereum = customProvider ?? window.ethereum;
  if (!ethereum) {
    throw new Error(`Connect a wallet via RainbowKit to call SignetRegistry on ${target.chainName}.`);
  }
  if (!isAddress(contractAddress)) {
    throw new Error('Invalid SignetRegistry contract address.');
  }

  await switchToNetwork(target.key, ethereum);
  const provider = new BrowserProvider(ethereum);
  const signer = await provider.getSigner();
  const address = await signer.getAddress();
  const contract = new Contract(contractAddress, SIGNET_REGISTRY_ABI, signer);
  const docHash = toBytes32Digest(canonicalDigest);

  const tx = await contract.issue(docHash, ipfsCid);
  const receipt = await tx.wait(1);
  return {
    txHash: tx.hash,
    chainId: target.chainIdDecimal,
    walletAddress: address,
    blockNumber: receipt?.blockNumber ?? null,
    explorerUrl: getExplorerTxUrl(tx.hash, target.key),
  };
}

// Read-only smart contract lookup via public RPC: verify(bytes32 docHash)
export async function verifyHashOnContract(
  contractAddress: string,
  canonicalDigest: string,
  chainIdOrKey?: NetworkKey | number | string | null
): Promise<ContractVerifyResult> {
  const target = getNetworkConfig(chainIdOrKey);
  const explorerUrl = getExplorerAddressUrl(contractAddress, target.key);
  if (!isAddress(contractAddress)) {
    return {
      exists: false,
      issuer: null,
      timestamp: null,
      ipfsCid: null,
      contractAddress,
      explorerUrl,
      explorerName: target.explorerName,
      networkName: target.shortName,
      error: 'Invalid contract address.',
    };
  }

  try {
    const rpc = new JsonRpcProvider(
      target.rpcUrl,
      { chainId: target.chainIdDecimal, name: target.rpcNetworkName },
      { staticNetwork: true }
    );
    const contract = new Contract(contractAddress, SIGNET_REGISTRY_ABI, rpc);
    const docHash = toBytes32Digest(canonicalDigest);
    const [exists, issuer, timestamp, ipfsCid] = (await contract.verify(docHash)) as [
      boolean,
      string,
      bigint,
      string,
    ];
    return {
      exists: Boolean(exists),
      issuer: exists ? issuer : null,
      timestamp: exists ? Number(timestamp) : null,
      ipfsCid: exists && ipfsCid ? ipfsCid : null,
      contractAddress,
      explorerUrl,
      explorerName: target.explorerName,
      networkName: target.shortName,
      error: null,
    };
  } catch (err) {
    return {
      exists: false,
      issuer: null,
      timestamp: null,
      ipfsCid: null,
      contractAddress,
      explorerUrl,
      explorerName: target.explorerName,
      networkName: target.shortName,
      error: err instanceof Error ? err.message : `Unable to call verify() on ${target.shortName}.`,
    };
  }
}

export async function testContractConnection(
  contractAddress: string,
  networkKey?: NetworkKey
): Promise<boolean> {
  if (!isAddress(contractAddress)) return false;
  const target = getNetworkConfig(networkKey);
  try {
    const rpc = new JsonRpcProvider(
      target.rpcUrl,
      { chainId: target.chainIdDecimal, name: target.rpcNetworkName },
      { staticNetwork: true }
    );
    const code = await rpc.getCode(contractAddress);
    return Boolean(code && code !== '0x');
  } catch {
    return false;
  }
}

// Read-only verification via public RPC (works without MetaMask installed)
export async function verifyAnchorOnAmoy(
  txHash: string,
  expectedDigest: string,
  expectedCid?: string,
  chainIdOrKey?: NetworkKey | number | string | null
): Promise<OnChainVerifyResult> {
  const target = getNetworkConfig(chainIdOrKey);
  const explorerUrl = getExplorerTxUrl(txHash, target.key);
  if (!/^0x[a-fA-F0-9]{64}$/.test(txHash)) {
    return {
      found: false,
      confirmed: false,
      blockNumber: null,
      sender: null,
      decoded: null,
      digestMatches: null,
      cidMatches: null,
      explorerUrl,
      explorerName: target.explorerName,
      networkName: target.shortName,
      error: `Invalid ${target.shortName} transaction hash format.`,
    };
  }

  try {
    const rpc = new JsonRpcProvider(
      target.rpcUrl,
      { chainId: target.chainIdDecimal, name: target.rpcNetworkName },
      { staticNetwork: true }
    );

    const [tx, receipt] = await Promise.all([
      rpc.getTransaction(txHash),
      rpc.getTransactionReceipt(txHash),
    ]);

    if (!tx) {
      return {
        found: false,
        confirmed: false,
        blockNumber: null,
        sender: null,
        decoded: null,
        digestMatches: null,
        cidMatches: null,
        explorerUrl,
        explorerName: target.explorerName,
        networkName: target.shortName,
        error: `Transaction not found on ${target.chainName} yet.`,
      };
    }

    const decoded = decodeSignetCalldata(tx.data);
    const cleanExpected = expectedDigest.replace(/^0x/, '').toLowerCase();
    const digestMatches = decoded ? decoded.digest === cleanExpected : false;
    const cidMatches =
      expectedCid && decoded?.kind === 'anchor' && decoded.extra
        ? decoded.extra === expectedCid
        : null;

    return {
      found: true,
      confirmed: Boolean(receipt && receipt.status === 1),
      blockNumber: receipt?.blockNumber ?? tx.blockNumber ?? null,
      sender: tx.from,
      decoded,
      digestMatches,
      cidMatches,
      explorerUrl,
      explorerName: target.explorerName,
      networkName: target.shortName,
      error: null,
    };
  } catch (err) {
    return {
      found: false,
      confirmed: false,
      blockNumber: null,
      sender: null,
      decoded: null,
      digestMatches: null,
      cidMatches: null,
      explorerUrl,
      explorerName: target.explorerName,
      networkName: target.shortName,
      error: err instanceof Error ? err.message : `Unable to reach ${target.shortName} RPC.`,
    };
  }
}

export function subscribeWalletEvents(onChange: () => void): () => void {
  if (!window.ethereum?.on) return () => {};
  window.ethereum.on('accountsChanged', onChange);
  window.ethereum.on('chainChanged', onChange);
  return () => {
    window.ethereum?.removeListener?.('accountsChanged', onChange);
    window.ethereum?.removeListener?.('chainChanged', onChange);
  };
}
