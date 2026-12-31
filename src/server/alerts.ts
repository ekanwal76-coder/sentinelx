import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  alerts,
  notifications,
  notificationPreferences,
  profiles,
} from '../db/schema.ts';

export type AlertType =
  | 'WEBSITE_DOWN'
  | 'WEBSITE_RECOVERED'
  | 'SSL_EXPIRING'
  | 'SSL_EXPIRED'
  | 'SSL_INVALID'
  | 'SLOW_RESPONSE'
  | 'SECURITY_HEADER_WARNING';

export type AlertSeverity = 'INFO' | 'WARNING' | 'CRITICAL';

async function attemptEmailNotification(
  userId: string,
  subject: string,
  bodyText: string,
  enabledByPreference: boolean
): Promise<'SENT' | 'FAILED' | 'NOT_CONFIGURED' | 'DISABLED'> {
  if (!enabledByPreference) return 'DISABLED';
  const apiKey = process.env['RESEND_API_KEY'];
  const fromEmail = process.env['ALERT_FROM_EMAIL'];
  if (!apiKey || !fromEmail) return 'NOT_CONFIGURED';

  try {
    const [profile] = await db
      .select({ email: profiles.email })
      .from(profiles)
      .where(eq(profiles.id, userId))
      .limit(1);
    if (!profile?.email) return 'FAILED';

    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [profile.email],
        subject: `[SentinelX] ${subject}`,
        text: bodyText,
      }),
    });

    return resp.ok ? 'SENT' : 'FAILED';
  } catch (err) {
    console.error('Email notification dispatch error:', err);
    return 'FAILED';
  }
}

function shouldNotifyType(
  alertType: AlertType,
  prefs: typeof notificationPreferences.$inferSelect | undefined
): boolean {
  if (!prefs) return true;
  switch (alertType) {
    case 'WEBSITE_DOWN':
      return prefs.notifyDowntime;
    case 'WEBSITE_RECOVERED':
      return prefs.notifyRecovery;
    case 'SSL_EXPIRING':
    case 'SSL_EXPIRED':
    case 'SSL_INVALID':
      return prefs.notifySslExpiry;
    case 'SLOW_RESPONSE':
      return prefs.notifySlowResponse;
    case 'SECURITY_HEADER_WARNING':
      return prefs.notifyHeaderWarnings;
  }
}

export async function triggerAlertWithDedup(params: {
  userId: string;
  websiteId: string;
  alertType: AlertType;
  severity: AlertSeverity;
  title: string;
  message: string;
  cooldownMinutes: number;
}): Promise<void> {
  const dedupKey = `${params.websiteId}:${params.alertType}`;
  const cooldownCutoff = new Date(Date.now() - params.cooldownMinutes * 60_000);

  // Skip if an active or acknowledged alert with same dedup key already exists,
  // or if one was created inside the cooldown window.
  const existing = await db
    .select({ id: alerts.id, status: alerts.status, createdAt: alerts.createdAt })
    .from(alerts)
    .where(
      and(
        eq(alerts.userId, params.userId),
        eq(alerts.websiteId, params.websiteId),
        eq(alerts.dedupKey, dedupKey),
        inArray(alerts.status, ['ACTIVE', 'ACKNOWLEDGED'])
      )
    )
    .limit(1);

  if (existing.length > 0) return;

  const recent = await db
    .select({ id: alerts.id })
    .from(alerts)
    .where(
      and(
        eq(alerts.userId, params.userId),
        eq(alerts.websiteId, params.websiteId),
        eq(alerts.dedupKey, dedupKey),
        gte(alerts.createdAt, cooldownCutoff)
      )
    )
    .orderBy(desc(alerts.createdAt))
    .limit(1);

  if (recent.length > 0) return;

  const [createdAlert] = await db
    .insert(alerts)
    .values({
      userId: params.userId,
      websiteId: params.websiteId,
      alertType: params.alertType,
      severity: params.severity,
      status: params.alertType === 'WEBSITE_RECOVERED' ? 'RESOLVED' : 'ACTIVE',
      title: params.title,
      message: params.message,
      dedupKey,
      resolvedAt: params.alertType === 'WEBSITE_RECOVERED' ? new Date() : null,
    })
    .returning();

  const [prefs] = await db
    .select()
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, params.userId))
    .limit(1);

  const allowInApp = prefs ? prefs.inAppEnabled : true;
  const matchesType = shouldNotifyType(params.alertType, prefs);

  if (allowInApp && matchesType) {
    const emailStatus = await attemptEmailNotification(
      params.userId,
      params.title,
      params.message,
      Boolean(prefs?.emailEnabled)
    );

    await db.insert(notifications).values({
      userId: params.userId,
      alertId: createdAlert.id,
      websiteId: params.websiteId,
      title: params.title,
      message: params.message,
      severity: params.severity,
      emailStatus,
    });
  }
}

export async function resolveActiveAlerts(
  userId: string,
  websiteId: string,
  alertTypes: AlertType[],
  emitRecoveryMessage?: string
): Promise<boolean> {
  const active = await db
    .select({ id: alerts.id })
    .from(alerts)
    .where(
      and(
        eq(alerts.userId, userId),
        eq(alerts.websiteId, websiteId),
        inArray(alerts.alertType, alertTypes),
        inArray(alerts.status, ['ACTIVE', 'ACKNOWLEDGED'])
      )
    );

  if (active.length === 0) return false;

  await db
    .update(alerts)
    .set({ status: 'RESOLVED', resolvedAt: new Date(), updatedAt: new Date() })
    .where(
      inArray(
        alerts.id,
        active.map((a) => a.id)
      )
    );

  if (emitRecoveryMessage) {
    await triggerAlertWithDedup({
      userId,
      websiteId,
      alertType: 'WEBSITE_RECOVERED',
      severity: 'INFO',
      title: 'Website recovered',
      message: emitRecoveryMessage,
      cooldownMinutes: 5,
    });
  }

  return true;
}
