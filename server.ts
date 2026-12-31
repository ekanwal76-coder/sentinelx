import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import dotenv from 'dotenv';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  profiles,
  websites,
  websiteVerifications,
  monitoringChecks,
  sslChecks,
  securityHeaderChecks,
  monitoringJobs,
  alerts,
  notifications,
  notificationPreferences,
  monitoringSettings,
  reportExports,
  learningModules,
  learningProgress,
  cyberChallenges,
  challengeAttempts,
  auditLogs,
} from './src/db/schema.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { normalizeAndValidateUrl, SsrfError } from './src/server/ssrf.ts';
import { generateOwnershipToken, verifyOwnershipToken } from './src/server/verify.ts';
import { runFullWebsiteCheck, runScheduledMonitoringBatch } from './src/server/monitor.ts';
import { ensureEducationalSeedData } from './src/server/seed-data.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '128kb' }));

// Security response headers for SentinelX itself
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  next();
});

// Simple per-user in-memory rate limiter for expensive outbound check routes
const rateBuckets = new Map<string, number[]>();
function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const timestamps = (rateBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (timestamps.length >= maxRequests) {
    rateBuckets.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return true;
}

const uuidSchema = z.string().uuid();

const createWebsiteSchema = z.object({
  name: z.string().trim().min(1, 'Website name is required').max(100),
  url: z.string().trim().min(3, 'Website URL is required').max(500),
  degradedThresholdMs: z.number().int().min(300).max(10000).optional(),
});

const updateWebsiteSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  url: z.string().trim().min(3).max(500).optional(),
  monitoringEnabled: z.boolean().optional(),
  degradedThresholdMs: z.number().int().min(300).max(10000).optional(),
});

const periodToDate = (period: string | undefined): Date => {
  const now = Date.now();
  if (period === '24H') return new Date(now - 24 * 60 * 60 * 1000);
  if (period === '30D') return new Date(now - 30 * 24 * 60 * 60 * 1000);
  return new Date(now - 7 * 24 * 60 * 60 * 1000);
};

function handleDbError(res: Response, error: unknown, fallbackMessage: string) {
  console.error(fallbackMessage, error);
  res.status(500).json({ error: fallbackMessage });
}

// Health check endpoint (no DB probe on boot; returns lightweight app status)
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'SentinelX' });
});

// Profile endpoints
app.get('/api/profile', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const [settings] = await db
      .select()
      .from(monitoringSettings)
      .where(eq(monitoringSettings.userId, profile.id))
      .limit(1);
    const [notifPrefs] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, profile.id))
      .limit(1);

    res.json({
      profile,
      settings: settings ?? null,
      notificationPreferences: notifPrefs ?? null,
      emailProviderConfigured: Boolean(
        process.env['RESEND_API_KEY'] && process.env['ALERT_FROM_EMAIL']
      ),
      cronSecretConfigured: Boolean(process.env['CRON_SECRET']),
    });
  } catch (err) {
    handleDbError(res, err, 'Failed to load profile.');
  }
});

app.patch('/api/profile', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      displayName: z.string().trim().min(1).max(80),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Display name must be between 1 and 80 characters.' });
    return;
  }

  try {
    const [updated] = await db
      .update(profiles)
      .set({ displayName: parsed.data.displayName, updatedAt: new Date() })
      .where(eq(profiles.id, req.profile!.id))
      .returning({
        id: profiles.id,
        uid: profiles.uid,
        email: profiles.email,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
        role: profiles.role,
      });

    await db.insert(auditLogs).values({
      userId: req.profile!.id,
      action: 'PROFILE_UPDATED',
      resourceType: 'PROFILE',
      resourceId: req.profile!.id,
    });

    res.json({ profile: updated });
  } catch (err) {
    handleDbError(res, err, 'Failed to update profile.');
  }
});

// Dashboard overview aggregation (100% real stored DB data)
app.get('/api/dashboard', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.profile!.id;
    const siteRows = await db
      .select()
      .from(websites)
      .where(and(eq(websites.userId, userId), eq(websites.isDeleted, false)))
      .orderBy(desc(websites.createdAt));

    const totalWebsites = siteRows.length;
    const onlineCount = siteRows.filter((s) => s.currentStatus === 'ONLINE').length;
    const offlineCount = siteRows.filter((s) => s.currentStatus === 'OFFLINE').length;
    const degradedCount = siteRows.filter((s) => s.currentStatus === 'DEGRADED').length;
    const sslWarningCount = siteRows.filter((s) =>
      ['EXPIRING', 'EXPIRED', 'INVALID'].includes(s.lastSslStatus)
    ).length;

    const responseTimes = siteRows
      .map((s) => s.lastResponseTimeMs)
      .filter((v): v is number => typeof v === 'number' && v > 0);
    const avgResponseTimeMs =
      responseTimes.length > 0
        ? Math.round(responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length)
        : null;

    const activeAlertsRows = await db
      .select()
      .from(alerts)
      .where(and(eq(alerts.userId, userId), eq(alerts.status, 'ACTIVE')))
      .orderBy(desc(alerts.createdAt))
      .limit(10);

    const since7d = periodToDate('7D');
    const recentChecks = await db
      .select({
        id: monitoringChecks.id,
        websiteId: monitoringChecks.websiteId,
        status: monitoringChecks.status,
        httpStatus: monitoringChecks.httpStatus,
        responseTimeMs: monitoringChecks.responseTimeMs,
        errorMessage: monitoringChecks.errorMessage,
        checkedAt: monitoringChecks.checkedAt,
      })
      .from(monitoringChecks)
      .where(and(eq(monitoringChecks.userId, userId), gte(monitoringChecks.checkedAt, since7d)))
      .orderBy(desc(monitoringChecks.checkedAt))
      .limit(200);

    const [unreadNotifCountRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false)));

    const recentJobs = await db
      .select()
      .from(monitoringJobs)
      .where(eq(monitoringJobs.triggeredByUserId, userId))
      .orderBy(desc(monitoringJobs.startedAt))
      .limit(5);

    const siteMap = new Map(siteRows.map((s) => [s.id, s]));

    // Build chronological trend points strictly from real monitoring checks
    const chartPoints = [...recentChecks]
      .reverse()
      .map((c) => ({
        checkedAt: c.checkedAt,
        responseTimeMs: c.responseTimeMs ?? 0,
        status: c.status,
        up: c.status === 'ONLINE' || c.status === 'DEGRADED' ? 100 : 0,
        websiteName: siteMap.get(c.websiteId)?.name ?? 'Website',
      }));

    res.json({
      stats: {
        totalWebsites,
        onlineCount,
        offlineCount,
        degradedCount,
        activeAlertCount: activeAlertsRows.length,
        avgResponseTimeMs,
        sslWarningCount,
        unreadNotificationCount: unreadNotifCountRow?.count ?? 0,
      },
      websites: siteRows.slice(0, 8),
      recentAlerts: activeAlertsRows.map((a) => ({
        ...a,
        websiteName: siteMap.get(a.websiteId)?.name ?? 'Website',
      })),
      recentActivity: recentChecks.slice(0, 12).map((c) => ({
        ...c,
        websiteName: siteMap.get(c.websiteId)?.name ?? 'Website',
      })),
      chartPoints,
      recentJobs,
    });
  } catch (err) {
    handleDbError(res, err, 'Failed to load dashboard overview.');
  }
});

