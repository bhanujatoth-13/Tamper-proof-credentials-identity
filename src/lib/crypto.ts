import type {
  CredentialRecord,
  SignableCredentialPayload,
  SignedCredentialEnvelope,
  StoredIssuerKeyBackup,
  VerificationResult,
} from '../types';

const LOCAL_KEY_PREFIX = 'signet_ecdsa_privkey_v1_';

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const normalized = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return bytesToHex(new Uint8Array(digest));
}

// Deterministic canonical JSON serializer: recursively sorts object keys
// so identical credential data always produces the exact same SHA-256 digest.
export function canonicalizeValue(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>).sort()) {
    sorted[key] = canonicalizeValue((value as Record<string, unknown>)[key]);
  }
  return sorted;
}

export function canonicalizePayload(payload: SignableCredentialPayload): string {
  const normalizedClaims: Record<string, string> = {};
  for (const key of Object.keys(payload.claims || {}).sort()) {
    normalizedClaims[key] = String(payload.claims[key]);
  }
  const canonicalObj = canonicalizeValue({
    credentialId: payload.credentialId,
    schemaType: payload.schemaType,
    title: payload.title,
    issuerId: payload.issuerId,
    issuerDid: payload.issuerDid,
    issuerName: payload.issuerName,
    issuerOrg: payload.issuerOrg,
    holderName: payload.holderName,
    holderDid: payload.holderDid,
    summary: payload.summary,
    claims: normalizedClaims,
    issuedAt: payload.issuedAt,
    expiresAt: payload.expiresAt,
  });
  return JSON.stringify(canonicalObj);
}

export async function computePublicKeyFingerprint(x: string, y: string): Promise<string> {
  // RFC 7638-style canonical EC JWK thumbprint material
  const jwkCanonical = JSON.stringify({ crv: 'P-256', kty: 'EC', x, y });
  const hash = await sha256Hex(jwkCanonical);
  return hash.slice(0, 32);
}

export interface GeneratedIssuerMaterial {
  issuerId: string;
  did: string;
  keyFingerprint: string;
  publicKeyX: string;
  publicKeyY: string;
  publicKeyJwk: { kty: 'EC'; crv: 'P-256'; x: string; y: string };
  privateKeyJwk: JsonWebKey;
}

export async function generateIssuerKeypair(): Promise<GeneratedIssuerMaterial> {
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );

  const privateKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
  const publicKeyExport = await crypto.subtle.exportKey('jwk', keyPair.publicKey);

  if (!publicKeyExport.x || !publicKeyExport.y) {
    throw new Error('Failed to export ECDSA P-256 public coordinates.');
  }

  const keyFingerprint = await computePublicKeyFingerprint(publicKeyExport.x, publicKeyExport.y);
  const issuerId = `iss_${keyFingerprint.slice(0, 12)}`;
  const did = `did:signet:${keyFingerprint.slice(0, 24)}`;

  return {
    issuerId,
    did,
    keyFingerprint,
    publicKeyX: publicKeyExport.x,
    publicKeyY: publicKeyExport.y,
    publicKeyJwk: {
      kty: 'EC',
      crv: 'P-256',
      x: publicKeyExport.x,
      y: publicKeyExport.y,
    },
    privateKeyJwk,
  };
}

export function generateCredentialId(): string {
  const random = new Uint8Array(6);
  crypto.getRandomValues(random);
  const suffix = bytesToHex(random).toUpperCase();
  const year = new Date().getUTCFullYear();
  return `SGN-${year}-${suffix}`;
}

export function savePrivateKeyLocal(issuerId: string, privateKeyJwk: JsonWebKey): void {
  localStorage.setItem(`${LOCAL_KEY_PREFIX}${issuerId}`, JSON.stringify(privateKeyJwk));
}

