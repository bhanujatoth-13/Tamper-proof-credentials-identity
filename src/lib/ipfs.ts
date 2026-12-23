import type { SignedCredentialEnvelope } from '../types';
import { auth } from './firebase';

export interface IpfsStatus {
  configured: boolean;
  gateway: string;
  provider: string;
}

export interface PinResult {
  cid: string;
  ipfsUri: string;
  gatewayUrl: string;
  pinnedAt: string;
}

export interface IpfsFetchResult {
  cid: string;
  gatewayUrl: string;
  envelope: SignedCredentialEnvelope;
}

export async function getIpfsStatus(): Promise<IpfsStatus> {
  const res = await fetch('/api/ipfs/status');
  if (!res.ok) {
    return {
      configured: false,
      gateway: 'https://gateway.pinata.cloud',
      provider: 'Pinata',
    };
  }
  return (await res.json()) as IpfsStatus;
}

export async function pinCredentialToIpfs(envelope: SignedCredentialEnvelope): Promise<PinResult> {
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) {
    throw new Error('Sign in with your account before pinning credentials to IPFS.');
  }

  const res = await fetch('/api/ipfs/pin', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ envelope }),
  });

  const payload = (await res.json().catch(() => ({}))) as Partial<PinResult> & { error?: string };
  if (!res.ok || !payload.cid) {
    throw new Error(payload.error || `Failed to pin credential to IPFS (${res.status}).`);
  }

  return {
    cid: payload.cid,
    ipfsUri: payload.ipfsUri || `ipfs://${payload.cid}`,
    gatewayUrl: payload.gatewayUrl || `https://gateway.pinata.cloud/ipfs/${payload.cid}`,
    pinnedAt: payload.pinnedAt || new Date().toISOString(),
  };
}

export interface FilePinResult {
  cid: string;
  ipfsUri: string;
  gatewayUrl: string;
  sha256: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  pinnedAt: string;
}

export const MAX_CERTIFICATE_FILE_BYTES = 10 * 1024 * 1024;
export const ALLOWED_CERTIFICATE_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export async function pinFileToIpfs(file: File, credentialId?: string): Promise<FilePinResult> {
  if (file.size === 0) {
    throw new Error('Selected file is empty.');
  }
  if (file.size > MAX_CERTIFICATE_FILE_BYTES) {
    throw new Error('Certificate file must be 10 MB or smaller.');
  }
  if (file.type && !ALLOWED_CERTIFICATE_MIME_TYPES.has(file.type)) {
    throw new Error('Unsupported format. Upload a PDF, PNG, JPEG, or WebP certificate.');
  }

  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) {
    throw new Error('Sign in with your account before uploading certificates to IPFS.');
  }

  const formData = new FormData();
  formData.append('file', file);
  if (credentialId) {
    formData.append('credentialId', credentialId);
  }

  const res = await fetch('/api/ipfs/pin-file', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    body: formData,
  });

  const payload = (await res.json().catch(() => ({}))) as Partial<FilePinResult> & {
    error?: string;
  };
  if (!res.ok || !payload.cid || !payload.sha256) {
    throw new Error(payload.error || `Failed to upload certificate to IPFS (${res.status}).`);
  }

  return {
    cid: payload.cid,
    ipfsUri: payload.ipfsUri || `ipfs://${payload.cid}`,
    gatewayUrl: payload.gatewayUrl || `https://gateway.pinata.cloud/ipfs/${payload.cid}`,
    sha256: payload.sha256,
    fileName: payload.fileName || file.name,
    mimeType: payload.mimeType || file.type || 'application/octet-stream',
    sizeBytes: payload.sizeBytes ?? file.size,
    pinnedAt: payload.pinnedAt || new Date().toISOString(),
  };
}

export async function fetchCredentialFromIpfs(cid: string): Promise<IpfsFetchResult> {
  const cleanCid = cid.trim().replace(/^ipfs:\/\//, '');
  const res = await fetch(`/api/ipfs/${encodeURIComponent(cleanCid)}`);
  const payload = (await res.json().catch(() => ({}))) as Partial<IpfsFetchResult> & {
    error?: string;
  };
  if (!res.ok || !payload.envelope) {
    throw new Error(payload.error || `Unable to retrieve CID from IPFS (${res.status}).`);
  }

  return {
    cid: payload.cid || cleanCid,
    gatewayUrl: payload.gatewayUrl || `https://gateway.pinata.cloud/ipfs/${cleanCid}`,
    envelope: payload.envelope,
  };
}