// Websites CRUD
app.get('/api/websites', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(websites)
      .where(and(eq(websites.userId, req.profile!.id), eq(websites.isDeleted, false)))
      .orderBy(desc(websites.createdAt));
    res.json({ websites: rows });
  } catch (err) {
    handleDbError(res, err, 'Failed to load websites.');
  }
});

app.post('/api/websites', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = createWebsiteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid website input.' });
    return;
  }

  let target;
  try {
    target = normalizeAndValidateUrl(parsed.data.url);
  } catch (err) {
    res.status(400).json({
      error: err instanceof SsrfError ? err.message : 'Invalid or disallowed website URL.',
    });
    return;
  }

  try {
    const existing = await db
      .select({ id: websites.id })
      .from(websites)
      .where(
        and(
          eq(websites.userId, req.profile!.id),
          eq(websites.normalizedUrl, target.normalizedUrl),
          eq(websites.isDeleted, false)
        )
      )
      .limit(1);

    if (existing.length > 0) {
      res.status(409).json({ error: 'This website is already registered in your account.' });
      return;
    }

    const [created] = await db
      .insert(websites)
      .values({
        userId: req.profile!.id,
        name: parsed.data.name,
        url: parsed.data.url,
        normalizedUrl: target.normalizedUrl,
        hostname: target.hostname,
        degradedThresholdMs: parsed.data.degradedThresholdMs ?? 1500,
        verificationStatus: 'UNVERIFIED',
        monitoringEnabled: false,
        currentStatus: 'UNKNOWN',
      })
      .returning();

    await db.insert(auditLogs).values({
      userId: req.profile!.id,
      action: 'WEBSITE_CREATED',
      resourceType: 'WEBSITE',
      resourceId: created.id,
      details: { normalizedUrl: created.normalizedUrl },
    });

    res.status(201).json({ website: created });
  } catch (err) {
    handleDbError(res, err, 'Failed to register website.');
  }
});

app.get('/api/websites/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const idParse = uuidSchema.safeParse(req.params['id']);
  if (!idParse.success) {
    res.status(400).json({ error: 'Invalid website identifier.' });
    return;
  }

  try {
    const [site] = await db
      .select()
      .from(websites)
      .where(
        and(
          eq(websites.id, idParse.data),
          eq(websites.userId, req.profile!.id),
          eq(websites.isDeleted, false)
        )
      )
      .limit(1);

    if (!site) {
      res.status(404).json({ error: 'Website not found.' });
      return;
    }

    const [latestVerification] = await db
      .select()
      .from(websiteVerifications)
      .where(
        and(
          eq(websiteVerifications.websiteId, site.id),
          eq(websiteVerifications.userId, req.profile!.id)
        )
      )
      .orderBy(desc(websiteVerifications.createdAt))
      .limit(1);

    const [latestSsl] = await db
      .select()
      .from(sslChecks)
      .where(and(eq(sslChecks.websiteId, site.id), eq(sslChecks.userId, req.profile!.id)))
      .orderBy(desc(sslChecks.checkedAt))
      .limit(1);

    const [latestHeaders] = await db
      .select()
      .from(securityHeaderChecks)
      .where(
        and(
          eq(securityHeaderChecks.websiteId, site.id),
          eq(securityHeaderChecks.userId, req.profile!.id)
        )
      )
      .orderBy(desc(securityHeaderChecks.checkedAt))
      .limit(1);

    const recentChecks = await db
      .select()
      .from(monitoringChecks)
      .where(
        and(
          eq(monitoringChecks.websiteId, site.id),
          eq(monitoringChecks.userId, req.profile!.id)
        )
      )
      .orderBy(desc(monitoringChecks.checkedAt))
      .limit(30);

    res.json({
      website: site,
      verification: latestVerification ?? null,
      ssl: latestSsl ?? null,
      headers: latestHeaders ?? null,
      recentChecks,
    });
  } catch (err) {
    handleDbError(res, err, 'Failed to load website details.');
  }
});

app.patch('/api/websites/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const idParse = uuidSchema.safeParse(req.params['id']);
  if (!idParse.success) {
    res.status(400).json({ error: 'Invalid website identifier.' });
    return;
  }

  const parsed = updateWebsiteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload.' });
    return;
  }

  try {
    const [existing] = await db
      .select()
      .from(websites)
      .where(
        and(
          eq(websites.id, idParse.data),
          eq(websites.userId, req.profile!.id),
          eq(websites.isDeleted, false)
        )
      )
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Website not found.' });
      return;
    }

    const updates: Partial<typeof websites.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (parsed.data.name !== undefined) updates.name = parsed.data.name;
    if (parsed.data.degradedThresholdMs !== undefined) {
      updates.degradedThresholdMs = parsed.data.degradedThresholdMs;
    }

    if (parsed.data.url !== undefined) {
      let target;
      try {
        target = normalizeAndValidateUrl(parsed.data.url);
      } catch (err) {
        res.status(400).json({
          error: err instanceof SsrfError ? err.message : 'Invalid or disallowed website URL.',
        });
        return;
      }

      if (target.normalizedUrl !== existing.normalizedUrl) {
        // Check duplicate
        const dup = await db
          .select({ id: websites.id })
          .from(websites)
          .where(
            and(
              eq(websites.userId, req.profile!.id),
              eq(websites.normalizedUrl, target.normalizedUrl),
              eq(websites.isDeleted, false)
            )
          )
          .limit(1);
        if (dup.length > 0 && dup[0].id !== existing.id) {
          res.status(409).json({ error: 'Another website already uses this URL.' });
          return;
        }
        // Reverify ownership whenever monitored identity changes
        updates.url = parsed.data.url;
        updates.normalizedUrl = target.normalizedUrl;
        updates.hostname = target.hostname;
        updates.verificationStatus = 'UNVERIFIED';
        updates.monitoringEnabled = false;
        updates.currentStatus = 'UNKNOWN';
      }
    }

    if (parsed.data.monitoringEnabled !== undefined) {
      const nextVerified = updates.verificationStatus ?? existing.verificationStatus;
      if (parsed.data.monitoringEnabled && nextVerified !== 'VERIFIED') {
        res.status(400).json({
          error: 'Verify website ownership before enabling recurring monitoring.',
        });
        return;
      }
      updates.monitoringEnabled = parsed.data.monitoringEnabled;
    }

    const [updated] = await db
      .update(websites)
      .set(updates)
      .where(and(eq(websites.id, existing.id), eq(websites.userId, req.profile!.id)))
      .returning();

    await db.insert(auditLogs).values({
      userId: req.profile!.id,
      action: 'WEBSITE_UPDATED',
      resourceType: 'WEBSITE',
      resourceId: existing.id,
      details: { monitoringEnabled: updated.monitoringEnabled, verificationStatus: updated.verificationStatus },
    });

    res.json({ website: updated });
  } catch (err) {
    handleDbError(res, err, 'Failed to update website.');
  }
});

