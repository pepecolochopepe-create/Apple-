import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { storeSettings } from '../db/schema.ts';

const OWNER_TOKEN_PREFIX = 'owner.';
const OWNER_TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

// Ephemeral fallback if DB isn't initialized yet; overridden by OWNER_SESSION_SECRET or DB secret
const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32).toString('hex');
let cachedDbSigningKey: string | null = null;

export async function getOwnerSigningSecret(): Promise<string> {
  const envSecret = process.env['OWNER_SESSION_SECRET']?.trim();
  if (envSecret) return envSecret;
  if (cachedDbSigningKey) return cachedDbSigningKey;

  try {
    const [settings] = await db.select().from(storeSettings).limit(1);
    if (settings) {
      if (settings.ownerSessionSecret) {
        cachedDbSigningKey = settings.ownerSessionSecret;
        return cachedDbSigningKey;
      }
      const generated = crypto.randomBytes(32).toString('hex');
      await db
        .update(storeSettings)
        .set({ ownerSessionSecret: generated })
        .where(eq(storeSettings.id, settings.id));
      const [reloaded] = await db.select().from(storeSettings).limit(1);
      cachedDbSigningKey = reloaded?.ownerSessionSecret || generated;
      return cachedDbSigningKey;
    }
  } catch {
    // Fallback to process-local CSPRNG if DB is unreachable
  }
  return EPHEMERAL_FALLBACK_KEY;
}

export function hashOwnerPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyOwnerPasscodeHash(passcode: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = crypto.scryptSync(passcode, salt, 64);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function verifyEnvOwnerPasscode(passcode: string, envPasscode: string): boolean {
  const a = crypto.createHash('sha256').update(passcode).digest();
  const b = crypto.createHash('sha256').update(envPasscode).digest();
  return crypto.timingSafeEqual(a, b);
}

interface OwnerTokenPayload {
  role: 'owner';
  iat: number;
  exp: number;
  nonce: string;
}

export async function issueOwnerToken(): Promise<{ token: string; expiresAt: number }> {
  const signingKey = await getOwnerSigningSecret();
  const now = Date.now();
  const payload: OwnerTokenPayload = {
    role: 'owner',
    iat: now,
    exp: now + OWNER_TOKEN_TTL_MS,
    nonce: crypto.randomBytes(8).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', signingKey).update(encoded).digest('base64url');
  return {
    token: `${OWNER_TOKEN_PREFIX}${encoded}.${sig}`,
    expiresAt: payload.exp,
  };
}

export function isOwnerBearerToken(token: string): boolean {
  return token.startsWith(OWNER_TOKEN_PREFIX);
}

export async function verifyOwnerToken(token: string): Promise<boolean> {
  if (!isOwnerBearerToken(token)) return false;
  const raw = token.slice(OWNER_TOKEN_PREFIX.length);
  const dotIdx = raw.indexOf('.');
  if (dotIdx <= 0) return false;

  const encoded = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);
  if (!encoded || !sig) return false;

  const signingKey = await getOwnerSigningSecret();
  const expectedSig = crypto
    .createHmac('sha256', signingKey)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as OwnerTokenPayload;
    if (parsed.role !== 'owner') return false;
    if (typeof parsed.exp !== 'number' || Date.now() > parsed.exp) return false;
    return true;
  } catch {
    return false;
  }
}
