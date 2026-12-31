import {
  pgTable,
  uuid,
  text,
  boolean,
  integer,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. User profiles linked to Firebase Authentication UID
export const profiles = pgTable(
  'profiles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    displayName: text('display_name').notNull().default(''),
    avatarUrl: text('avatar_url').notNull().default(''),
    role: text('role').notNull().default('USER'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('profiles_uid_idx').on(table.uid)]
);

// 2. Monitored websites (user-owned, soft-deletable to preserve history)
export const websites = pgTable(
  'websites',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    url: text('url').notNull(),
    normalizedUrl: text('normalized_url').notNull(),
    hostname: text('hostname').notNull(),
    verificationStatus: text('verification_status').notNull().default('UNVERIFIED'), // UNVERIFIED | PENDING | VERIFIED | REVOKED
    monitoringEnabled: boolean('monitoring_enabled').notNull().default(false),
    currentStatus: text('current_status').notNull().default('UNKNOWN'), // ONLINE | OFFLINE | DEGRADED | UNKNOWN
    lastHttpStatus: integer('last_http_status'),
    lastResponseTimeMs: integer('last_response_time_ms'),
    lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }),
    lastSslStatus: text('last_ssl_status').notNull().default('UNKNOWN'), // VALID | EXPIRING | EXPIRED | INVALID | UNAVAILABLE | UNKNOWN
    lastSslDaysRemaining: integer('last_ssl_days_remaining'),
    lastHeaderScore: integer('last_header_score'),
    degradedThresholdMs: integer('degraded_threshold_ms').notNull().default(1500),
    isDeleted: boolean('is_deleted').notNull().default(false),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('websites_user_id_idx').on(table.userId),
    index('websites_user_deleted_idx').on(table.userId, table.isDeleted),
    index('websites_eligible_idx').on(table.verificationStatus, table.monitoringEnabled, table.isDeleted),
  ]
);