// Soft delete preserves historical monitoring records
app.delete('/api/websites/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const idParse = uuidSchema.safeParse(req.params['id']);
  if (!idParse.success) {
    res.status(400).json({ error: 'Invalid website identifier.' });
    return;
  }

  try {
    const [updated] = await db
      .update(websites)
      .set({
        isDeleted: true,
        monitoringEnabled: false,
        deletedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(websites.id, idParse.data),
          eq(websites.userId, req.profile!.id),
          eq(websites.isDeleted, false)
        )
      )
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Website not found.' });
      return;
    }

    await db.insert(auditLogs).values({
      userId: req.profile!.id,
      action: 'WEBSITE_DEACTIVATED',
      resourceType: 'WEBSITE',
      resourceId: updated.id,
    });

    res.json({ success: true, website: updated });
  } catch (err) {
    handleDbError(res, err, 'Failed to remove website.');
  }
});

// Ownership verification endpoints
app.get('/api/websites/:id/verification', requireAuth, async (req: AuthRequest, res: Response) => {
  const idParse = uuidSchema.safeParse(req.params['id']);
  if (!idParse.success) {
    res.status(400).json({ error: 'Invalid website identifier.' });
    return;
  }

  try {
    const [site] = await db
      .select()
      .from(websites)
      .where(
        and(
          eq(websites.id, idParse.data),
          eq(websites.userId, req.profile!.id),
          eq(websites.isDeleted, false)
        )
      )
      .limit(1);

    if (!site) {
      res.status(404).json({ error: 'Website not found.' });
      return;
    }

    const tokens = await db
      .select()
      .from(websiteVerifications)
      .where(
        and(
          eq(websiteVerifications.websiteId, site.id),
          eq(websiteVerifications.userId, req.profile!.id)
        )
      )
      .orderBy(desc(websiteVerifications.createdAt))
      .limit(5);

    res.json({
      verificationStatus: site.verificationStatus,
      hostname: site.hostname,
      latest: tokens[0] ?? null,
      history: tokens,
    });
  } catch (err) {
    handleDbError(res, err, 'Failed to load verification status.');
  }
});

app.post('/api/websites/:id/verification', requireAuth, async (req: AuthRequest, res: Response) => {
  const idParse = uuidSchema.safeParse(req.params['id']);
  if (!idParse.success) {
    res.status(400).json({ error: 'Invalid website identifier.' });
    return;
  }

  const parsed = z
    .object({ method: z.enum(['DNS_TXT', 'FILE_HOSTED']) })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Choose DNS_TXT or FILE_HOSTED verification.' });
    return;
  }

  try {
    const [site] = await db
      .select()
      .from(websites)
      .where(
        and(
          eq(websites.id, idParse.data),
          eq(websites.userId, req.profile!.id),
          eq(websites.isDeleted, false)
        )
      )
      .limit(1);

    if (!site) {
      res.status(404).json({ error: 'Website not found.' });
      return;
    }

    // Revoke any previous pending tokens for this website
    await db
      .update(websiteVerifications)
      .set({ status: 'REVOKED', updatedAt: new Date() })
      .where(
        and(
          eq(websiteVerifications.websiteId, site.id),
          eq(websiteVerifications.status, 'PENDING')
        )
      );

    const token = generateOwnershipToken();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const [created] = await db
      .insert(websiteVerifications)
      .values({
        websiteId: site.id,
        userId: req.profile!.id,
        method: parsed.data.method,
        token,
        status: 'PENDING',
        expiresAt,
      })
      .returning();

    await db
      .update(websites)
      .set({ verificationStatus: 'PENDING', monitoringEnabled: false, updatedAt: new Date() })
      .where(eq(websites.id, site.id));

    await db.insert(auditLogs).values({
      userId: req.profile!.id,
      action: 'VERIFICATION_TOKEN_GENERATED',
      resourceType: 'WEBSITE',
      resourceId: site.id,
      details: { method: parsed.data.method },
    });

    res.status(201).json({ verification: created });
  } catch (err) {
    handleDbError(res, err, 'Failed to generate verification token.');
  }
});

