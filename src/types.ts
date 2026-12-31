export type PageId =
  | 'overview'
  | 'websites'
  | 'live'
  | 'security'
  | 'performance'
  | 'alerts'
  | 'notifications'
  | 'reports'
  | 'learning'
  | 'challenges'
  | 'settings';

export interface Profile {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  avatarUrl: string;
  role: string;
}

export interface MonitoringSettings {
  id: string;
  defaultTimeoutMs: number;
  defaultSlowThresholdMs: number;
  sslWarningDays: number;
  alertCooldownMinutes: number;
  themePreference: 'light' | 'dark' | 'system';
}

export interface NotificationPrefs {
  id: string;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  notifyDowntime: boolean;
  notifyRecovery: boolean;
  notifySslExpiry: boolean;
  notifySlowResponse: boolean;
  notifyHeaderWarnings: boolean;
}

export interface Website {
  id: string;
  name: string;
  url: string;
  normalizedUrl: string;
  hostname: string;
  verificationStatus: 'UNVERIFIED' | 'PENDING' | 'VERIFIED' | 'REVOKED';
  monitoringEnabled: boolean;
  currentStatus: 'ONLINE' | 'OFFLINE' | 'DEGRADED' | 'UNKNOWN';
  lastHttpStatus: number | null;
  lastResponseTimeMs: number | null;
  lastCheckedAt: string | null;
  lastSslStatus: 'VALID' | 'EXPIRING' | 'EXPIRED' | 'INVALID' | 'UNAVAILABLE' | 'UNKNOWN';
  lastSslDaysRemaining: number | null;
  lastHeaderScore: number | null;
  degradedThresholdMs: number;
  createdAt: string;
  updatedAt: string;
}

export interface VerificationRecord {
  id: string;
  method: 'DNS_TXT' | 'FILE_HOSTED';
  token: string;
  status: 'PENDING' | 'VERIFIED' | 'EXPIRED' | 'REVOKED';
  expiresAt: string;
  verifiedAt: string | null;
  lastAttemptMessage: string | null;
  createdAt: string;
}

export interface MonitoringCheck {
  id: string;
  websiteId: string;
  websiteName?: string;
  status: 'ONLINE' | 'OFFLINE' | 'DEGRADED' | 'UNKNOWN';
  httpStatus: number | null;
  responseTimeMs: number | null;
  finalUrl?: string | null;
  redirectCount?: number;
  errorType?: string | null;
  errorMessage?: string | null;
  checkedAt: string;
}

export interface SslCheck {
  id: string;
  websiteId: string;
  status: 'VALID' | 'EXPIRING' | 'EXPIRED' | 'INVALID' | 'UNAVAILABLE';
  isValid: boolean;
  hostnameMatches: boolean;
  issuer: string | null;
  subject: string | null;
  serialNumber: string | null;
  protocol: string | null;
  validFrom: string | null;
  validTo: string | null;
  daysRemaining: number | null;
  warningMessage: string | null;
  checkedAt: string;
}

export interface HeaderFinding {
  headerName: string;
  present: boolean;
  value: string | null;
  status: 'STRONG' | 'WEAK' | 'MISSING';
  severity: 'PASS' | 'INFO' | 'WARNING' | 'CRITICAL';
  assessment: string;
  recommendation: string;
}

export interface HeaderCheck {
  id: string;
  websiteId: string;
  findings: HeaderFinding[];
  presentCount: number;
  missingCount: number;
  warningCount: number;
  score: number;
  checkedAt: string;
}

export interface AlertItem {
  id: string;
  websiteId: string;
  websiteName?: string;
  websiteUrl?: string;
  alertType: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  status: 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED';
  title: string;
  message: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  alertId: string | null;
  websiteId: string | null;
  title: string;
  message: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  isRead: boolean;
  readAt: string | null;
  emailStatus: 'SENT' | 'FAILED' | 'NOT_CONFIGURED' | 'DISABLED';
  createdAt: string;
}

export interface MonitoringJob {
  id: string;
  triggerType: 'MANUAL' | 'SCHEDULED';
  status: 'RUNNING' | 'COMPLETED' | 'PARTIAL_FAILURE' | 'FAILED';
  websitesChecked: number;
  websitesSucceeded: number;
  websitesFailed: number;
  summaryMessage: string | null;
  startedAt: string;
  completedAt: string | null;
}

export interface DashboardPayload {
  stats: {
    totalWebsites: number;
    onlineCount: number;
    offlineCount: number;
    degradedCount: number;
    activeAlertCount: number;
    avgResponseTimeMs: number | null;
    sslWarningCount: number;
    unreadNotificationCount: number;
  };
  websites: Website[];
  recentAlerts: AlertItem[];
  recentActivity: MonitoringCheck[];
  chartPoints: Array<{
    checkedAt: string;
    responseTimeMs: number;
    status: string;
    up: number;
    websiteName: string;
  }>;
  recentJobs: MonitoringJob[];
}

export interface ReportSummarySite {
  websiteId: string;
  name: string;
  url: string;
  totalChecks: number;
  failedChecks: number;
  uptimePercentage: number | null;
  averageResponseMs: number | null;
  sslStatus: string;
  sslDaysRemaining: number | null;
  headerScore: number | null;
  missingHeaders: number | null;
  alertCount: number;
}

export interface ReportRecord {
  id: string;
  websiteId: string | null;
  reportType: 'WEBSITE' | 'SECURITY' | 'UPTIME';
  periodLabel: '24H' | '7D' | '30D';
  format: 'JSON' | 'CSV' | 'PDF';
  summary: {
    generatedAt: string;
    periodLabel: string;
    reportType: string;
    websitesCount: number;
    totalChecks: number;
    insufficientData: boolean;
    disclaimer: string;
    sites: ReportSummarySite[];
    alerts: Array<{
      id: string;
      title: string;
      severity: string;
      status: string;
      createdAt: string;
    }>;
  };
  createdAt: string;
}

export interface LearningModule {
  id: string;
  slug: string;
  orderIndex: number;
  title: string;
  category: string;
  difficulty: string;
  estimatedMinutes: number;
  summary: string;
  sections: Array<{ heading: string; body: string; example?: string }>;
  completed: boolean;
  completedAt: string | null;
}

export interface CyberChallenge {
  id: string;
  slug: string;
  orderIndex: number;
  title: string;
  category: string;
  difficulty: string;
  points: number;
  instructions: string;
  scenario: string;
  options: Array<{ id: string; label: string }>;
  solved: boolean;
  attemptCount: number;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}