// 3. Ownership verification tokens
export const websiteVerifications = pgTable(
  'website_verifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    websiteId: uuid('website_id')
      .references(() => websites.id, { onDelete: 'cascade' })
      .notNull(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    method: text('method').notNull(), // DNS_TXT | FILE_HOSTED
    token: text('token').notNull().unique(),
    status: text('status').notNull().default('PENDING'), // PENDING | VERIFIED | EXPIRED | REVOKED
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    lastAttemptMessage: text('last_attempt_message'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('verifications_website_idx').on(table.websiteId),
    index('verifications_user_idx').on(table.userId),
  ]
);

// 4. Uptime monitoring check records
export const monitoringChecks = pgTable(
  'monitoring_checks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    websiteId: uuid('website_id')
      .references(() => websites.id, { onDelete: 'cascade' })
      .notNull(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull(), // ONLINE | OFFLINE | DEGRADED | UNKNOWN
    httpStatus: integer('http_status'),
    responseTimeMs: integer('response_time_ms'),
    finalUrl: text('final_url'),
    redirectCount: integer('redirect_count').notNull().default(0),
    errorType: text('error_type'), // SSRF_BLOCKED | DNS_FAILURE | TIMEOUT | CONNECTION_ERROR | HTTP_ERROR | REDIRECT_ERROR | RESPONSE_TOO_LARGE
    errorMessage: text('error_message'),
    checkedAt: timestamp('checked_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('monitoring_checks_website_time_idx').on(table.websiteId, table.checkedAt),
    index('monitoring_checks_user_time_idx').on(table.userId, table.checkedAt),
  ]
);

// 5. SSL/TLS certificate inspection results
export const sslChecks = pgTable(
  'ssl_checks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    websiteId: uuid('website_id')
      .references(() => websites.id, { onDelete: 'cascade' })
      .notNull(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull(), // VALID | EXPIRING | EXPIRED | INVALID | UNAVAILABLE
    isValid: boolean('is_valid').notNull().default(false),
    hostnameMatches: boolean('hostname_matches').notNull().default(false),
    issuer: text('issuer'),
    subject: text('subject'),
    serialNumber: text('serial_number'),
    protocol: text('protocol'),
    validFrom: timestamp('valid_from', { withTimezone: true }),
    validTo: timestamp('valid_to', { withTimezone: true }),
    daysRemaining: integer('days_remaining'),
    warningMessage: text('warning_message'),
    checkedAt: timestamp('checked_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('ssl_checks_website_time_idx').on(table.websiteId, table.checkedAt)]
);

// 6. HTTP security header inspection results
export const securityHeaderChecks = pgTable(
  'security_header_checks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    websiteId: uuid('website_id')
      .references(() => websites.id, { onDelete: 'cascade' })
      .notNull(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    findings: jsonb('findings').notNull(), // Array of evaluated header results
    presentCount: integer('present_count').notNull().default(0),
    missingCount: integer('missing_count').notNull().default(0),
    warningCount: integer('warning_count').notNull().default(0),
    score: integer('score').notNull().default(0), // 0..100 based strictly on header evaluation
    checkedAt: timestamp('checked_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('header_checks_website_time_idx').on(table.websiteId, table.checkedAt)]
);

// 7. Automated monitoring job execution logs (used for overlap prevention & auditability)
export const monitoringJobs = pgTable(
  'monitoring_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    triggerType: text('trigger_type').notNull(), // MANUAL | SCHEDULED
    status: text('status').notNull().default('RUNNING'), // RUNNING | COMPLETED | PARTIAL_FAILURE | FAILED
    triggeredByUserId: uuid('triggered_by_user_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    websitesChecked: integer('websites_checked').notNull().default(0),
    websitesSucceeded: integer('websites_succeeded').notNull().default(0),
    websitesFailed: integer('websites_failed').notNull().default(0),
    summaryMessage: text('summary_message'),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('monitoring_jobs_status_idx').on(table.status, table.startedAt)]
);

// 8. Alert rules per user / website
export const alertRules = pgTable(
  'alert_rules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    websiteId: uuid('website_id').references(() => websites.id, { onDelete: 'cascade' }),
    alertType: text('alert_type').notNull(),
    thresholdValue: integer('threshold_value').notNull(),
    cooldownMinutes: integer('cooldown_minutes').notNull().default(30),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('alert_rules_user_idx').on(table.userId)]
);

// 9. Active / acknowledged / resolved alerts
export const alerts = pgTable(
  'alerts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    websiteId: uuid('website_id')
      .references(() => websites.id, { onDelete: 'cascade' })
      .notNull(),
    alertType: text('alert_type').notNull(), // WEBSITE_DOWN | WEBSITE_RECOVERED | SSL_EXPIRING | SSL_EXPIRED | SSL_INVALID | SLOW_RESPONSE | SECURITY_HEADER_WARNING
    severity: text('severity').notNull(), // INFO | WARNING | CRITICAL
    status: text('status').notNull().default('ACTIVE'), // ACTIVE | ACKNOWLEDGED | RESOLVED
    title: text('title').notNull(),
    message: text('message').notNull(),
    dedupKey: text('dedup_key').notNull(),
    acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('alerts_user_status_idx').on(table.userId, table.status),
    index('alerts_dedup_idx').on(table.websiteId, table.dedupKey, table.status),
  ]
);

// 10. Persistent in-app notifications
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    alertId: uuid('alert_id').references(() => alerts.id, { onDelete: 'set null' }),
    websiteId: uuid('website_id').references(() => websites.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    message: text('message').notNull(),
    severity: text('severity').notNull().default('INFO'), // INFO | WARNING | CRITICAL
    isRead: boolean('is_read').notNull().default(false),
    readAt: timestamp('read_at', { withTimezone: true }),
    emailStatus: text('email_status').notNull().default('NOT_CONFIGURED'), // SENT | FAILED | NOT_CONFIGURED | DISABLED
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('notifications_user_read_idx').on(table.userId, table.isRead, table.createdAt)]
);

// 11. Notification preferences
export const notificationPreferences = pgTable(
  'notification_preferences',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    inAppEnabled: boolean('in_app_enabled').notNull().default(true),
    emailEnabled: boolean('email_enabled').notNull().default(false),
    notifyDowntime: boolean('notify_downtime').notNull().default(true),
    notifyRecovery: boolean('notify_recovery').notNull().default(true),
    notifySslExpiry: boolean('notify_ssl_expiry').notNull().default(true),
    notifySlowResponse: boolean('notify_slow_response').notNull().default(true),
    notifyHeaderWarnings: boolean('notify_header_warnings').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('notification_prefs_user_idx').on(table.userId)]
);

// 12. User monitoring settings
export const monitoringSettings = pgTable(
  'monitoring_settings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    defaultTimeoutMs: integer('default_timeout_ms').notNull().default(8000),
    defaultSlowThresholdMs: integer('default_slow_threshold_ms').notNull().default(1500),
    sslWarningDays: integer('ssl_warning_days').notNull().default(30),
    alertCooldownMinutes: integer('alert_cooldown_minutes').notNull().default(30),
    themePreference: text('theme_preference').notNull().default('system'), // light | dark | system
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('monitoring_settings_user_idx').on(table.userId)]
);

// 13. Saved report exports
export const reportExports = pgTable(
  'report_exports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    websiteId: uuid('website_id').references(() => websites.id, { onDelete: 'set null' }),
    reportType: text('report_type').notNull(), // WEBSITE | SECURITY | UPTIME
    periodLabel: text('period_label').notNull(), // 24H | 7D | 30D
    format: text('format').notNull(), // JSON | CSV | PDF
    summary: jsonb('summary').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('report_exports_user_idx').on(table.userId, table.createdAt)]
);