export function loadPrivateKeyLocal(issuerId: string): JsonWebKey | null {
  try {
    const raw = localStorage.getItem(`${LOCAL_KEY_PREFIX}${issuerId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as JsonWebKey;
    if (parsed.kty === 'EC' && parsed.crv === 'P-256' && parsed.d) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function hasPrivateKeyLocal(issuerId: string): boolean {
  return loadPrivateKeyLocal(issuerId) !== null;
}

export function removePrivateKeyLocal(issuerId: string): void {
  localStorage.removeItem(`${LOCAL_KEY_PREFIX}${issuerId}`);
}

export async function verifyKeyMatchesPublic(
  privateKeyJwk: JsonWebKey,
  expectedX: string,
  expectedY: string
): Promise<boolean> {
  return privateKeyJwk.kty === 'EC' && privateKeyJwk.crv === 'P-256' && privateKeyJwk.x === expectedX && privateKeyJwk.y === expectedY && Boolean(privateKeyJwk.d);
}

export async function signCredentialPayload(
  privateKeyJwk: JsonWebKey,
  payload: SignableCredentialPayload
): Promise<{ canonicalJson: string; canonicalDigest: string; signature: string }> {
  const canonicalJson = canonicalizePayload(payload);
  const canonicalDigest = await sha256Hex(canonicalJson);

  const privateKey = await crypto.subtle.importKey(
    'jwk',
    privateKeyJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  const data = new TextEncoder().encode(canonicalJson);
  const signatureBuffer = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    data
  );

  return {
    canonicalJson,
    canonicalDigest,
    signature: bytesToBase64Url(new Uint8Array(signatureBuffer)),
  };
}

export function recordToEnvelope(record: CredentialRecord): SignedCredentialEnvelope {
  return {
    context: ['https://www.w3.org/ns/credentials/v2'],
    type: ['VerifiableCredential', 'SignetCredential'],
    credential: {
      credentialId: record.credentialId,
      schemaType: record.schemaType,
      title: record.title,
      issuerId: record.issuerId,
      issuerDid: record.issuerDid,
      issuerName: record.issuerName,
      issuerOrg: record.issuerOrg,
      holderName: record.holderName,
      holderDid: record.holderDid,
      summary: record.summary,
      claims: { ...record.claims },
      issuedAt: record.issuedAt,
      expiresAt: record.expiresAt,
    },
    proof: {
      type: 'EcdsaP256Signature2026',
      algorithm: 'ES256',
      verificationMethod: `${record.issuerDid}#key-1`,
      canonicalDigest: record.canonicalDigest,
      signature: record.signature,
      keyFingerprint: record.keyFingerprint,
      publicKeyJwk: {
        kty: 'EC',
        crv: 'P-256',
        x: record.publicKeyX,
        y: record.publicKeyY,
      },
    },
  };
}

export async function verifyCredentialEnvelope(
  envelope: SignedCredentialEnvelope,
  registryState?: {
    issuerExists: boolean;
    issuerKeyMatches: boolean;
    issuerStatus: 'active' | 'rotated' | null;
    revoked: boolean;
    revocationReason: string;
  }
): Promise<VerificationResult> {
  try {
    if (!envelope?.credential || !envelope?.proof?.publicKeyJwk) {
      return {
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
        errorMessage: 'JSON does not match the Signet Verifiable Credential envelope schema.',
      };
    }

    const canonicalJson = canonicalizePayload(envelope.credential);
    const computedDigest = await sha256Hex(canonicalJson);
    const claimedDigest = String(envelope.proof.canonicalDigest || '');
    const digestMatches = computedDigest === claimedDigest;

    const { x, y } = envelope.proof.publicKeyJwk;
    const computedFingerprint = x && y ? await computePublicKeyFingerprint(x, y) : '';
    const keyFingerprintMatches =
      Boolean(computedFingerprint) && computedFingerprint === envelope.proof.keyFingerprint;

    let signatureValid = false;
    if (x && y && envelope.proof.signature) {
      try {
        const publicKey = await crypto.subtle.importKey(
          'jwk',
          { kty: 'EC', crv: 'P-256', x, y, ext: true },
          { name: 'ECDSA', namedCurve: 'P-256' },
          false,
          ['verify']
        );
        const sigBytes = base64UrlToBytes(envelope.proof.signature);
        const dataBytes = new TextEncoder().encode(canonicalJson);
        signatureValid = await crypto.subtle.verify(
          { name: 'ECDSA', hash: 'SHA-256' },
          publicKey,
          toArrayBuffer(sigBytes),
          toArrayBuffer(dataBytes)
        );
      } catch {
        signatureValid = false;
      }
    }

    const expiresAt = envelope.credential.expiresAt;
    let expired = false;
    if (expiresAt) {
      const expTime = Date.parse(expiresAt);
      if (!Number.isNaN(expTime)) {
        expired = expTime < Date.now();
      }
    }

    const issuerBoundInRegistry = registryState
      ? registryState.issuerExists && registryState.issuerKeyMatches
      : null;
    const issuerKeyActive = registryState
      ? registryState.issuerStatus === 'active'
      : null;
    const revoked = registryState ? registryState.revoked : false;
    const revocationReason = registryState ? registryState.revocationReason : '';

    const registryOk =
      registryState === undefined ||
      (registryState.issuerExists &&
        registryState.issuerKeyMatches &&
        !registryState.revoked);

    const overallValid =
      digestMatches && signatureValid && keyFingerprintMatches && !expired && !revoked && registryOk;

    return {
      overallValid,
      digestMatches,
      signatureValid,
      keyFingerprintMatches,
      issuerBoundInRegistry,
      issuerKeyActive,
      revoked,
      revocationReason,
      expired,
      computedDigest,
      claimedDigest,
      computedFingerprint,
      canonicalJson,
      errorMessage: null,
    };
  } catch (err) {
    return {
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
      errorMessage: err instanceof Error ? err.message : 'Unable to parse or verify credential.',
    };
  }
}