app.post('/api/websites/:id/verify', requireAuth, async (req: AuthRequest, res: Response) => {
  const idParse = uuidSchema.safeParse(req.params['id']);
  if (!idParse.success) {
    res.status(400).json({ error: 'Invalid website identifier.' });
    return;
  }

  if (!checkRateLimit(`verify:${req.profile!.id}`, 10, 60_000)) {
    res.status(429).json({ error: 'Too many verification attempts. Please wait a minute.' });
    return;
  }

  try {
    const [site] = await db
      .select()
      .from(websites)
      .where(
        and(
          eq(websites.id, idParse.data),
          eq(websites.userId, req.profile!.id),
          eq(websites.isDeleted, false)
        )
      )
      .limit(1);

    if (!site) {
      res.status(404).json({ error: 'Website not found.' });
      return;
    }

    const [tokenRow] = await db
      .select()
      .from(websiteVerifications)
      .where(
        and(
          eq(websiteVerifications.websiteId, site.id),
          eq(websiteVerifications.userId, req.profile!.id),
          eq(websiteVerifications.status, 'PENDING')
        )
      )
      .orderBy(desc(websiteVerifications.createdAt))
      .limit(1);

    if (!tokenRow) {
      res.status(400).json({ error: 'Generate a verification token first.' });
      return;
    }

    if (tokenRow.expiresAt.getTime() < Date.now()) {
      await db
        .update(websiteVerifications)
        .set({ status: 'EXPIRED', lastAttemptMessage: 'Token expired.', updatedAt: new Date() })
        .where(eq(websiteVerifications.id, tokenRow.id));
      res.status(400).json({ error: 'Verification token has expired. Generate a new token.' });
      return;
    }

    const result = await verifyOwnershipToken(
      tokenRow.method as 'DNS_TXT' | 'FILE_HOSTED',
      site.hostname,
      site.normalizedUrl,
      tokenRow.token
    );

    if (result.verified) {
      const now = new Date();
      await db
        .update(websiteVerifications)
        .set({
          status: 'VERIFIED',
          verifiedAt: now,
          lastAttemptMessage: result.message,
          updatedAt: now,
        })
        .where(eq(websiteVerifications.id, tokenRow.id));

      await db
        .update(websites)
        .set({ verificationStatus: 'VERIFIED', monitoringEnabled: true, updatedAt: now })
        .where(eq(websites.id, site.id));

      await db.insert(auditLogs).values({
        userId: req.profile!.id,
        action: 'WEBSITE_VERIFIED',
        resourceType: 'WEBSITE',
        resourceId: site.id,
        details: { method: tokenRow.method },
      });

      res.json({ verified: true, message: result.message });
    } else {
      await db
        .update(websiteVerifications)
        .set({ lastAttemptMessage: result.message, updatedAt: new Date() })
        .where(eq(websiteVerifications.id, tokenRow.id));

      res.json({ verified: false, message: result.message });
    }
  } catch (err) {
    handleDbError(res, err, 'Ownership verification failed.');
  }
});

app.delete('/api/websites/:id/verification', requireAuth, async (req: AuthRequest, res: Response) => {
  const idParse = uuidSchema.safeParse(req.params['id']);
  if (!idParse.success) {
    res.status(400).json({ error: 'Invalid website identifier.' });
    return;
  }

  try {
    const [site] = await db
      .select()
      .from(websites)
      .where(
        and(
          eq(websites.id, idParse.data),
          eq(websites.userId, req.profile!.id),
          eq(websites.isDeleted, false)
        )
      )
      .limit(1);

    if (!site) {
      res.status(404).json({ error: 'Website not found.' });
      return;
    }

    await db
      .update(websiteVerifications)
      .set({ status: 'REVOKED', updatedAt: new Date() })
      .where(eq(websiteVerifications.websiteId, site.id));

    await db
      .update(websites)
      .set({ verificationStatus: 'REVOKED', monitoringEnabled: false, updatedAt: new Date() })
      .where(eq(websites.id, site.id));

    res.json({ success: true });
  } catch (err) {
    handleDbError(res, err, 'Failed to revoke verification.');
  }
});

// Real on-demand monitoring check (runs HTTP uptime + TLS cert + security headers)
app.post('/api/websites/:id/check', requireAuth, async (req: AuthRequest, res: Response) => {
  const idParse = uuidSchema.safeParse(req.params['id']);
  if (!idParse.success) {
    res.status(400).json({ error: 'Invalid website identifier.' });
    return;
  }

  if (!checkRateLimit(`check:${req.profile!.id}`, 12, 60_000)) {
    res.status(429).json({ error: 'Rate limit reached. Wait a moment before running another check.' });
    return;
  }

  try {
    const result = await runFullWebsiteCheck(idParse.data, req.profile!.id);
    res.json({ result });
  } catch (err) {
    if (err instanceof Error && err.message === 'Website not found.') {
      res.status(404).json({ error: err.message });
      return;
    }
    handleDbError(res, err, 'Failed to execute website check.');
  }
});

app.get('/api/websites/:id/status', requireAuth, async (req: AuthRequest, res: Response) => {
  const idParse = uuidSchema.safeParse(req.params['id']);
  if (!idParse.success) {
    res.status(400).json({ error: 'Invalid website identifier.' });
    return;
  }

  try {
    const [site] = await db
      .select({
        id: websites.id,
        name: websites.name,
        url: websites.normalizedUrl,
        currentStatus: websites.currentStatus,
        lastHttpStatus: websites.lastHttpStatus,
        lastResponseTimeMs: websites.lastResponseTimeMs,
        lastCheckedAt: websites.lastCheckedAt,
        lastSslStatus: websites.lastSslStatus,
        lastSslDaysRemaining: websites.lastSslDaysRemaining,
        lastHeaderScore: websites.lastHeaderScore,
      })
      .from(websites)
      .where(
        and(
          eq(websites.id, idParse.data),
          eq(websites.userId, req.profile!.id),
          eq(websites.isDeleted, false)
        )
      )
      .limit(1);

    if (!site) {
      res.status(404).json({ error: 'Website not found.' });
      return;
    }
    res.json({ status: site });
  } catch (err) {
    handleDbError(res, err, 'Failed to load website status.');
  }
});

app.get('/api/websites/:id/history', requireAuth, async (req: AuthRequest, res: Response) => {
  const idParse = uuidSchema.safeParse(req.params['id']);
  if (!idParse.success) {
    res.status(400).json({ error: 'Invalid website identifier.' });
    return;
  }

  const limit = Math.min(Math.max(Number(req.query['limit']) || 50, 1), 200);
  const statusFilter = typeof req.query['status'] === 'string' ? req.query['status'] : '';

  try {
    const conditions = [
      eq(monitoringChecks.websiteId, idParse.data),
      eq(monitoringChecks.userId, req.profile!.id),
    ];
    if (['ONLINE', 'OFFLINE', 'DEGRADED', 'UNKNOWN'].includes(statusFilter)) {
      conditions.push(eq(monitoringChecks.status, statusFilter));
    }

    const checks = await db
      .select()
      .from(monitoringChecks)
      .where(and(...conditions))
      .orderBy(desc(monitoringChecks.checkedAt))
      .limit(limit);

    const total = checks.length;
    const healthy = checks.filter((c) => c.status === 'ONLINE' || c.status === 'DEGRADED').length;
    const uptimePercentage = total > 0 ? Number(((healthy / total) * 100).toFixed(2)) : null;

    res.json({ checks, uptimePercentage });
  } catch (err) {
    handleDbError(res, err, 'Failed to load monitoring history.');
  }
});

