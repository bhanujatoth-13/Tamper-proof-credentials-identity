import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  SCHEMA_LIMITS,
  type CredentialRecord,
  type IssuerIdentity,
  type RevocationRecord,
  type SignableCredentialPayload,
} from '../types';
import {
  generateCredentialId,
  generateIssuerKeypair,
  savePrivateKeyLocal,
  signCredentialPayload,
} from './crypto';
import { db, handleFirestoreError, OperationType } from './firebase';

function clamp(value: string, max: number): string {
  return value.trim().slice(0, max);
}

function sanitizeEntityId(value: string): string {
  return value.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, SCHEMA_LIMITS.entityIdMax);
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    const displayName = clamp(user.displayName || user.email?.split('@')[0] || 'Signet User', SCHEMA_LIMITS.displayNameMax);
    const email = clamp(user.email || '', SCHEMA_LIMITS.emailMax);

    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        role: 'member',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data();
      if (existing.displayName !== displayName || existing.email !== email) {
        await updateDoc(ref, {
          displayName,
          email,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listMyIssuers(ownerId: string): Promise<IssuerIdentity[]> {
  const path = 'issuers';
  try {
    const q = query(collection(db, path), where('ownerId', '==', ownerId), limit(50));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => d.data() as IssuerIdentity);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getIssuerById(issuerId: string): Promise<IssuerIdentity | null> {
  const cleanId = sanitizeEntityId(issuerId);
  if (!cleanId) return null;
  const path = `issuers/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'issuers', cleanId));
    return snap.exists() ? (snap.data() as IssuerIdentity) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createIssuerIdentity(
  ownerId: string,
  input: { displayName: string; organization: string; roleTitle: string }
): Promise<IssuerIdentity> {
  const displayName = clamp(input.displayName, SCHEMA_LIMITS.displayNameMax);
  const organization = clamp(input.organization, SCHEMA_LIMITS.organizationMax);
  const roleTitle = clamp(input.roleTitle, SCHEMA_LIMITS.roleTitleMax);

  if (!displayName || !organization) {
    throw new Error('Display name and organization are required.');
  }

  const keyMaterial = await generateIssuerKeypair();
  const path = `issuers/${keyMaterial.issuerId}`;

  const docData = {
    issuerId: keyMaterial.issuerId,
    did: keyMaterial.did,
    displayName,
    organization,
    roleTitle,
    publicKeyX: keyMaterial.publicKeyX,
    publicKeyY: keyMaterial.publicKeyY,
    keyFingerprint: keyMaterial.keyFingerprint,
    status: 'active' as const,
    ownerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'issuers', keyMaterial.issuerId), docData);
    // Keep private key strictly in local browser custody; never uploaded to Firestore.
    savePrivateKeyLocal(keyMaterial.issuerId, keyMaterial.privateKeyJwk);
    return {
      ...docData,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function rotateIssuerKey(issuerId: string): Promise<void> {
  const path = `issuers/${issuerId}`;
  try {
    await updateDoc(doc(db, 'issuers', issuerId), {
      status: 'rotated',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateIssuerMetadata(
  issuerId: string,
  input: { displayName: string; organization: string; roleTitle: string }
): Promise<void> {
  const path = `issuers/${issuerId}`;
  try {
    await updateDoc(doc(db, 'issuers', issuerId), {
      displayName: clamp(input.displayName, SCHEMA_LIMITS.displayNameMax),
      organization: clamp(input.organization, SCHEMA_LIMITS.organizationMax),
      roleTitle: clamp(input.roleTitle, SCHEMA_LIMITS.roleTitleMax),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listMyCredentials(ownerId: string): Promise<CredentialRecord[]> {
  const path = 'credentials';
  try {
    const q = query(collection(db, path), where('ownerId', '==', ownerId), limit(50));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => d.data() as CredentialRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getCredentialById(credentialId: string): Promise<CredentialRecord | null> {
  const cleanId = sanitizeEntityId(credentialId);
  if (!cleanId) return null;
  const path = `credentials/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'credentials', cleanId));
    return snap.exists() ? (snap.data() as CredentialRecord) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function issueSignedCredential(
  ownerId: string,
  issuer: IssuerIdentity,
  privateKeyJwk: JsonWebKey,
  input: {
    schemaType: CredentialRecord['schemaType'];
    title: string;
    holderName: string;
    holderDid: string;
    summary: string;
    claims: Record<string, string>;
    expiresAt: string;
  }
): Promise<CredentialRecord> {
  const credentialId = generateCredentialId();
  const issuedAt = new Date().toISOString().slice(0, 10);

  const sanitizedClaims: Record<string, string> = {};
  const entries = Object.entries(input.claims).slice(0, SCHEMA_LIMITS.maxClaims);
  for (const [k, v] of entries) {
    const cleanKey = clamp(k, SCHEMA_LIMITS.claimKeyMax);
    const cleanVal = clamp(String(v), SCHEMA_LIMITS.claimValueMax);
    if (cleanKey && cleanVal) {
      sanitizedClaims[cleanKey] = cleanVal;
    }
  }

  const payload: SignableCredentialPayload = {
    credentialId,
    schemaType: input.schemaType,
    title: clamp(input.title, SCHEMA_LIMITS.titleMax),
    issuerId: issuer.issuerId,
    issuerDid: issuer.did,
    issuerName: issuer.displayName,
    issuerOrg: issuer.organization,
    holderName: clamp(input.holderName, SCHEMA_LIMITS.holderNameMax),
    holderDid: clamp(input.holderDid, SCHEMA_LIMITS.holderDidMax),
    summary: clamp(input.summary, SCHEMA_LIMITS.summaryMax),
    claims: sanitizedClaims,
    issuedAt,
    expiresAt: clamp(input.expiresAt, 40),
  };

  if (payload.title.length < SCHEMA_LIMITS.titleMin) {
    throw new Error('Credential title must be at least 2 characters.');
  }
  if (!payload.holderName) {
    throw new Error('Holder name is required.');
  }

  const { canonicalDigest, signature } = await signCredentialPayload(privateKeyJwk, payload);

  const recordData = {
    ...payload,
    canonicalDigest,
    signature,
    publicKeyX: issuer.publicKeyX,
    publicKeyY: issuer.publicKeyY,
    keyFingerprint: issuer.keyFingerprint,
    status: 'active' as const,
    revocationReason: '',
    ownerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const path = `credentials/${credentialId}`;
  try {
    await setDoc(doc(db, 'credentials', credentialId), recordData);
    return {
      ...recordData,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveCredentialIpfsCid(
  credentialId: string,
  ipfsCid: string
): Promise<void> {
  const path = `credentials/${credentialId}`;
  try {
    await updateDoc(doc(db, 'credentials', credentialId), {
      ipfsCid: clamp(ipfsCid, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveCredentialChainAnchor(
  credentialId: string,
  input: { txHash: string; chainId: number; walletAddress: string }
): Promise<void> {
  const path = `credentials/${credentialId}`;
  try {
    await updateDoc(doc(db, 'credentials', credentialId), {
      chainTxHash: clamp(input.txHash, 80),
      chainId: String(input.chainId),
      anchorWallet: clamp(input.walletAddress, 48),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function revokeCredentialAtomically(
  ownerId: string,
  credential: CredentialRecord,
  reason: string,
  revokeTxHash?: string
): Promise<void> {
  const cleanReason = clamp(reason, SCHEMA_LIMITS.reasonMax);
  if (cleanReason.length < SCHEMA_LIMITS.reasonMin) {
    throw new Error('Please provide a revocation reason of at least 3 characters.');
  }

  const credRef = doc(db, 'credentials', credential.credentialId);
  const revRef = doc(db, 'revocations', credential.credentialId);
  const batch = writeBatch(db);

  const credUpdate: Record<string, unknown> = {
    status: 'revoked',
    revocationReason: cleanReason,
    revokedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (revokeTxHash && /^0x[a-fA-F0-9]{64}$/.test(revokeTxHash)) {
    credUpdate.revokeTxHash = revokeTxHash;
  }

  batch.update(credRef, credUpdate);

  batch.set(revRef, {
    credentialId: credential.credentialId,
    credentialTitle: credential.title,
    issuerId: credential.issuerId,
    issuerDid: credential.issuerDid,
    reason: cleanReason,
    ownerId,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `credentials/${credential.credentialId}`);
  }
}

export async function getRevocationById(credentialId: string): Promise<RevocationRecord | null> {
  const cleanId = sanitizeEntityId(credentialId);
  if (!cleanId) return null;
  const path = `revocations/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'revocations', cleanId));
    return snap.exists() ? (snap.data() as RevocationRecord) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listMyRevocations(ownerId: string): Promise<RevocationRecord[]> {
  const path = 'revocations';
  try {
    const q = query(collection(db, path), where('ownerId', '==', ownerId), limit(50));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => d.data() as RevocationRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function formatFirestoreDate(value: unknown): string {
  if (!value) return '—';
  if (value instanceof Date) {
    return value.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    }
    return value;
  }
  return '—';
}
