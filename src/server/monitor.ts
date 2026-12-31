import { and, eq, desc } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  websites,
  monitoringChecks,
  sslChecks,
  securityHeaderChecks,
  monitoringSettings,
  monitoringJobs,
  auditLogs,
} from '../db/schema.ts';
import { hardenedFetch, SsrfError } from './ssrf.ts';
import { inspectSslCertificate } from './ssl.ts';
import { analyzeSecurityHeaders } from './headers.ts';
import { triggerAlertWithDedup, resolveActiveAlerts } from './alerts.ts';

export interface CheckExecutionResult {
  checkId: string;
  websiteId: string;
  status: 'ONLINE' | 'OFFLINE' | 'DEGRADED' | 'UNKNOWN';
  httpStatus: number | null;
  responseTimeMs: number | null;
  errorType: string | null;
  errorMessage: string | null;
  sslStatus: string;
  sslDaysRemaining: number | null;
  headerScore: number | null;
  checkedAt: string;
}

export async function runFullWebsiteCheck(
  websiteId: string,
  userId: string
): Promise<CheckExecutionResult> {
  const [site] = await db
    .select()
    .from(websites)
    .where(
      and(
        eq(websites.id, websiteId),
        eq(websites.userId, userId),
        eq(websites.isDeleted, false)
      )
    )
    .limit(1);

  if (!site) {
    throw new Error('Website not found.');
  }

  const [settings] = await db
    .select()
    .from(monitoringSettings)
    .where(eq(monitoringSettings.userId, userId))
    .limit(1);

  const timeoutMs = settings?.defaultTimeoutMs ?? 8000;
  const slowThresholdMs = site.degradedThresholdMs ?? settings?.defaultSlowThresholdMs ?? 1500;
  const sslWarningDays = settings?.sslWarningDays ?? 30;
  const cooldownMinutes = settings?.alertCooldownMinutes ?? 30;

  let status: 'ONLINE' | 'OFFLINE' | 'DEGRADED' | 'UNKNOWN' = 'UNKNOWN';
  let httpStatus: number | null = null;
  let responseTimeMs: number | null = null;
  let finalUrl: string | null = null;
  let redirectCount = 0;
  let errorType: string | null = null;
  let errorMessage: string | null = null;
  let headerScore: number | null = site.lastHeaderScore ?? null;
  let responseHeaders: Record<string, string> | null = null;

  try {
    const fetchResult = await hardenedFetch(site.normalizedUrl, { timeoutMs });
    httpStatus = fetchResult.httpStatus;
    responseTimeMs = fetchResult.responseTimeMs;
    finalUrl = fetchResult.finalUrl;
    redirectCount = fetchResult.redirectCount;
    responseHeaders = fetchResult.headers;

    if (httpStatus >= 200 && httpStatus < 400) {
      status = responseTimeMs > slowThresholdMs ? 'DEGRADED' : 'ONLINE';
    } else if (httpStatus >= 400 && httpStatus < 500) {
      status = 'DEGRADED';
      errorType = 'HTTP_ERROR';
      errorMessage = `HTTP ${httpStatus} client error response.`;
    } else if (httpStatus >= 500) {
      status = 'OFFLINE';
      errorType = 'HTTP_ERROR';
      errorMessage = `HTTP ${httpStatus} server error response.`;
    } else {
      status = 'UNKNOWN';
      errorType = 'HTTP_ERROR';
      errorMessage = `Unexpected HTTP status ${httpStatus}.`;
    }
  } catch (err) {
    status = 'OFFLINE';
    if (err instanceof SsrfError) {
      status = 'UNKNOWN';
      errorType = 'SSRF_BLOCKED';
      errorMessage = err.message;
    } else if (err instanceof Error && err.name === 'DnsFailureError') {
      errorType = 'DNS_FAILURE';
      errorMessage = err.message;
    } else if (err instanceof Error && err.name === 'TimeoutError') {
      errorType = 'TIMEOUT';
      errorMessage = err.message;
    } else if (err instanceof Error && err.name === 'RedirectError') {
      errorType = 'REDIRECT_ERROR';
      errorMessage = err.message;
    } else {
      errorType = 'CONNECTION_ERROR';
      errorMessage = err instanceof Error ? err.message : 'Network connection failed.';
    }
  }

  const checkedAt = new Date();

  const [savedCheck] = await db
    .insert(monitoringChecks)
    .values({
      websiteId: site.id,
      userId,
      status,
      httpStatus,
      responseTimeMs,
      finalUrl,
      redirectCount,
      errorType,
      errorMessage,
      checkedAt,
    })
    .returning();

  // Security headers inspection when a real HTTP response was received
  if (responseHeaders) {
    const isHttps = (finalUrl ?? site.normalizedUrl).startsWith('https://');
    const analysis = analyzeSecurityHeaders(responseHeaders, isHttps);
    headerScore = analysis.score;

    await db.insert(securityHeaderChecks).values({
      websiteId: site.id,
      userId,
      findings: analysis.findings,
      presentCount: analysis.presentCount,
      missingCount: analysis.missingCount,
      warningCount: analysis.warningCount,
      score: analysis.score,
      checkedAt,
    });

    if (analysis.warningCount >= 2) {
      await triggerAlertWithDedup({
        userId,
        websiteId: site.id,
        alertType: 'SECURITY_HEADER_WARNING',
        severity: 'WARNING',
        title: `Security header gaps on ${site.name}`,
        message: `${analysis.warningCount} security header warning(s) detected (${analysis.missingCount} missing).`,
        cooldownMinutes: Math.max(cooldownMinutes, 60),
      });
    } else {
      await resolveActiveAlerts(userId, site.id, ['SECURITY_HEADER_WARNING']);
    }
  }

  // Genuine TLS certificate inspection
  const ssl = await inspectSslCertificate(finalUrl ?? site.normalizedUrl, sslWarningDays);
  await db.insert(sslChecks).values({
    websiteId: site.id,
    userId,
    status: ssl.status,
    isValid: ssl.isValid,
    hostnameMatches: ssl.hostnameMatches,
    issuer: ssl.issuer,
    subject: ssl.subject,
    serialNumber: ssl.serialNumber,
    protocol: ssl.protocol,
    validFrom: ssl.validFrom,
    validTo: ssl.validTo,
    daysRemaining: ssl.daysRemaining,
    warningMessage: ssl.warningMessage,
    checkedAt,
  });

  // Update website latest state
  await db
    .update(websites)
    .set({
      currentStatus: status,
      lastHttpStatus: httpStatus,
      lastResponseTimeMs: responseTimeMs,
      lastCheckedAt: checkedAt,
      lastSslStatus: ssl.status,
      lastSslDaysRemaining: ssl.daysRemaining,
      lastHeaderScore: headerScore,
      updatedAt: checkedAt,
    })
    .where(eq(websites.id, site.id));

  // Evaluate uptime & performance alerts
  if (status === 'OFFLINE') {
    await triggerAlertWithDedup({
      userId,
      websiteId: site.id,
      alertType: 'WEBSITE_DOWN',
      severity: 'CRITICAL',
      title: `${site.name} is offline`,
      message: errorMessage ?? `Health check failed for ${site.normalizedUrl}.`,
      cooldownMinutes,
    });
  } else if (status === 'ONLINE') {
    await resolveActiveAlerts(
      userId,
      site.id,
      ['WEBSITE_DOWN'],
      `${site.name} (${site.normalizedUrl}) responded with HTTP ${httpStatus} in ${responseTimeMs} ms.`
    );
    await resolveActiveAlerts(userId, site.id, ['SLOW_RESPONSE']);
  } else if (status === 'DEGRADED' && responseTimeMs !== null && responseTimeMs > slowThresholdMs) {
    await triggerAlertWithDedup({
      userId,
      websiteId: site.id,
      alertType: 'SLOW_RESPONSE',
      severity: 'WARNING',
      title: `Slow response on ${site.name}`,
      message: `Response took ${responseTimeMs} ms (threshold: ${slowThresholdMs} ms).`,
      cooldownMinutes,
    });
  }

  // Evaluate SSL alerts
  if (ssl.status === 'EXPIRED') {
    await triggerAlertWithDedup({
      userId,
      websiteId: site.id,
      alertType: 'SSL_EXPIRED',
      severity: 'CRITICAL',
      title: `SSL certificate expired on ${site.name}`,
      message: ssl.warningMessage ?? 'Certificate has expired.',
      cooldownMinutes,
    });
  } else if (ssl.status === 'INVALID') {
    await triggerAlertWithDedup({
      userId,
      websiteId: site.id,
      alertType: 'SSL_INVALID',
      severity: 'CRITICAL',
      title: `Invalid SSL certificate on ${site.name}`,
      message: ssl.warningMessage ?? 'Certificate failed TLS verification.',
      cooldownMinutes,
    });
  } else if (ssl.status === 'EXPIRING') {
    await triggerAlertWithDedup({
      userId,
      websiteId: site.id,
      alertType: 'SSL_EXPIRING',
      severity: ssl.daysRemaining !== null && ssl.daysRemaining <= 7 ? 'CRITICAL' : 'WARNING',
      title: `SSL certificate expiring soon on ${site.name}`,
      message: ssl.warningMessage ?? `${ssl.daysRemaining} day(s) remaining.`,
      cooldownMinutes: Math.max(cooldownMinutes, 360),
    });
  } else if (ssl.status === 'VALID') {
    await resolveActiveAlerts(userId, site.id, ['SSL_EXPIRED', 'SSL_INVALID', 'SSL_EXPIRING']);
  }

  await db.insert(auditLogs).values({
    userId,
    action: 'MONITORING_CHECK_EXECUTED',
    resourceType: 'WEBSITE',
    resourceId: site.id,
    details: { status, httpStatus, responseTimeMs, sslStatus: ssl.status },
  });

  return {
    checkId: savedCheck.id,
    websiteId: site.id,
    status,
    httpStatus,
    responseTimeMs,
    errorType,
    errorMessage,
    sslStatus: ssl.status,
    sslDaysRemaining: ssl.daysRemaining,
    headerScore,
    checkedAt: checkedAt.toISOString(),
  };
}