app.delete('/api/websites/:id/history', requireAuth, async (req: AuthRequest, res: Response) => {
  const idParse = uuidSchema.safeParse(req.params['id']);
  if (!idParse.success) {
    res.status(400).json({ error: 'Invalid website identifier.' });
    return;
  }

  try {
    await db
      .delete(monitoringChecks)
      .where(
        and(
          eq(monitoringChecks.websiteId, idParse.data),
          eq(monitoringChecks.userId, req.profile!.id)
        )
      );
    await db.insert(auditLogs).values({
      userId: req.profile!.id,
      action: 'MONITORING_HISTORY_DELETED',
      resourceType: 'WEBSITE',
      resourceId: idParse.data,
    });
    res.json({ success: true });
  } catch (err) {
    handleDbError(res, err, 'Failed to clear monitoring history.');
  }
});

app.get('/api/websites/:id/ssl', requireAuth, async (req: AuthRequest, res: Response) => {
  const idParse = uuidSchema.safeParse(req.params['id']);
  if (!idParse.success) {
    res.status(400).json({ error: 'Invalid website identifier.' });
    return;
  }

  try {
    const history = await db
      .select()
      .from(sslChecks)
      .where(
        and(eq(sslChecks.websiteId, idParse.data), eq(sslChecks.userId, req.profile!.id))
      )
      .orderBy(desc(sslChecks.checkedAt))
      .limit(10);

    res.json({ latest: history[0] ?? null, history });
  } catch (err) {
    handleDbError(res, err, 'Failed to load SSL results.');
  }
});

app.get('/api/websites/:id/headers', requireAuth, async (req: AuthRequest, res: Response) => {
  const idParse = uuidSchema.safeParse(req.params['id']);
  if (!idParse.success) {
    res.status(400).json({ error: 'Invalid website identifier.' });
    return;
  }

  try {
    const [latest] = await db
      .select()
      .from(securityHeaderChecks)
      .where(
        and(
          eq(securityHeaderChecks.websiteId, idParse.data),
          eq(securityHeaderChecks.userId, req.profile!.id)
        )
      )
      .orderBy(desc(securityHeaderChecks.checkedAt))
      .limit(1);

    res.json({
      latest: latest ?? null,
      note: 'HTTP security headers reduce browser-level risk, but do not alone prove a website is completely secure.',
    });
  } catch (err) {
    handleDbError(res, err, 'Failed to load security headers.');
  }
});

app.get('/api/websites/:id/performance', requireAuth, async (req: AuthRequest, res: Response) => {
  const idParse = uuidSchema.safeParse(req.params['id']);
  if (!idParse.success) {
    res.status(400).json({ error: 'Invalid website identifier.' });
    return;
  }
  const period = typeof req.query['period'] === 'string' ? req.query['period'] : '7D';
  const since = periodToDate(period);

  try {
    const [site] = await db
      .select({ degradedThresholdMs: websites.degradedThresholdMs })
      .from(websites)
      .where(and(eq(websites.id, idParse.data), eq(websites.userId, req.profile!.id)))
      .limit(1);

    if (!site) {
      res.status(404).json({ error: 'Website not found.' });
      return;
    }

    const rows = await db
      .select()
      .from(monitoringChecks)
      .where(
        and(
          eq(monitoringChecks.websiteId, idParse.data),
          eq(monitoringChecks.userId, req.profile!.id),
          gte(monitoringChecks.checkedAt, since)
        )
      )
      .orderBy(desc(monitoringChecks.checkedAt))
      .limit(300);

    const durations = rows
      .map((r) => r.responseTimeMs)
      .filter((v): v is number => typeof v === 'number' && v > 0);
    const averageMs =
      durations.length > 0
        ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
        : null;
    const minMs = durations.length > 0 ? Math.min(...durations) : null;
    const maxMs = durations.length > 0 ? Math.max(...durations) : null;
    const slowCount = durations.filter((d) => d > site.degradedThresholdMs).length;
    const failedCount = rows.filter((r) => r.status === 'OFFLINE').length;
    const healthyCount = rows.filter((r) => r.status === 'ONLINE' || r.status === 'DEGRADED').length;
    const uptimePercentage =
      rows.length > 0 ? Number(((healthyCount / rows.length) * 100).toFixed(2)) : null;

    res.json({
      period,
      thresholdMs: site.degradedThresholdMs,
      stats: { averageMs, minMs, maxMs, slowCount, failedCount, totalChecks: rows.length, uptimePercentage },
      series: [...rows].reverse(),
    });
  } catch (err) {
    handleDbError(res, err, 'Failed to load performance history.');
  }
});

// Alerts across all user websites
app.get('/api/alerts', requireAuth, async (req: AuthRequest, res: Response) => {
  const statusFilter = typeof req.query['status'] === 'string' ? req.query['status'] : '';
  const severityFilter = typeof req.query['severity'] === 'string' ? req.query['severity'] : '';

  try {
    const conditions = [eq(alerts.userId, req.profile!.id)];
    if (['ACTIVE', 'ACKNOWLEDGED', 'RESOLVED'].includes(statusFilter)) {
      conditions.push(eq(alerts.status, statusFilter));
    }
    if (['INFO', 'WARNING', 'CRITICAL'].includes(severityFilter)) {
      conditions.push(eq(alerts.severity, severityFilter));
    }

    const rows = await db
      .select()
      .from(alerts)
      .where(and(...conditions))
      .orderBy(desc(alerts.createdAt))
      .limit(100);

    const userSites = await db
      .select({ id: websites.id, name: websites.name, url: websites.normalizedUrl })
      .from(websites)
      .where(eq(websites.userId, req.profile!.id));
    const siteMap = new Map(userSites.map((s) => [s.id, s]));

    res.json({
      alerts: rows.map((a) => ({
        ...a,
        websiteName: siteMap.get(a.websiteId)?.name ?? 'Website',
        websiteUrl: siteMap.get(a.websiteId)?.url ?? '',
      })),
    });
  } catch (err) {
    handleDbError(res, err, 'Failed to load alerts.');
  }
});

