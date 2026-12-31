import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { profiles, monitoringSettings, notificationPreferences } from '../db/schema.ts';

export interface ProfileRecord {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  avatarUrl: string;
  role: string;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  profile?: ProfileRecord;
}

export async function upsertProfileFromToken(decoded: DecodedIdToken): Promise<ProfileRecord> {
  const uid = decoded.uid;
  const email = decoded.email ?? '';
  const displayName =
    typeof decoded.name === 'string' && decoded.name.trim()
      ? decoded.name.trim()
      : email.split('@')[0] || 'Analyst';
  const avatarUrl = typeof decoded.picture === 'string' ? decoded.picture : '';

  try {
    const [existing] = await db
      .insert(profiles)
      .values({
        uid,
        email,
        displayName,
        avatarUrl,
      })
      .onConflictDoUpdate({
        target: profiles.uid,
        set: {
          email,
          updatedAt: new Date(),
        },
      })
      .returning({
        id: profiles.id,
        uid: profiles.uid,
        email: profiles.email,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
        role: profiles.role,
      });

    // Ensure default settings and notification preferences exist idempotently
    await db
      .insert(monitoringSettings)
      .values({ userId: existing.id })
      .onConflictDoNothing({ target: monitoringSettings.userId });

    await db
      .insert(notificationPreferences)
      .values({ userId: existing.id })
      .onConflictDoNothing({ target: notificationPreferences.userId });

    return existing;
  } catch (error) {
    console.error('Database profile upsert failed:', error);
    throw new Error('Unable to load account profile. Please try again later.', { cause: error });
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token missing.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    req.profile = await upsertProfileFromToken(decoded);
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
  }
};
