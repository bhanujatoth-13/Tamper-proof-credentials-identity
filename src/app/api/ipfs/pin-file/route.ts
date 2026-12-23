import crypto from 'crypto';
import { NextResponse, type NextRequest } from 'next/server';
import {
  CID_PATTERN,
  CREDENTIAL_ID_PATTERN,
  resolveGatewayOrigin,
  verifyFirebaseBearerToken,
} from '../../../../lib/server/ipfs-utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

interface DetectedFileType {
  mimeType: string;
  extension: string;
}

function detectAllowedFileType(buffer: Buffer): DetectedFileType | null {
  if (buffer.length < 12) return null;

  // PDF: "%PDF-"
  if (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return { mimeType: 'application/pdf', extension: 'pdf' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', extension: 'png' };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', extension: 'jpg' };
  }

  // WebP: "RIFF"...."WEBP"
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { mimeType: 'image/webp', extension: 'webp' };
  }

  return null;
}

function sanitizeFileName(rawName: string, extension: string): string {
  const baseName = rawName.split(/[/\\]/).pop() || 'certificate';
  const withoutExt = baseName.replace(/\.[^/.]+$/, '');
  const clean = withoutExt
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `${clean || 'certificate'}.${extension}`;
}

export async function POST(req: NextRequest) {
  const isAuthenticated = await verifyFirebaseBearerToken(req.headers.get('authorization'));
  if (!isAuthenticated) {
    return NextResponse.json(
      { error: 'Sign in with your verified account before uploading certificates to IPFS.' },
      { status: 401 }
    );
  }

  const jwt = (process.env.PINATA_JWT || '').trim();
  if (!jwt) {
    return NextResponse.json(
      {
        error:
          'Pinata IPFS is not configured yet. Add PINATA_JWT in AI Studio Settings → Secrets to upload live certificates.',
      },
      { status: 503 }
    );
  }

  const contentLengthHeader = req.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (!Number.isNaN(declaredLength) && declaredLength > MAX_FILE_BYTES + 256 * 1024) {
      return NextResponse.json(
        { error: 'Certificate file exceeds the 10 MB upload limit.' },
        { status: 413 }
      );
    }
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { error: 'Expected multipart/form-data containing a certificate file.' },
      { status: 400 }
    );
  }

  const fileEntry = formData.get('file');
  if (!(fileEntry instanceof File)) {
    return NextResponse.json({ error: 'No certificate file was provided.' }, { status: 400 });
  }

  if (fileEntry.size === 0) {
    return NextResponse.json({ error: 'Uploaded file is empty.' }, { status: 400 });
  }

  if (fileEntry.size > MAX_FILE_BYTES) {
    return NextResponse.json(
      { error: 'Certificate file exceeds the 10 MB upload limit.' },
      { status: 413 }
    );
  }

  const rawCredentialId = formData.get('credentialId');
  const credentialId =
    typeof rawCredentialId === 'string' && rawCredentialId.trim()
      ? rawCredentialId.trim()
      : undefined;
  if (credentialId && !CREDENTIAL_ID_PATTERN.test(credentialId)) {
    return NextResponse.json({ error: 'Invalid credential ID format.' }, { status: 400 });
  }

  const bytes = Buffer.from(await fileEntry.arrayBuffer());
  if (bytes.byteLength > MAX_FILE_BYTES) {
    return NextResponse.json(
      { error: 'Certificate file exceeds the 10 MB upload limit.' },
      { status: 413 }
    );
  }

  const detected = detectAllowedFileType(bytes);
  if (!detected) {
    return NextResponse.json(
      {
        error:
          'Unsupported file format. Upload a valid PDF, PNG, JPEG, or WebP certificate image.',
      },
      { status: 415 }
    );
  }

  const safeName = sanitizeFileName(fileEntry.name, detected.extension);
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');

  const pinataForm = new FormData();
  const safeBlob = new Blob([bytes], { type: detected.mimeType });
  pinataForm.append('file', safeBlob, safeName);
  pinataForm.append('pinataOptions', JSON.stringify({ cidVersion: 1 }));
  pinataForm.append(
    'pinataMetadata',
    JSON.stringify({
      name: credentialId ? `signet-${credentialId}-${safeName}` : `signet-${safeName}`,
      keyvalues: {
        app: 'signet',
        kind: 'certificate-file',
        sha256,
        ...(credentialId ? { credentialId } : {}),
      },
    })
  );

  try {
    const pinataRes = await fetch('https://api.pinata.cloud/pinning/pinFileToIPFS', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${jwt}`,
      },
      body: pinataForm,
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
    });

    if (!pinataRes.ok) {
      const errorText = await pinataRes.text();
      return NextResponse.json(
        {
          error:
            pinataRes.status === 401
              ? 'Pinata rejected the configured PINATA_JWT token. Verify your pinning permissions.'
              : `Pinata file upload failed (${pinataRes.status}): ${errorText.slice(0, 180)}`,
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
      sha256,
      fileName: safeName,
      mimeType: detected.mimeType,
      sizeBytes: bytes.byteLength,
      pinnedAt: data.Timestamp || new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to reach Pinata API.' },
      { status: 502 }
    );
  }
}