app.patch('/api/alerts/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const idParse = uuidSchema.safeParse(req.params['id']);
  if (!idParse.success) {
    res.status(400).json({ error: 'Invalid alert identifier.' });
    return;
  }

  const parsed = z.object({ action: z.enum(['ACKNOWLEDGE', 'RESOLVE']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Choose ACKNOWLEDGE or RESOLVE.' });
    return;
  }

  try {
    const now = new Date();
    const updateValues =
      parsed.data.action === 'ACKNOWLEDGE'
        ? { status: 'ACKNOWLEDGED', acknowledgedAt: now, updatedAt: now }
        : { status: 'RESOLVED', resolvedAt: now, updatedAt: now };

    const [updated] = await db
      .update(alerts)
      .set(updateValues)
      .where(and(eq(alerts.id, idParse.data), eq(alerts.userId, req.profile!.id)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Alert not found.' });
      return;
    }

    await db.insert(auditLogs).values({
      userId: req.profile!.id,
      action: parsed.data.action === 'ACKNOWLEDGE' ? 'ALERT_ACKNOWLEDGED' : 'ALERT_RESOLVED',
      resourceType: 'ALERT',
      resourceId: updated.id,
    });

    res.json({ alert: updated });
  } catch (err) {
    handleDbError(res, err, 'Failed to update alert.');
  }
});

// Notifications
app.get('/api/notifications', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.profile!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(100);

    const unreadCount = rows.filter((n) => !n.isRead).length;
    res.json({ notifications: rows, unreadCount });
  } catch (err) {
    handleDbError(res, err, 'Failed to load notifications.');
  }
});

app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true, readAt: new Date() })
      .where(and(eq(notifications.userId, req.profile!.id), eq(notifications.isRead, false)));
    res.json({ success: true });
  } catch (err) {
    handleDbError(res, err, 'Failed to mark notifications as read.');
  }
});

app.patch('/api/notifications/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const idParse = uuidSchema.safeParse(req.params['id']);
  if (!idParse.success) {
    res.status(400).json({ error: 'Invalid notification identifier.' });
    return;
  }

  try {
    const [updated] = await db
      .update(notifications)
      .set({ isRead: true, readAt: new Date() })
      .where(and(eq(notifications.id, idParse.data), eq(notifications.userId, req.profile!.id)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    res.json({ notification: updated });
  } catch (err) {
    handleDbError(res, err, 'Failed to update notification.');
  }
});

// Monitoring & notification settings
app.get('/api/settings', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const [settings] = await db
      .select()
      .from(monitoringSettings)
      .where(eq(monitoringSettings.userId, req.profile!.id))
      .limit(1);
    const [notifPrefs] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, req.profile!.id))
      .limit(1);
    const logs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.userId, req.profile!.id))
      .orderBy(desc(auditLogs.createdAt))
      .limit(20);

    res.json({
      settings,
      notificationPreferences: notifPrefs,
      auditLogs: logs,
      emailProviderConfigured: Boolean(
        process.env['RESEND_API_KEY'] && process.env['ALERT_FROM_EMAIL']
      ),
    });
  } catch (err) {
    handleDbError(res, err, 'Failed to load settings.');
  }
});

app.patch('/api/settings', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      defaultTimeoutMs: z.number().int().min(2000).max(15000).optional(),
      defaultSlowThresholdMs: z.number().int().min(300).max(10000).optional(),
      sslWarningDays: z.number().int().min(7).max(90).optional(),
      alertCooldownMinutes: z.number().int().min(5).max(1440).optional(),
      themePreference: z.enum(['light', 'dark', 'system']).optional(),
      inAppEnabled: z.boolean().optional(),
      emailEnabled: z.boolean().optional(),
      notifyDowntime: z.boolean().optional(),
      notifyRecovery: z.boolean().optional(),
      notifySslExpiry: z.boolean().optional(),
      notifySlowResponse: z.boolean().optional(),
      notifyHeaderWarnings: z.boolean().optional(),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid settings values.' });
    return;
  }

  try {
    const userId = req.profile!.id;
    const d = parsed.data;
    const now = new Date();

    const monitorUpdates: Partial<typeof monitoringSettings.$inferInsert> = { updatedAt: now };
    if (d.defaultTimeoutMs !== undefined) monitorUpdates.defaultTimeoutMs = d.defaultTimeoutMs;
    if (d.defaultSlowThresholdMs !== undefined)
      monitorUpdates.defaultSlowThresholdMs = d.defaultSlowThresholdMs;
    if (d.sslWarningDays !== undefined) monitorUpdates.sslWarningDays = d.sslWarningDays;
    if (d.alertCooldownMinutes !== undefined)
      monitorUpdates.alertCooldownMinutes = d.alertCooldownMinutes;
    if (d.themePreference !== undefined) monitorUpdates.themePreference = d.themePreference;

    await db
      .update(monitoringSettings)
      .set(monitorUpdates)
      .where(eq(monitoringSettings.userId, userId));

    const notifUpdates: Partial<typeof notificationPreferences.$inferInsert> = { updatedAt: now };
    if (d.inAppEnabled !== undefined) notifUpdates.inAppEnabled = d.inAppEnabled;
    if (d.emailEnabled !== undefined) notifUpdates.emailEnabled = d.emailEnabled;
    if (d.notifyDowntime !== undefined) notifUpdates.notifyDowntime = d.notifyDowntime;
    if (d.notifyRecovery !== undefined) notifUpdates.notifyRecovery = d.notifyRecovery;
    if (d.notifySslExpiry !== undefined) notifUpdates.notifySslExpiry = d.notifySslExpiry;
    if (d.notifySlowResponse !== undefined) notifUpdates.notifySlowResponse = d.notifySlowResponse;
    if (d.notifyHeaderWarnings !== undefined)
      notifUpdates.notifyHeaderWarnings = d.notifyHeaderWarnings;

    await db
      .update(notificationPreferences)
      .set(notifUpdates)
      .where(eq(notificationPreferences.userId, userId));

    const [settings] = await db
      .select()
      .from(monitoringSettings)
      .where(eq(monitoringSettings.userId, userId))
      .limit(1);
    const [notifPrefs] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId))
      .limit(1);

    res.json({ settings, notificationPreferences: notifPrefs });
  } catch (err) {
    handleDbError(res, err, 'Failed to save settings.');
  }
});

// Reports generation from real stored DB records
app.get('/api/reports', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(reportExports)
      .where(eq(reportExports.userId, req.profile!.id))
      .orderBy(desc(reportExports.createdAt))
      .limit(30);
    res.json({ reports: rows });
  } catch (err) {
    handleDbError(res, err, 'Failed to load reports.');
  }
});

