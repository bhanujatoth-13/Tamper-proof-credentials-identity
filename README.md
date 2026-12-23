# Signet — Tamper-Proof Credentials & Decentralized Identity

Built for the **IIT Hyderabad Blockchain Hackathon**, Signet lets institutions issue, hold, revoke, and cryptographically verify tamper-proof digital credentials backed by:

- **Frontend & API**: Next.js (App Router), React 19, TypeScript, Tailwind CSS v4
- **Cryptography**: Browser-side Web Crypto API (`ECDSA P-256 / SHA-256`, canonical JSON digests)
- **Blockchain**: Polygon Amoy Testnet (`80002`, default) + Ethereum Sepolia (`11155111`) via **Ethers.js v6**, **RainbowKit v2**, **Wagmi v2**, and **Viem**
- **Smart Contract**: `contracts/SignetRegistry.sol` (Solidity `^0.8.24`, Remix IDE / Hardhat ready)
- **Decentralized Storage**: **IPFS via Pinata** (`/api/ipfs/pin`, `/api/ipfs/pin-file`, `/api/ipfs/[cid]`)
- **Registry & Auth**: Firebase Authentication (Google Sign-In) + Cloud Firestore with hardened security rules (`firestore.rules`)

## Key Features

- **Browser-Custodied Issuer DIDs**: Generate ECDSA P-256 keypairs locally; only public JWK coordinates and fingerprints are stored in Firestore.
- **Canonical Credential Signing**: Deterministic JSON canonicalization + SHA-256 digest + ES256 signature with QR verification links (`/?verify=<credentialId>`).
- **Interactive Verify & Tamper Lab**: Public verifier (works without signing in) supporting live registry lookups, IPFS CID retrieval, on-chain transaction / smart contract verification, and one-click tamper simulation.
- **Pinata IPFS Uploads**: Upload signed `.vc.json` envelopes or PDF/PNG/JPEG/WebP certificate files (up to 10 MB, magic-byte validated server-side) to receive an IPFS CID and SHA-256 hash.
- **Atomic Revocation Ledger**: Permanently revoke credentials with an append-only audit entry and optional on-chain revocation proof.

## Environment Variables

Copy `.env.example` and configure these secrets in your deployment environment:

| Variable | Required | Description |
| --- | --- | --- |
| `PINATA_JWT` | Optional (for live IPFS) | Server-side Pinata JWT token. Never expose to the client. |
| `PINATA_GATEWAY` | Optional | Dedicated Pinata gateway origin (defaults to `https://gateway.pinata.cloud`). |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | Optional | 32-char hex WalletConnect Cloud project ID for mobile QR pairing in RainbowKit. Browser wallets (MetaMask, Rabby, Brave, Coinbase) work without it. |

## Smart Contract Deployment (`contracts/SignetRegistry.sol`)

1. Open [Remix IDE](https://remix.ethereum.org/) and paste `contracts/SignetRegistry.sol` (or download it from **Networks & IPFS** inside the app).
2. Compile with Solidity `0.8.24`.
3. Select **Injected Provider - MetaMask** on **Polygon Amoy Testnet** (Chain ID `80002`) or **Ethereum Sepolia** (Chain ID `11155111`).
   - Polygon Amoy faucet: https://faucet.polygon.technology/
   - Ethereum Sepolia faucet: https://www.alchemy.com/faucets/ethereum-sepolia
4. Deploy `SignetRegistry` and paste the deployed `0x...` contract address in **Networks & IPFS → Save & Verify Contract**.

The registry works both with a deployed `SignetRegistry.sol` contract (`issue(bytes32, string)` / `verify(bytes32)`) and in zero-deploy calldata mode.

## Local Development & Verification

```bash
npm install
npm run dev      # starts Next.js on http://localhost:3000
npm run lint     # runs tsc --noEmit
npm run build    # production build
npm run start    # starts production server on port 3000
```

Firestore rules can be linted with:

```bash
npx eslint firestore.rules
```

## Notes

- Keep `"overrides": { "qr": "0.5.5" }` in `package.json` so RainbowKit's QR encoder (`cuer`) renders cleanly without `RangeError: invalid border=0`.
- All Pinata secrets (`PINATA_JWT`) remain strictly server-side behind verified Firebase Bearer token authentication.
