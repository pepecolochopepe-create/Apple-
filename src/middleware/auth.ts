import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { isOwnerBearerToken, verifyOwnerToken } from '../lib/owner-auth.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: typeof users.$inferSelect;
  isOwner?: boolean;
}

export async function syncDbUser(decoded: DecodedIdToken) {
  const email = decoded.email ?? '';
  const displayName = decoded.name ?? null;

  const existing = await db
    .select()
    .from(users)
    .where(eq(users.uid, decoded.uid))
    .limit(1);

  if (existing.length > 0) {
    const row = existing[0];
    const [updated] = await db
      .update(users)
      .set({
        email: email || row.email,
        displayName: displayName ?? row.displayName,
      })
      .where(eq(users.id, row.id))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(users)
    .values({
      uid: decoded.uid,
      email: email || `${decoded.uid}@user.local`,
      displayName,
      role: 'customer',
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: email || `${decoded.uid}@user.local`,
        displayName,
      },
    })
    .returning();

  return created;
}

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    next();
    return;
  }
  if (isOwnerBearerToken(token)) {
    if (await verifyOwnerToken(token)) {
      req.isOwner = true;
    }
    next();
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    req.dbUser = await syncDbUser(decoded);
  } catch {
    // Ignore invalid optional token on public routes
  }
  next();
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || isOwnerBearerToken(token)) {
    res.status(401).json({ error: 'Unauthorized: Customer sign-in required' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    req.dbUser = await syncDbUser(decoded);
    next();
    return;
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
    return;
  }
};

export const requireOwner = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Código de propietario requerido.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!(await verifyOwnerToken(token))) {
    res.status(401).json({ error: 'Sesión de propietario expirada o inválida.' });
    return;
  }

  req.isOwner = true;
  next();
};