// 14. Cyber Learning modules
export const learningModules = pgTable('learning_modules', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  orderIndex: integer('order_index').notNull(),
  title: text('title').notNull(),
  category: text('category').notNull(),
  difficulty: text('difficulty').notNull(), // Beginner | Intermediate | Advanced
  estimatedMinutes: integer('estimated_minutes').notNull(),
  summary: text('summary').notNull(),
  sections: jsonb('sections').notNull(), // Array<{ heading: string; body: string; example?: string }>
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 15. User learning progress
export const learningProgress = pgTable(
  'learning_progress',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    moduleId: uuid('module_id')
      .references(() => learningModules.id, { onDelete: 'cascade' })
      .notNull(),
    completed: boolean('completed').notNull().default(false),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('learning_progress_user_module_idx').on(table.userId, table.moduleId)]
);

// 16. Interactive defensive cyber challenges (correct answer stored server-side only)
export const cyberChallenges = pgTable('cyber_challenges', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  orderIndex: integer('order_index').notNull(),
  title: text('title').notNull(),
  category: text('category').notNull(),
  difficulty: text('difficulty').notNull(), // Easy | Medium | Hard
  points: integer('points').notNull().default(100),
  instructions: text('instructions').notNull(),
  scenario: text('scenario').notNull(),
  options: jsonb('options').notNull(), // Array<{ id: string; label: string }>
  correctOptionId: text('correct_option_id').notNull(),
  explanation: text('explanation').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 17. Challenge attempts
export const challengeAttempts = pgTable(
  'challenge_attempts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    challengeId: uuid('challenge_id')
      .references(() => cyberChallenges.id, { onDelete: 'cascade' })
      .notNull(),
    submittedOptionId: text('submitted_option_id').notNull(),
    isCorrect: boolean('is_correct').notNull(),
    pointsAwarded: integer('points_awarded').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('challenge_attempts_user_idx').on(table.userId, table.createdAt),
    index('challenge_attempts_user_challenge_idx').on(table.userId, table.challengeId),
  ]
);

// 18. Security & operational audit logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => profiles.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id'),
    details: jsonb('details'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('audit_logs_user_time_idx').on(table.userId, table.createdAt)]
);