export async function runScheduledMonitoringBatch(
  triggerType: 'MANUAL' | 'SCHEDULED',
  options: { userId?: string; batchSize?: number } = {}
) {
  const batchSize = Math.min(options.batchSize ?? 10, 25);

  // Prevent overlapping jobs if one started within the last 2 minutes and is still RUNNING
  const [recentRunning] = await db
    .select()
    .from(monitoringJobs)
    .where(eq(monitoringJobs.status, 'RUNNING'))
    .orderBy(desc(monitoringJobs.startedAt))
    .limit(1);

  if (recentRunning && Date.now() - recentRunning.startedAt.getTime() < 2 * 60_000) {
    return {
      skipped: true,
      reason: 'Another monitoring batch is currently running.',
      jobId: recentRunning.id,
    };
  }

  const [job] = await db
    .insert(monitoringJobs)
    .values({
      triggerType,
      status: 'RUNNING',
      triggeredByUserId: options.userId ?? null,
    })
    .returning();

  try {
    const conditions = [
      eq(websites.isDeleted, false),
      eq(websites.monitoringEnabled, true),
      eq(websites.verificationStatus, 'VERIFIED'),
    ];
    if (options.userId) {
      conditions.push(eq(websites.userId, options.userId));
    }

    const eligible = await db
      .select({ id: websites.id, userId: websites.userId })
      .from(websites)
      .where(and(...conditions))
      .limit(batchSize);

    let succeeded = 0;
    let failed = 0;

    for (const site of eligible) {
      try {
        await runFullWebsiteCheck(site.id, site.userId);
        succeeded += 1;
      } catch (err) {
        console.error('Batch check failed for site:', site.id, err);
        failed += 1;
      }
    }

    const finalStatus =
      eligible.length === 0
        ? 'COMPLETED'
        : failed === 0
          ? 'COMPLETED'
          : succeeded === 0
            ? 'FAILED'
            : 'PARTIAL_FAILURE';

    const summaryMessage =
      eligible.length === 0
        ? 'No verified websites with monitoring enabled were eligible.'
        : `Checked ${eligible.length} verified website(s): ${succeeded} completed, ${failed} failed.`;

    await db
      .update(monitoringJobs)
      .set({
        status: finalStatus,
        websitesChecked: eligible.length,
        websitesSucceeded: succeeded,
        websitesFailed: failed,
        summaryMessage,
        completedAt: new Date(),
      })
      .where(eq(monitoringJobs.id, job.id));

    return {
      skipped: false,
      jobId: job.id,
      status: finalStatus,
      websitesChecked: eligible.length,
      websitesSucceeded: succeeded,
      websitesFailed: failed,
      summaryMessage,
    };
  } catch (err) {
    await db
      .update(monitoringJobs)
      .set({
        status: 'FAILED',
        summaryMessage: err instanceof Error ? err.message : 'Monitoring job failed unexpectedly.',
        completedAt: new Date(),
      })
      .where(eq(monitoringJobs.id, job.id));
    throw err;
  }
}
