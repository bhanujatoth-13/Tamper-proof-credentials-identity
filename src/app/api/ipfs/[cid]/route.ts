import { NextResponse, type NextRequest } from 'next/server';
import { CID_PATTERN, resolveGatewayOrigin } from '../../../../lib/server/ipfs-utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 256 * 1024;

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ cid: string }> }
) {
  const { cid: rawCid } = await context.params;
  const cid = String(rawCid || '').trim();

  if (!CID_PATTERN.test(cid)) {
    return NextResponse.json({ error: 'Invalid IPFS CID format.' }, { status: 400 });
  }

  const gateway = resolveGatewayOrigin();
  const targetUrl = `${gateway}/ipfs/${cid}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const upstream = await fetch(targetUrl, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });

    if (!upstream.ok) {
      return NextResponse.json(
        {
          error:
            upstream.status === 404
              ? 'Credential CID not found on the IPFS gateway yet.'
              : `IPFS gateway responded with HTTP ${upstream.status}.`,
        },
        { status: upstream.status === 404 ? 404 : 502 }
      );
    }

    const text = await upstream.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_BYTES) {
      return NextResponse.json(
        { error: 'IPFS payload exceeds maximum credential size (256 KB).' },
        { status: 413 }
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return NextResponse.json(
        { error: 'Content at this CID is not valid JSON.' },
        { status: 422 }
      );
    }

    return NextResponse.json({
      cid,
      gatewayUrl: targetUrl,
      envelope: parsed,
    });
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'Timed out fetching content from the IPFS gateway.'
        : err instanceof Error
          ? err.message
          : 'Unable to fetch from IPFS gateway.';
    return NextResponse.json({ error: msg }, { status: 502 });
  } finally {
    clearTimeout(timeout);
  }
}
