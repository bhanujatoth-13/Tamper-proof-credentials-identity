import { NextResponse, type NextRequest } from 'next/server';
import {
  CID_PATTERN,
  CREDENTIAL_ID_PATTERN,
  DIGEST_PATTERN,
  resolveGatewayOrigin,
  verifyFirebaseBearerToken,
} from '../../../../lib/server/ipfs-utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 256 * 1024;

export async function POST(req: NextRequest) {
  const isAuthenticated = await verifyFirebaseBearerToken(req.headers.get('authorization'));
  if (!isAuthenticated) {
    return NextResponse.json(
      { error: 'Sign in with your verified account before pinning credentials to IPFS.' },
      { status: 401 }
    );
  }

  const jwt = (process.env.PINATA_JWT || '').trim();
  if (!jwt) {
    return NextResponse.json(
      {
        error:
          'Pinata IPFS is not configured yet. Add PINATA_JWT in AI Studio Settings → Secrets to pin live credential envelopes.',
      },
      { status: 503 }
    );
  }

  const rawText = await req.text();
  if (Buffer.byteLength(rawText, 'utf8') > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: 'Credential envelope exceeds maximum size (256 KB).' },
      { status: 413 }
    );
  }

  let body: { envelope?: unknown } | null = null;
  try {
    body = JSON.parse(rawText) as { envelope?: unknown };
  } catch {
    return NextResponse.json({ error: 'Malformed JSON body.' }, { status: 400 });
  }

  const envelope = body?.envelope as {
    credential?: { credentialId?: string };
    proof?: { canonicalDigest?: string; signature?: string };
  } | null;

  if (
    !envelope ||
    typeof envelope !== 'object' ||
    !envelope.credential ||
    !envelope.proof ||
    typeof envelope.credential.credentialId !== 'string' ||
    !CREDENTIAL_ID_PATTERN.test(envelope.credential.credentialId) ||
    typeof envelope.proof.canonicalDigest !== 'string' ||
    !DIGEST_PATTERN.test(envelope.proof.canonicalDigest) ||
    typeof envelope.proof.signature !== 'string'
  ) {
    return NextResponse.json(
      { error: 'Invalid Signet Verifiable Credential envelope payload.' },
      { status: 400 }
    );
  }

  try {
    const pinataRes = await fetch('https://api.pinata.cloud/pinning/pinJSONToIPFS', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${jwt}`,
      },
      body: JSON.stringify({
        pinataOptions: { cidVersion: 1 },
        pinataMetadata: {
          name: `signet-${envelope.credential.credentialId}.vc.json`,
          keyvalues: {
            app: 'signet',
            credentialId: envelope.credential.credentialId,
            canonicalDigest: envelope.proof.canonicalDigest,
          },
        },
        pinataContent: envelope,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
    });

    if (!pinataRes.ok) {
      const text = await pinataRes.text();
      return NextResponse.json(
        {
          error:
            pinataRes.status === 401
              ? 'Pinata rejected the configured PINATA_JWT token. Verify your token permissions.'
              : `Pinata pinning failed (${pinataRes.status}): ${text.slice(0, 200)}`,
        },
        { status: pinataRes.status === 401 ? 401 : 502 }
      );
    }

    const data = (await pinataRes.json()) as { IpfsHash?: string; Timestamp?: string };
    if (!data.IpfsHash || !CID_PATTERN.test(data.IpfsHash)) {
      return NextResponse.json({ error: 'Pinata returned an invalid IPFS CID.' }, { status: 502 });
    }

    const gateway = resolveGatewayOrigin();
    return NextResponse.json({
      cid: data.IpfsHash,
      ipfsUri: `ipfs://${data.IpfsHash}`,
      gatewayUrl: `${gateway}/ipfs/${data.IpfsHash}`,
      pinnedAt: data.Timestamp || new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to reach Pinata API.' },
      { status: 502 }
    );
  }
}