export function buildKeyBackup(
  issuer: {
    issuerId: string;
    did: string;
    keyFingerprint: string;
    displayName: string;
    organization: string;
    publicKeyX: string;
    publicKeyY: string;
  },
  privateKeyJwk: JsonWebKey
): StoredIssuerKeyBackup {
  return {
    format: 'signet-key-backup-v1',
    issuerId: issuer.issuerId,
    did: issuer.did,
    keyFingerprint: issuer.keyFingerprint,
    displayName: issuer.displayName,
    organization: issuer.organization,
    exportedAt: new Date().toISOString(),
    privateKeyJwk,
    publicKeyJwk: {
      kty: 'EC',
      crv: 'P-256',
      x: issuer.publicKeyX,
      y: issuer.publicKeyY,
    },
  };
}

// Generates a genuine in-browser ECDSA-signed credential so visitors can immediately
// experience cryptographic verification and tamper detection before signing in.
export async function createInteractiveSampleEnvelope(): Promise<SignedCredentialEnvelope> {
  const key = await generateIssuerKeypair();
  const today = new Date().toISOString().slice(0, 10);
  const nextYear = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const payload: SignableCredentialPayload = {
    credentialId: generateCredentialId(),
    schemaType: 'academic',
    title: 'Bachelor of Science in Computer Science',
    issuerId: key.issuerId,
    issuerDid: key.did,
    issuerName: 'Office of the Registrar',
    issuerOrg: 'Northbridge Institute of Technology',
    holderName: 'Elena Vance',
    holderDid: 'did:signet:holder_91c4a82f1b0d',
    summary: 'Conferred with First-Class Honors upon completion of accredited degree requirements.',
    claims: {
      Degree: 'B.Sc. Computer Science',
      Honors: 'Magna Cum Laude',
      GPA: '3.88 / 4.00',
      Cohort: '2026',
    },
    issuedAt: today,
    expiresAt: nextYear,
  };

  const { canonicalDigest, signature } = await signCredentialPayload(key.privateKeyJwk, payload);

  return {
    context: ['https://www.w3.org/ns/credentials/v2'],
    type: ['VerifiableCredential', 'SignetCredential'],
    credential: payload,
    proof: {
      type: 'EcdsaP256Signature2026',
      algorithm: 'ES256',
      verificationMethod: `${key.did}#key-1`,
      canonicalDigest,
      signature,
      keyFingerprint: key.keyFingerprint,
      publicKeyJwk: key.publicKeyJwk,
    },
  };
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
