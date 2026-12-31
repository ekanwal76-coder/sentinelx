import { db } from '../db/index.ts';
import { learningModules, cyberChallenges } from '../db/schema.ts';

const MODULES = [
  {
    slug: 'cybersecurity-fundamentals',
    orderIndex: 1,
    title: 'Cybersecurity Fundamentals',
    category: 'Foundations',
    difficulty: 'Beginner',
    estimatedMinutes: 8,
    summary: 'Core defensive principles including the CIA triad, least privilege, and defense in depth.',
    sections: [
      {
        heading: 'The CIA Triad',
        body: 'Confidentiality keeps sensitive data private, Integrity ensures records are not altered unexpectedly, and Availability keeps systems reachable when users depend on them.',
        example: 'Example: Uptime monitoring defends Availability, TLS defends Confidentiality and Integrity.',
      },
      {
        heading: 'Least Privilege & Defense in Depth',
        body: 'Grant every account, API token, and service only the minimal access it requires. Layer controls across identity, transport, application logic, and database boundaries so one failure does not compromise everything.',
      },
    ],
  },
  {
    slug: 'website-security',
    orderIndex: 2,
    title: 'Website Security Essentials',
    category: 'Web Defense',
    difficulty: 'Beginner',
    estimatedMinutes: 10,
    summary: 'Protecting web applications from misconfiguration, untrusted input, and exposed surfaces.',
    sections: [
      {
        heading: 'Reducing Attack Surface',
        body: 'Disable unused routes, remove directory listings, keep dependencies patched, and enforce ownership verification before monitoring or acting on external domains.',
      },
      {
        heading: 'Safe Outbound Requests',
        body: 'Whenever a server fetches user-supplied URLs, validate schemes, block private and loopback IP ranges, pin DNS resolution, and inspect every redirect hop.',
        example: 'Blocked ranges: 127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 169.254.169.254.',
      },
    ],
  },
  {
    slug: 'ssl-tls-basics',
    orderIndex: 3,
    title: 'SSL/TLS Certificate Basics',
    category: 'Transport Security',
    difficulty: 'Beginner',
    estimatedMinutes: 12,
    summary: 'How X.509 certificates, certificate chains, hostname verification, and renewals protect HTTPS traffic.',
    sections: [
      {
        heading: 'Trust Chains and Hostname Matching',
        body: 'Browsers validate that a certificate is signed by a trusted Certificate Authority, is within its validity window, and lists the requested domain in its Subject Alternative Name (SAN).',
      },
      {
        heading: 'Proactive Renewal Windows',
        body: 'Track expiration at 30-day, 14-day, and 7-day thresholds. Automated renewal with alerts prevents sudden service outages and browser warning screens.',
        example: 'Common TLS check: verify valid_to, valid_from, issuer CN, and exact hostname match.',
      },
    ],
  },
  {
    slug: 'http-security-headers',
    orderIndex: 4,
    title: 'HTTP Security Headers',
    category: 'Browser Hardening',
    difficulty: 'Intermediate',
    estimatedMinutes: 14,
    summary: 'Understanding CSP, HSTS, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, and X-Frame-Options.',
    sections: [
      {
        heading: 'High-Impact Response Headers',
        body: 'Strict-Transport-Security enforces HTTPS across repeat visits, X-Content-Type-Options: nosniff prevents MIME confusion, and Content-Security-Policy limits where scripts and frames can load.',
        example: 'Strict-Transport-Security: max-age=31536000; includeSubDomains; preload',
      },
      {
        heading: 'Evaluating Values, Not Just Presence',
        body: "A header that exists can still be weak. For example, a CSP containing 'unsafe-eval' or wildcard sources provides far weaker protection than explicit origins or nonces.",
      },
    ],
  },
  {
    slug: 'authentication-and-authorization',
    orderIndex: 5,
    title: 'Authentication & Authorization',
    category: 'Identity',
    difficulty: 'Intermediate',
    estimatedMinutes: 12,
    summary: 'Verifying who a user is separately from confirming what resources they are allowed to access.',
    sections: [
      {
        heading: 'Token Verification on Every Route',
        body: 'Never trust a client-sent user ID. Verify the cryptographic signature and expiration of every bearer token on the server before querying user records.',
      },
      {
        heading: 'Preventing Cross-User Access',
        body: 'Every database lookup or mutation for a website, alert, or report must filter strictly by the authenticated owner ID so one user cannot read or alter another user’s data.',
      },
    ],
  },
  {
    slug: 'common-web-vulnerabilities',
    orderIndex: 6,
    title: 'Common Web Vulnerabilities',
    category: 'Risk Awareness',
    difficulty: 'Intermediate',
    estimatedMinutes: 15,
    summary: 'Defensive overview of XSS, SQL injection, SSRF, clickjacking, and broken access control.',
    sections: [
      {
        heading: 'Injection & Output Encoding',
        body: 'Use parameterized queries or type-safe ORMs for all database access, and render untrusted strings through safe framework bindings rather than raw HTML sinks.',
      },
      {
        heading: 'Server-Side Request Forgery (SSRF)',
        body: 'SSRF occurs when an attacker coerces a server into requesting internal resources or cloud metadata services. Strict IP allow/deny validation and redirect checking mitigate it.',
      },
    ],
  },
  {
    slug: 'defensive-security-practices',
    orderIndex: 7,
    title: 'Defensive Security Operations',
    category: 'Operations',
    difficulty: 'Intermediate',
    estimatedMinutes: 10,
    summary: 'Alert deduplication, incident triage, audit logging, and honest observability practices.',
    sections: [
      {
        heading: 'Avoiding Alert Fatigue',
        body: 'Deduplicate active alerts by resource and event type, apply cooldown windows, and auto-resolve downtime alerts only after a confirmed healthy response.',
      },
      {
        heading: 'Structured Audit Trails',
        body: 'Log security-relevant actions such as verification changes, monitoring toggles, and report exports without ever recording passwords, raw tokens, or API keys.',
      },
    ],
  },
  {
    slug: 'secure-web-development',
    orderIndex: 8,
    title: 'Secure Web Development Lifecycle',
    category: 'Engineering',
    difficulty: 'Advanced',
    estimatedMinutes: 14,
    summary: 'Embedding input validation, secret hygiene, error handling, and security headers directly into builds.',
    sections: [
      {
        heading: 'Strict Schema Validation & Error Hygiene',
        body: 'Validate incoming JSON with Zod schemas on every API endpoint. Return plain, helpful error messages to users while logging diagnostic details only on the server.',
      },
      {
        heading: 'Secret Management',
        body: 'Store database passwords, signing secrets, and email provider keys exclusively in server environment variables. Never embed private secrets in client bundles.',
      },
    ],
  },
];