app.post('/api/reports/generate', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = z
    .object({
      websiteId: uuidSchema.optional(),
      reportType: z.enum(['WEBSITE', 'SECURITY', 'UPTIME']),
      periodLabel: z.enum(['24H', '7D', '30D']),
      format: z.enum(['JSON', 'CSV', 'PDF']).default('JSON'),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid report parameters.' });
    return;
  }

  try {
    const userId = req.profile!.id;
    const since = periodToDate(parsed.data.periodLabel);

    const siteQueryConditions = [
      eq(websites.userId, userId),
      eq(websites.isDeleted, false),
    ];
    if (parsed.data.websiteId) {
      siteQueryConditions.push(eq(websites.id, parsed.data.websiteId));
    }

    const selectedSites = await db
      .select()
      .from(websites)
      .where(and(...siteQueryConditions));

    if (parsed.data.websiteId && selectedSites.length === 0) {
      res.status(404).json({ error: 'Selected website not found.' });
      return;
    }

    const siteIds = selectedSites.map((s) => s.id);
    const checks =
      siteIds.length > 0
        ? await db
            .select()
            .from(monitoringChecks)
            .where(
              and(
                eq(monitoringChecks.userId, userId),
                inArray(monitoringChecks.websiteId, siteIds),
                gte(monitoringChecks.checkedAt, since)
              )
            )
            .orderBy(desc(monitoringChecks.checkedAt))
            .limit(500)
        : [];

    const relatedAlerts =
      siteIds.length > 0
        ? await db
            .select()
            .from(alerts)
            .where(
              and(
                eq(alerts.userId, userId),
                inArray(alerts.websiteId, siteIds),
                gte(alerts.createdAt, since)
              )
            )
            .orderBy(desc(alerts.createdAt))
        : [];

    const siteSummaries = await Promise.all(
      selectedSites.map(async (site) => {
        const siteChecks = checks.filter((c) => c.websiteId === site.id);
        const healthy = siteChecks.filter(
          (c) => c.status === 'ONLINE' || c.status === 'DEGRADED'
        ).length;
        const failed = siteChecks.filter((c) => c.status === 'OFFLINE').length;
        const durations = siteChecks
          .map((c) => c.responseTimeMs)
          .filter((v): v is number => typeof v === 'number' && v > 0);
        const avgMs =
          durations.length > 0
            ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
            : null;
        const [latestSsl] = await db
          .select()
          .from(sslChecks)
          .where(and(eq(sslChecks.websiteId, site.id), eq(sslChecks.userId, userId)))
          .orderBy(desc(sslChecks.checkedAt))
          .limit(1);
        const [latestHeaders] = await db
          .select()
          .from(securityHeaderChecks)
          .where(
            and(
              eq(securityHeaderChecks.websiteId, site.id),
              eq(securityHeaderChecks.userId, userId)
            )
          )
          .orderBy(desc(securityHeaderChecks.checkedAt))
          .limit(1);

        return {
          websiteId: site.id,
          name: site.name,
          url: site.normalizedUrl,
          totalChecks: siteChecks.length,
          failedChecks: failed,
          uptimePercentage:
            siteChecks.length > 0 ? Number(((healthy / siteChecks.length) * 100).toFixed(2)) : null,
          averageResponseMs: avgMs,
          sslStatus: latestSsl?.status ?? 'UNKNOWN',
          sslDaysRemaining: latestSsl?.daysRemaining ?? null,
          headerScore: latestHeaders?.score ?? null,
          missingHeaders: latestHeaders?.missingCount ?? null,
          alertCount: relatedAlerts.filter((a) => a.websiteId === site.id).length,
        };
      })
    );

    const summary = {
      generatedAt: new Date().toISOString(),
      periodLabel: parsed.data.periodLabel,
      reportType: parsed.data.reportType,
      websitesCount: selectedSites.length,
      totalChecks: checks.length,
      insufficientData: checks.length === 0,
      disclaimer:
        'Report reflects real recorded checks stored in SentinelX. Security header and TLS findings do not represent complete security certification.',
      sites: siteSummaries,
      alerts: relatedAlerts.slice(0, 50).map((a) => ({
        id: a.id,
        title: a.title,
        severity: a.severity,
        status: a.status,
        createdAt: a.createdAt,
      })),
    };

    const [savedReport] = await db
      .insert(reportExports)
      .values({
        userId,
        websiteId: parsed.data.websiteId ?? null,
        reportType: parsed.data.reportType,
        periodLabel: parsed.data.periodLabel,
        format: parsed.data.format,
        summary,
      })
      .returning();

    res.status(201).json({ report: savedReport });
  } catch (err) {
    handleDbError(res, err, 'Failed to generate report.');
  }
});

// Cyber Learning Center
app.get('/api/learning', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureEducationalSeedData();
    const modules = await db
      .select()
      .from(learningModules)
      .orderBy(learningModules.orderIndex);
    const progress = await db
      .select()
      .from(learningProgress)
      .where(eq(learningProgress.userId, req.profile!.id));
    const progressMap = new Map(progress.map((p) => [p.moduleId, p]));

    res.json({
      modules: modules.map((m) => ({
        ...m,
        completed: Boolean(progressMap.get(m.id)?.completed),
        completedAt: progressMap.get(m.id)?.completedAt ?? null,
      })),
    });
  } catch (err) {
    handleDbError(res, err, 'Failed to load learning modules.');
  }
});

app.get('/api/learning/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const idParse = uuidSchema.safeParse(req.params['id']);
  if (!idParse.success) {
    res.status(400).json({ error: 'Invalid module identifier.' });
    return;
  }

  try {
    const [mod] = await db
      .select()
      .from(learningModules)
      .where(eq(learningModules.id, idParse.data))
      .limit(1);
    if (!mod) {
      res.status(404).json({ error: 'Learning module not found.' });
      return;
    }
    const [prog] = await db
      .select()
      .from(learningProgress)
      .where(
        and(
          eq(learningProgress.userId, req.profile!.id),
          eq(learningProgress.moduleId, mod.id)
        )
      )
      .limit(1);
    res.json({ module: { ...mod, completed: Boolean(prog?.completed), completedAt: prog?.completedAt ?? null } });
  } catch (err) {
    handleDbError(res, err, 'Failed to load learning module.');
  }
});

