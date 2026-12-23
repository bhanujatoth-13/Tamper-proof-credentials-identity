import fs from 'fs';
import path from 'path';

export const CID_PATTERN = /^[a-zA-Z0-9]{40,90}$/;
export const CREDENTIAL_ID_PATTERN = /^[a-zA-Z0-9_-]{4,64}$/;
export const DIGEST_PATTERN = /^[a-f0-9]{64}$/;

const ALLOWED_GATEWAY_HOSTS = new Set([
  'gateway.pinata.cloud',
  'ipfs.io',
  'cloudflare-ipfs.com',
  'dweb.link',
]);

export function resolveGatewayOrigin(): string {
  const raw = (process.env.PINATA_GATEWAY || 'https://gateway.pinata.cloud').trim();
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return 'https://gateway.pinata.cloud';
    }
    const isPinataSubdomain = parsed.hostname.endsWith('.mypinata.cloud');
    if (!ALLOWED_GATEWAY_HOSTS.has(parsed.hostname) && !isPinataSubdomain) {
      return 'https://gateway.pinata.cloud';
    }
    return parsed.origin;
  } catch {
    return 'https://gateway.pinata.cloud';
  }
}

function getFirebaseWebApiKey(): string {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw) as { apiKey?: string };
    return parsed.apiKey || '';
  } catch {
    return '';
  }
}

export async function verifyFirebaseBearerToken(authHeader: string | null): Promise<boolean> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const idToken = authHeader.slice(7).trim();
  if (!idToken) return false;

  const apiKey = getFirebaseWebApiKey();
  if (!apiKey) return false;

  try {
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        cache: 'no-store',
        signal: AbortSignal.timeout(8_000),
      }
    );
    if (!verifyRes.ok) return false;
    const data = (await verifyRes.json()) as { users?: Array<{ emailVerified?: boolean }> };
    return Boolean(data.users && data.users.length > 0 && data.users[0].emailVerified === true);
  } catch {
    return false;
  }
}
