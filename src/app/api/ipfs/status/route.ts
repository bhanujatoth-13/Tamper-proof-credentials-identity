import { NextResponse } from 'next/server';
import { resolveGatewayOrigin } from '../../../../lib/server/ipfs-utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const configured = Boolean(process.env.PINATA_JWT && process.env.PINATA_JWT.trim().length > 10);
  const gateway = resolveGatewayOrigin();

  return NextResponse.json({
    configured,
    gateway,
    provider: 'Pinata',
  });
}