app.post('/api/learning/:id/progress', requireAuth, async (req: AuthRequest, res: Response) => {
  const idParse = uuidSchema.safeParse(req.params['id']);
  if (!idParse.success) {
    res.status(400).json({ error: 'Invalid module identifier.' });
    return;
  }
  const parsed = z.object({ completed: z.boolean() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid completion status.' });
    return;
  }

  try {
    const now = new Date();
    const [updated] = await db
      .insert(learningProgress)
      .values({
        userId: req.profile!.id,
        moduleId: idParse.data,
        completed: parsed.data.completed,
        completedAt: parsed.data.completed ? now : null,
      })
      .onConflictDoUpdate({
        target: [learningProgress.userId, learningProgress.moduleId],
        set: {
          completed: parsed.data.completed,
          completedAt: parsed.data.completed ? now : null,
          updatedAt: now,
        },
      })
      .returning();

    res.json({ progress: updated });
  } catch (err) {
    handleDbError(res, err, 'Failed to update learning progress.');
  }
});

// Cyber Challenge Center (never exposes correctOptionId before submission!)
app.get('/api/challenges', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureEducationalSeedData();
    const rows = await db
      .select({
        id: cyberChallenges.id,
        slug: cyberChallenges.slug,
        orderIndex: cyberChallenges.orderIndex,
        title: cyberChallenges.title,
        category: cyberChallenges.category,
        difficulty: cyberChallenges.difficulty,
        points: cyberChallenges.points,
        instructions: cyberChallenges.instructions,
        scenario: cyberChallenges.scenario,
        options: cyberChallenges.options,
      })
      .from(cyberChallenges)
      .orderBy(cyberChallenges.orderIndex);

    const attempts = await db
      .select()
      .from(challengeAttempts)
      .where(eq(challengeAttempts.userId, req.profile!.id))
      .orderBy(desc(challengeAttempts.createdAt));

    const solvedIds = new Set(attempts.filter((a) => a.isCorrect).map((a) => a.challengeId));
    const totalPoints = attempts
      .filter((a) => a.pointsAwarded > 0)
      .reduce((acc, a) => acc + a.pointsAwarded, 0);

    res.json({
      challenges: rows.map((c) => ({
        ...c,
        solved: solvedIds.has(c.id),
        attemptCount: attempts.filter((a) => a.challengeId === c.id).length,
      })),
      summary: {
        solvedCount: solvedIds.size,
        totalChallenges: rows.length,
        totalPoints,
        totalAttempts: attempts.length,
      },
      recentAttempts: attempts.slice(0, 15),
    });
  } catch (err) {
    handleDbError(res, err, 'Failed to load cyber challenges.');
  }
});

app.get('/api/challenges/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const idParse = uuidSchema.safeParse(req.params['id']);
  if (!idParse.success) {
    res.status(400).json({ error: 'Invalid challenge identifier.' });
    return;
  }

  try {
    const [row] = await db
      .select({
        id: cyberChallenges.id,
        slug: cyberChallenges.slug,
        orderIndex: cyberChallenges.orderIndex,
        title: cyberChallenges.title,
        category: cyberChallenges.category,
        difficulty: cyberChallenges.difficulty,
        points: cyberChallenges.points,
        instructions: cyberChallenges.instructions,
        scenario: cyberChallenges.scenario,
        options: cyberChallenges.options,
      })
      .from(cyberChallenges)
      .where(eq(cyberChallenges.id, idParse.data))
      .limit(1);

    if (!row) {
      res.status(404).json({ error: 'Challenge not found.' });
      return;
    }
    res.json({ challenge: row });
  } catch (err) {
    handleDbError(res, err, 'Failed to load challenge.');
  }
});

app.post('/api/challenges/:id/submit', requireAuth, async (req: AuthRequest, res: Response) => {
  const idParse = uuidSchema.safeParse(req.params['id']);
  if (!idParse.success) {
    res.status(400).json({ error: 'Invalid challenge identifier.' });
    return;
  }
  const parsed = z.object({ optionId: z.string().trim().min(1).max(16) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please select an answer option.' });
    return;
  }

  try {
    const [challenge] = await db
      .select()
      .from(cyberChallenges)
      .where(eq(cyberChallenges.id, idParse.data))
      .limit(1);

    if (!challenge) {
      res.status(404).json({ error: 'Challenge not found.' });
      return;
    }

    const isCorrect = parsed.data.optionId === challenge.correctOptionId;

    // Award points strictly once per challenge on first correct answer
    const priorCorrect = await db
      .select({ id: challengeAttempts.id })
      .from(challengeAttempts)
      .where(
        and(
          eq(challengeAttempts.userId, req.profile!.id),
          eq(challengeAttempts.challengeId, challenge.id),
          eq(challengeAttempts.isCorrect, true)
        )
      )
      .limit(1);

    const pointsAwarded = isCorrect && priorCorrect.length === 0 ? challenge.points : 0;

    const [attempt] = await db
      .insert(challengeAttempts)
      .values({
        userId: req.profile!.id,
        challengeId: challenge.id,
        submittedOptionId: parsed.data.optionId,
        isCorrect,
        pointsAwarded,
      })
      .returning();

    res.json({
      attempt,
      isCorrect,
      pointsAwarded,
      explanation: challenge.explanation,
    });
  } catch (err) {
    handleDbError(res, err, 'Failed to submit challenge answer.');
  }
});

// Automated / manual batch monitoring endpoint
// Accepts either CRON_SECRET bearer token (scheduled worker) OR authenticated user session (manual batch run for their verified sites)
app.get('/api/cron/monitor', async (req: Request, res: Response) => {
  const cronSecret = process.env['CRON_SECRET'];
  const authHeader = req.headers.authorization;

  if (cronSecret && authHeader?.startsWith('Bearer ')) {
    const provided = authHeader.slice('Bearer '.length).trim();
    const expectedBuf = Buffer.from(cronSecret);
    const providedBuf = Buffer.from(provided);
    if (
      expectedBuf.length === providedBuf.length &&
      crypto.timingSafeEqual(expectedBuf, providedBuf)
    ) {
      try {
        const result = await runScheduledMonitoringBatch('SCHEDULED', { batchSize: 15 });
        res.json(result);
      } catch (err) {
        handleDbError(res, err, 'Scheduled monitoring batch failed.');
      }
      return;
    }
  }

  // Otherwise fall back to authenticated user triggering their own verified websites batch
  requireAuth(req as AuthRequest, res, async () => {
    const userId = (req as AuthRequest).profile!.id;
    if (!checkRateLimit(`batch:${userId}`, 4, 60_000)) {
      res.status(429).json({ error: 'Please wait a moment before starting another batch run.' });
      return;
    }
    try {
      const result = await runScheduledMonitoringBatch('MANUAL', { userId, batchSize: 10 });
      res.json(result);
    } catch (err) {
      handleDbError(res, err, 'Monitoring batch failed.');
    }
  });
});

app.get('/api/jobs', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(monitoringJobs)
      .where(eq(monitoringJobs.triggeredByUserId, req.profile!.id))
      .orderBy(desc(monitoringJobs.startedAt))
      .limit(20);
    res.json({ jobs: rows });
  } catch (err) {
    handleDbError(res, err, 'Failed to load monitoring jobs.');
  }
});

// Mount Vite middleware in dev, or serve static dist in production
async function startServer() {
  const isProd = process.env['NODE_ENV'] === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env['PORT'] || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`SentinelX server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SentinelX server:', err);
  process.exit(1);
});
