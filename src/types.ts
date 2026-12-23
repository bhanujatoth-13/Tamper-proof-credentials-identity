export type CredentialSchemaType =
  | 'academic'
  | 'employment'
  | 'clearance'
  | 'license'
  | 'membership'
  | 'custom';

export type CredentialStatus = 'active' | 'revoked';
export type IssuerStatus = 'active' | 'rotated';

export type AppView =
  | 'overview'
  | 'vault'
  | 'issue'
  | 'issuers'
  | 'verify'
  | 'revocations'
  | 'network';

// Blueprint-synced validation bounds and patterns
export const SCHEMA_LIMITS = {
  entityIdMin: 4,
  entityIdMax: 64,
  displayNameMax: 100,
  organizationMax: 120,
  roleTitleMax: 100,
  titleMin: 2,
  titleMax: 120,
  holderNameMax: 120,
  holderDidMax: 160,
  summaryMax: 400,
  maxClaims: 12,
  claimKeyMax: 48,
  claimValueMax: 200,
  reasonMin: 3,
  reasonMax: 300,
  emailMax: 160,
  entityIdPattern: /^[a-zA-Z0-9_-]+$/,
  didPattern: /^did:signet:[a-zA-Z0-9_-]+$/,
  digestPattern: /^[a-f0-9]{64}$/,
  b64UrlPattern: /^[A-Za-z0-9_-]+$/,
  fingerprintPattern: /^[a-f0-9]+$/,
} as const;

export const SCHEMA_LABELS: Record<CredentialSchemaType, string> = {
  academic: 'Academic Degree',
  employment: 'Employment Verification',
  clearance: 'Security Clearance',
  license: 'Professional License',
  membership: 'Membership Pass',
  custom: 'Custom Schema',
};

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: 'member';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface IssuerIdentity {
  issuerId: string;
  did: string;
  displayName: string;
  organization: string;
  roleTitle: string;
  publicKeyX: string;
  publicKeyY: string;
  keyFingerprint: string;
  status: IssuerStatus;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CredentialRecord {
  credentialId: string;
  schemaType: CredentialSchemaType;
  title: string;
  issuerId: string;
  issuerDid: string;
  issuerName: string;
  issuerOrg: string;
  holderName: string;
  holderDid: string;
  summary: string;
  claims: Record<string, string>;
  canonicalDigest: string;
  signature: string;
  publicKeyX: string;
  publicKeyY: string;
  keyFingerprint: string;
  status: CredentialStatus;
  revocationReason: string;
  issuedAt: string;
  expiresAt: string;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  revokedAt?: unknown;
  ipfsCid?: string;
  chainTxHash?: string;
  chainId?: string;
  anchorWallet?: string;
  revokeTxHash?: string;
}

export interface RevocationRecord {
  credentialId: string;
  credentialTitle: string;
  issuerId: string;
  issuerDid: string;
  reason: string;
  ownerId: string;
  createdAt?: unknown;
}

// The exact payload covered by the canonical SHA-256 digest and ECDSA P-256 signature.
// Changing even one character of any field invalidates the cryptographic proof.
export interface SignableCredentialPayload {
  credentialId: string;
  schemaType: CredentialSchemaType;
  title: string;
  issuerId: string;
  issuerDid: string;
  issuerName: string;
  issuerOrg: string;
  holderName: string;
  holderDid: string;
  summary: string;
  claims: Record<string, string>;
  issuedAt: string;
  expiresAt: string;
}

export interface SignedCredentialEnvelope {
  context: string[];
  type: string[];
  credential: SignableCredentialPayload;
  proof: {
    type: 'EcdsaP256Signature2026';
    algorithm: 'ES256';
    verificationMethod: string;
    canonicalDigest: string;
    signature: string;
    keyFingerprint: string;
    publicKeyJwk: {
      kty: 'EC';
      crv: 'P-256';
      x: string;
      y: string;
    };
  };
}

export interface VerificationResult {
  overallValid: boolean;
  digestMatches: boolean;
  signatureValid: boolean;
  keyFingerprintMatches: boolean;
  issuerBoundInRegistry: boolean | null; // null if offline/unregistered demo
  issuerKeyActive: boolean | null;
  revoked: boolean;
  revocationReason: string;
  expired: boolean;
  computedDigest: string;
  claimedDigest: string;
  computedFingerprint: string;
  canonicalJson: string;
  errorMessage: string | null;
}

export interface StoredIssuerKeyBackup {
  format: 'signet-key-backup-v1';
  issuerId: string;
  did: string;
  keyFingerprint: string;
  displayName: string;
  organization: string;
  exportedAt: string;
  privateKeyJwk: JsonWebKey;
  publicKeyJwk: {
    kty: 'EC';
    crv: 'P-256';
    x: string;
    y: string;
  };
}