const CHALLENGES = [
  {
    slug: 'header-nosniff',
    orderIndex: 1,
    title: 'Prevent MIME Sniffing',
    category: 'Security Headers',
    difficulty: 'Easy',
    points: 100,
    instructions: 'Select the exact HTTP response header and value that instructs browsers not to guess content types.',
    scenario: 'A user uploads a text file that contains JavaScript markup. You want the browser to strictly respect the declared Content-Type header.',
    options: [
      { id: 'a', label: 'X-Content-Type-Options: nosniff' },
      { id: 'b', label: 'X-Frame-Options: DENY' },
      { id: 'c', label: 'Referrer-Policy: no-referrer' },
      { id: 'd', label: 'Cache-Control: no-store' },
    ],
    correctOptionId: 'a',
    explanation: 'X-Content-Type-Options: nosniff stops browsers from MIME-sniffing a response away from its declared Content-Type.',
  },
  {
    slug: 'hsts-max-age',
    orderIndex: 2,
    title: 'Evaluate HSTS Configuration',
    category: 'Transport Security',
    difficulty: 'Easy',
    points: 100,
    instructions: 'Identify the strongest Strict-Transport-Security header configuration.',
    scenario: 'An enterprise web application serves all domains and subdomains exclusively over HTTPS.',
    options: [
      { id: 'a', label: 'max-age=300' },
      { id: 'b', label: 'max-age=31536000; includeSubDomains; preload' },
      { id: 'c', label: 'max-age=0; includeSubDomains' },
      { id: 'd', label: 'enabled=true' },
    ],
    correctOptionId: 'b',
    explanation: 'A 1-year max-age (31536000 seconds) with includeSubDomains and preload provides strong long-term HTTPS enforcement.',
  },
  {
    slug: 'ssrf-metadata',
    orderIndex: 3,
    title: 'Identify SSRF Metadata Risk',
    category: 'Application Security',
    difficulty: 'Medium',
    points: 150,
    instructions: 'Choose which URL must always be rejected by a server-side uptime checker.',
    scenario: 'A user submits a URL to be monitored from your backend server running inside cloud infrastructure.',
    options: [
      { id: 'a', label: 'https://status.example.org/health' },
      { id: 'b', label: 'http://169.254.169.254/latest/meta-data/' },
      { id: 'c', label: 'https://docs.python.org/3/' },
      { id: 'd', label: 'https://www.ietf.org/' },
    ],
    correctOptionId: 'b',
    explanation: '169.254.169.254 is the link-local cloud instance metadata endpoint and must always be blocked by outbound request guards.',
  },
  {
    slug: 'csp-weakness',
    orderIndex: 4,
    title: 'Spot the Weak CSP Directive',
    category: 'Security Headers',
    difficulty: 'Medium',
    points: 150,
    instructions: 'Determine which Content-Security-Policy configuration weakens XSS defense the most.',
    scenario: 'During a security review, four applications report having a CSP header configured.',
    options: [
      { id: 'a', label: "default-src 'self'; object-src 'none'" },
      { id: 'b', label: "default-src 'self'; frame-ancestors 'none'" },
      { id: 'c', label: "default-src * 'unsafe-inline' 'unsafe-eval'" },
      { id: 'd', label: "default-src 'self'; script-src 'self'; base-uri 'self'" },
    ],
    correctOptionId: 'c',
    explanation: "Allowing wildcard origins alongside 'unsafe-inline' and 'unsafe-eval' largely negates CSP protection against script injection.",
  },
  {
    slug: 'ssl-expiry-triage',
    orderIndex: 5,
    title: 'SSL Certificate Hostname Mismatch',
    category: 'Transport Security',
    difficulty: 'Medium',
    points: 150,
    instructions: 'Choose the right status classification for this TLS inspection finding.',
    scenario: 'A monitor inspects https://portal.acme.test. The certificate is valid until next year and signed by a trusted CA, but its SAN only lists www.acme.test.',
    options: [
      { id: 'a', label: 'VALID — expiration date is still in the future' },
      { id: 'b', label: 'INVALID — hostname does not match the certificate identity' },
      { id: 'c', label: 'EXPIRING — renew within 30 days' },
      { id: 'd', label: 'UNKNOWN — CA signature is present' },
    ],
    correctOptionId: 'b',
    explanation: 'A certificate whose SAN/hostname does not match the requested domain fails TLS identity verification and must be marked INVALID.',
  },
  {
    slug: 'password-strength',
    orderIndex: 6,
    title: 'Evaluate Password Strength',
    category: 'Authentication',
    difficulty: 'Easy',
    points: 100,
    instructions: 'Select the strongest passphrase recommendation according to modern defensive guidance.',
    scenario: 'You are advising teammates on selecting high-entropy credentials for administrator accounts.',
    options: [
      { id: 'a', label: 'P@ssw0rd1!' },
      { id: 'b', label: 'company2026!' },
      { id: 'c', label: 'amber-compass-kettle-ridge-74-harbor' },
      { id: 'd', label: 'Qwerty12345' },
    ],
    correctOptionId: 'c',
    explanation: 'Long random multi-word passphrases deliver far higher entropy than short predictable substitutions.',
  },
  {
    slug: 'dns-rebinding-defense',
    orderIndex: 7,
    title: 'Defend Against DNS Rebinding',
    category: 'Application Security',
    difficulty: 'Hard',
    points: 200,
    instructions: 'Pick the control that directly closes the time-of-check to time-of-use gap in DNS validation.',
    scenario: 'Your server validates a domain resolves to a public IP before calling fetch(url). An attacker configures a 0-second TTL DNS record that swaps to 127.0.0.1 on the second lookup.',
    options: [
      { id: 'a', label: 'Check the URL string with a regex for the word localhost' },
      { id: 'b', label: 'Pin the validated IP address directly in the outbound socket connection' },
      { id: 'c', label: 'Increase the HTTP timeout from 5s to 30s' },
      { id: 'd', label: 'Disable TLS certificate validation' },
    ],
    correctOptionId: 'b',
    explanation: 'Connecting directly to the validated IP (while preserving Host header and TLS SNI) guarantees the socket cannot rebind to an internal address.',
  },
  {
    slug: 'broken-access-control',
    orderIndex: 8,
    title: 'Prevent Cross-User Data Access',
    category: 'Authorization',
    difficulty: 'Medium',
    points: 150,
    instructions: 'Select the safest backend query design for GET /api/websites/:id.',
    scenario: 'An authenticated user requests monitoring history for a specific website UUID.',
    options: [
      { id: 'a', label: 'Query by website id only, because UUIDs are hard to guess' },
      { id: 'b', label: 'Filter strictly by BOTH website id AND the verified session userId' },
      { id: 'c', label: 'Read userId from the request body JSON' },
      { id: 'd', label: 'Hide the button in the frontend for other users' },
    ],
    correctOptionId: 'b',
    explanation: 'Obscurity and client-side hiding are not authorization. Always enforce ownership in server-side queries using the verified session identity.',
  },
  {
    slug: 'sql-injection-fix',
    orderIndex: 9,
    title: 'Parameterized Query Selection',
    category: 'Secure Coding',
    difficulty: 'Easy',
    points: 100,
    instructions: 'Select the approach that eliminates SQL injection risk when filtering websites by name.',
    scenario: 'Users type arbitrary search strings into the dashboard filter bar.',
    options: [
      { id: 'a', label: "Concatenate the input directly into 'WHERE name = ' + query" },
      { id: 'b', label: 'Use parameterized queries / Drizzle query builders with bound values' },
      { id: 'c', label: 'Remove spaces from the search input on the client' },
      { id: 'd', label: 'Base64-encode the SQL statement' },
    ],
    correctOptionId: 'b',
    explanation: 'Parameterized queries separate SQL structure from untrusted data values so input can never alter query logic.',
  },
  {
    slug: 'clickjacking-header',
    orderIndex: 10,
    title: 'Defend Against Clickjacking',
    category: 'Security Headers',
    difficulty: 'Easy',
    points: 100,
    instructions: 'Identify the HTTP header pair that prevents third-party sites from embedding your admin console in an iframe.',
    scenario: 'Your settings dashboard contains buttons to pause monitoring and revoke tokens.',
    options: [
      { id: 'a', label: "X-Frame-Options: DENY and CSP frame-ancestors 'none'" },
      { id: 'b', label: 'Access-Control-Allow-Origin: *' },
      { id: 'c', label: 'Strict-Transport-Security: max-age=3600' },
      { id: 'd', label: 'Accept-Encoding: gzip' },
    ],
    correctOptionId: 'a',
    explanation: "Combining X-Frame-Options: DENY with CSP frame-ancestors 'none' blocks unauthorized framing across both legacy and modern browsers.",
  },
];

let seededOnce = false;

export async function ensureEducationalSeedData(): Promise<void> {
  if (seededOnce) return;

  for (const mod of MODULES) {
    await db
      .insert(learningModules)
      .values(mod)
      .onConflictDoUpdate({
        target: learningModules.slug,
        set: {
          orderIndex: mod.orderIndex,
          title: mod.title,
          category: mod.category,
          difficulty: mod.difficulty,
          estimatedMinutes: mod.estimatedMinutes,
          summary: mod.summary,
          sections: mod.sections,
          updatedAt: new Date(),
        },
      });
  }

  for (const ch of CHALLENGES) {
    await db
      .insert(cyberChallenges)
      .values(ch)
      .onConflictDoUpdate({
        target: cyberChallenges.slug,
        set: {
          orderIndex: ch.orderIndex,
          title: ch.title,
          category: ch.category,
          difficulty: ch.difficulty,
          points: ch.points,
          instructions: ch.instructions,
          scenario: ch.scenario,
          options: ch.options,
          correctOptionId: ch.correctOptionId,
          explanation: ch.explanation,
          updatedAt: new Date(),
        },
      });
  }

  seededOnce = true;
}
