# Signet Security Specification (Payload-First TDD)

## 1. Data Invariants
1. **PII Isolation**: User email addresses exist solely inside `users/{userId}` and may only be read or written by the authenticated owner (`request.auth.uid == userId`). Publicly verifiable collections (`issuers`, `credentials`, `revocations`) never contain email addresses or phone numbers.
2. **Identity & Key Binding**: A `credential` document cannot be created unless its referenced `issuerId` exists in `/issuers/{issuerId}`, belongs to `request.auth.uid`, has `status == 'active'`, and its `issuerDid`, `publicKeyX`, `publicKeyY`, and `keyFingerprint` match the issuer document verbatim.
3. **Immutable Cryptographic Proof**: Once a `credential` is created, its `claims`, `canonicalDigest`, `signature`, `publicKeyX`, `publicKeyY`, `issuerDid`, `holderName`, `issuedAt`, and `expiresAt` cannot be modified.
4. **Terminal Revocation & Atomicity**: A `credential` may only transition from `status == 'active'` to `status == 'revoked'`, and ONLY atomically in a batch that creates the corresponding immutable `/revocations/{credentialId}` record (`existsAfter` / `getAfter`). Once revoked, no further updates are permitted.
5. **Immutable Audit Log**: Entries in `/revocations/{credentialId}` cannot be updated or deleted.
6. **Key Rotation Lock**: An `issuer` may only transition from `status == 'active'` to `status == 'rotated'`. Once rotated, it cannot be reactivated or used to issue new credentials.
7. **Zero-Trust List Queries**: Collection `list` queries on `issuers`, `credentials`, and `revocations` must strictly enforce `resource.data.ownerId == request.auth.uid`. Exact-ID `get` lookups are permitted on public verification documents without exposing list enumeration.

## 2. The Dirty Dozen Adversarial Payloads
1. **Self-Assigned Admin**: `POST /users/u1` with `{ role: "admin" }` -> DENIED (`role == 'member'`).
2. **Shadow Field Injection**: `POST /credentials/c1` with `{ isVerified: true }` -> DENIED (`hasOnly`).
3. **Owner Spoofing**: `POST /issuers/i1` with `{ ownerId: "other-uid" }` -> DENIED (`ownerId == request.auth.uid`).
4. **Unverified Email Write**: `POST /issuers/i1` with `email_verified: false` -> DENIED (`email_verified == true`).
5. **Orphaned Credential**: `POST /credentials/c1` referencing non-existent `issuerId: "fake"` -> DENIED (`exists` + `get`).
6. **Key Substitution Attack**: `POST /credentials/c1` referencing valid `issuerId` owned by caller but supplying forged `publicKeyX` -> DENIED (`issuer.data.publicKeyX == incoming().publicKeyX`).
7. **Post-Issuance Claim Tamper**: `PATCH /credentials/c1` modifying `claims` or `holderName` -> DENIED (`affectedKeys().hasOnly(['status','revocationReason','revokedAt','updatedAt'])`).
8. **Unlogged Revocation (Broken Atomicity)**: `PATCH /credentials/c1` setting `status: 'revoked'` without creating `/revocations/c1` in the same batch -> DENIED (`existsAfter`).
9. **Re-activating a Revoked Credential**: `PATCH /credentials/c1` transitioning `status: 'revoked'` back to `'active'` -> DENIED (terminal state lock `existing().status == 'active'`).
10. **Deleting Audit Evidence**: `DELETE /revocations/c1` by credential owner -> DENIED (`allow delete: if false`).
11. **Unscoped List Scraping**: `LIST /credentials` without `where('ownerId', '==', auth.uid)` -> DENIED (`resource.data.ownerId == request.auth.uid`).
12. **ID & Payload Poisoning**: `POST /credentials/<1.5KB-junk-id>` or `canonicalDigest: "not-a-hex-hash"` -> DENIED (`isValidId` + `matches('^[a-f0-9]{64}$')`).
