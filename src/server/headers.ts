export type HeaderSeverity = 'PASS' | 'INFO' | 'WARNING' | 'CRITICAL';

export interface HeaderFinding {
  headerName: string;
  present: boolean;
  value: string | null;
  status: 'STRONG' | 'WEAK' | 'MISSING';
  severity: HeaderSeverity;
  assessment: string;
  recommendation: string;
}

export interface HeaderAnalysisResult {
  findings: HeaderFinding[];
  presentCount: number;
  missingCount: number;
  warningCount: number;
  score: number;
  note: string;
}

export function analyzeSecurityHeaders(
  headers: Record<string, string>,
  isHttps: boolean
): HeaderAnalysisResult {
  const findings: HeaderFinding[] = [];

  // 1. Content-Security-Policy
  const csp = headers['content-security-policy'] ?? null;
  if (!csp) {
    findings.push({
      headerName: 'Content-Security-Policy',
      present: false,
      value: null,
      status: 'MISSING',
      severity: 'WARNING',
      assessment: 'Missing CSP leaves the browser without explicit restrictions on script, frame, or asset origins.',
      recommendation:
        "Define a strict policy starting with default-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'self'.",
    });
  } else {
    const lower = csp.toLowerCase();
    const hasUnsafeEval = lower.includes("'unsafe-eval'");
    const hasUnsafeInline = lower.includes("'unsafe-inline'");
    const hasWildcard = /(^|\s)\*(\s|;|$)/.test(lower);
    const hasDefaultOrScript = lower.includes('default-src') || lower.includes('script-src');
    if (hasUnsafeEval || hasWildcard || !hasDefaultOrScript) {
      findings.push({
        headerName: 'Content-Security-Policy',
        present: true,
        value: csp,
        status: 'WEAK',
        severity: 'WARNING',
        assessment: hasUnsafeEval
          ? "CSP permits 'unsafe-eval', which weakens protection against code injection."
          : hasWildcard
            ? 'CSP uses a wildcard (*) source, allowing assets from arbitrary origins.'
            : 'CSP is present but omits default-src and script-src fallback directives.',
        recommendation:
          "Replace wildcards and 'unsafe-eval' with explicit allowlisted origins, nonces, or SHA-256 script hashes.",
      });
    } else if (hasUnsafeInline) {
      findings.push({
        headerName: 'Content-Security-Policy',
        present: true,
        value: csp,
        status: 'WEAK',
        severity: 'INFO',
        assessment: "CSP is configured, though 'unsafe-inline' reduces script/style injection resistance.",
        recommendation: "Migrate inline scripts to nonces or hashes and remove 'unsafe-inline' where feasible.",
      });
    } else {
      findings.push({
        headerName: 'Content-Security-Policy',
        present: true,
        value: csp,
        status: 'STRONG',
        severity: 'PASS',
        assessment: 'CSP defines explicit resource directives without wildcard or unsafe-eval allowances.',
        recommendation: 'Review directives periodically and monitor CSP violation reports.',
      });
    }
  }

  // 2. Strict-Transport-Security
  const hsts = headers['strict-transport-security'] ?? null;
  if (!hsts) {
    findings.push({
      headerName: 'Strict-Transport-Security',
      present: false,
      value: null,
      status: 'MISSING',
      severity: isHttps ? 'WARNING' : 'CRITICAL',
      assessment: isHttps
        ? 'Missing HSTS allows initial connections to be downgraded from HTTPS to HTTP.'
        : 'Site responded without HTTPS and lacks HSTS protection.',
      recommendation:
        'Enable HTTPS everywhere and send Strict-Transport-Security: max-age=31536000; includeSubDomains; preload.',
    });
  } else {
    const match = /max-age\s*=\s*(\d+)/i.exec(hsts);
    const maxAge = match ? Number(match[1]) : 0;
    const hasSubdomains = /includesubdomains/i.test(hsts);
    if (maxAge < 15768000) {
      findings.push({
        headerName: 'Strict-Transport-Security',
        present: true,
        value: hsts,
        status: 'WEAK',
        severity: 'WARNING',
        assessment: `HSTS max-age (${maxAge}s) is shorter than the recommended 6–12 months.`,
        recommendation: 'Increase max-age to at least 31536000 (1 year) and add includeSubDomains.',
      });
    } else if (!hasSubdomains) {
      findings.push({
        headerName: 'Strict-Transport-Security',
        present: true,
        value: hsts,
        status: 'WEAK',
        severity: 'INFO',
        assessment: 'HSTS is enabled with strong duration, though subdomains are not explicitly covered.',
        recommendation: 'Add includeSubDomains after confirming all subdomains support valid HTTPS.',
      });
    } else {
      findings.push({
        headerName: 'Strict-Transport-Security',
        present: true,
        value: hsts,
        status: 'STRONG',
        severity: 'PASS',
        assessment: `HSTS enforces HTTPS with max-age=${maxAge}s across subdomains.`,
        recommendation: 'Consider HSTS preload submission if every subdomain is permanently HTTPS.',
      });
    }
  }

  // 3. X-Content-Type-Options
  const xcto = headers['x-content-type-options'] ?? null;
  if (!xcto) {
    findings.push({
      headerName: 'X-Content-Type-Options',
      present: false,
      value: null,
      status: 'MISSING',
      severity: 'WARNING',
      assessment: 'Without nosniff, browsers may MIME-sniff responses and misinterpret non-script files.',
      recommendation: 'Send X-Content-Type-Options: nosniff on all HTTP responses.',
    });
  } else if (xcto.trim().toLowerCase() !== 'nosniff') {
    findings.push({
      headerName: 'X-Content-Type-Options',
      present: true,
      value: xcto,
      status: 'WEAK',
      severity: 'WARNING',
      assessment: `Unexpected value "${xcto}". Only "nosniff" is recognized by modern browsers.`,
      recommendation: 'Set X-Content-Type-Options strictly to nosniff.',
    });
  } else {
    findings.push({
      headerName: 'X-Content-Type-Options',
      present: true,
      value: xcto,
      status: 'STRONG',
      severity: 'PASS',
      assessment: 'Correctly configured to prevent MIME type sniffing.',
      recommendation: 'Maintain this header across static assets and API responses.',
    });
  }

  // 4. Referrer-Policy
  const rp = headers['referrer-policy'] ?? null;
  const strongRp = new Set([
    'no-referrer',
    'same-origin',
    'strict-origin',
    'strict-origin-when-cross-origin',
  ]);
  const weakRp = new Set(['unsafe-url', 'no-referrer-when-downgrade', 'origin-when-cross-origin']);
  if (!rp) {
    findings.push({
      headerName: 'Referrer-Policy',
      present: false,
      value: null,
      status: 'MISSING',
      severity: 'INFO',
      assessment: 'Header is absent; browsers apply default referrer behavior which may vary.',
      recommendation: 'Set Referrer-Policy: strict-origin-when-cross-origin or no-referrer.',
    });
  } else {
    const tokens = rp
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    const effective = tokens[tokens.length - 1] ?? '';
    if (weakRp.has(effective)) {
      findings.push({
        headerName: 'Referrer-Policy',
        present: true,
        value: rp,
        status: 'WEAK',
        severity: effective === 'unsafe-url' ? 'WARNING' : 'INFO',
        assessment: `Policy "${effective}" can expose full URL paths or query parameters to third-party origins.`,
        recommendation: 'Change Referrer-Policy to strict-origin-when-cross-origin.',
      });
    } else if (strongRp.has(effective)) {
      findings.push({
        headerName: 'Referrer-Policy',
        present: true,
        value: rp,
        status: 'STRONG',
        severity: 'PASS',
        assessment: `Effective policy "${effective}" restricts cross-origin referrer leakage.`,
        recommendation: 'Keep this setting aligned with analytics and privacy requirements.',
      });
    } else {
      findings.push({
        headerName: 'Referrer-Policy',
        present: true,
        value: rp,
        status: 'WEAK',
        severity: 'INFO',
        assessment: `Unrecognized or broad policy "${effective}".`,
        recommendation: 'Use a standard value such as strict-origin-when-cross-origin.',
      });
    }
  }

  // 5. Permissions-Policy
  const pp = headers['permissions-policy'] ?? null;
  if (!pp) {
    findings.push({
      headerName: 'Permissions-Policy',
      present: false,
      value: null,
      status: 'MISSING',
      severity: 'INFO',
      assessment: 'Browser features (camera, microphone, geolocation) are not explicitly restricted.',
      recommendation:
        'Send Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=() for unused APIs.',
    });
  } else if (!pp.includes('=') || pp.trim().length < 5) {
    findings.push({
      headerName: 'Permissions-Policy',
      present: true,
      value: pp,
      status: 'WEAK',
      severity: 'INFO',
      assessment: 'Header is present but does not appear to contain valid feature directives.',
      recommendation: 'Specify explicit directives such as camera=(), microphone=(), geolocation=().',
    });
  } else {
    findings.push({
      headerName: 'Permissions-Policy',
      present: true,
      value: pp,
      status: 'STRONG',
      severity: 'PASS',
      assessment: 'Explicit browser feature restrictions are declared.',
      recommendation: 'Audit permitted origins periodically as third-party integrations change.',
    });
  }

  // 6. X-Frame-Options
  const xfo = headers['x-frame-options'] ?? null;
  const cspHasFrameAncestors = Boolean(csp && /frame-ancestors\s+/i.test(csp));
  if (!xfo) {
    findings.push({
      headerName: 'X-Frame-Options',
      present: false,
      value: null,
      status: cspHasFrameAncestors ? 'STRONG' : 'MISSING',
      severity: cspHasFrameAncestors ? 'PASS' : 'WARNING',
      assessment: cspHasFrameAncestors
        ? 'X-Frame-Options is omitted, though framing is controlled via CSP frame-ancestors.'
        : 'Missing clickjacking defense; page may be embedded in external iframes.',
      recommendation:
        "Add X-Frame-Options: DENY (or SAMEORIGIN) and CSP frame-ancestors 'none' for full coverage.",
    });
  } else {
    const val = xfo.trim().toUpperCase();
    if (val === 'DENY' || val === 'SAMEORIGIN') {
      findings.push({
        headerName: 'X-Frame-Options',
        present: true,
        value: xfo,
        status: 'STRONG',
        severity: 'PASS',
        assessment: `Configured as ${val}, helping defend against clickjacking in legacy and modern browsers.`,
        recommendation: "Pair with CSP frame-ancestors for granular origin rules.",
      });
    } else {
      findings.push({
        headerName: 'X-Frame-Options',
        present: true,
        value: xfo,
        status: 'WEAK',
        severity: 'WARNING',
        assessment: `Value "${xfo}" is deprecated or invalid in modern browsers.`,
        recommendation: "Replace with DENY or SAMEORIGIN and use CSP frame-ancestors.",
      });
    }
  }

  const presentCount = findings.filter((f) => f.present).length;
  const missingCount = findings.filter((f) => !f.present).length;
  const warningCount = findings.filter((f) => f.severity === 'WARNING' || f.severity === 'CRITICAL').length;

  let points = 0;
  for (const f of findings) {
    if (f.status === 'STRONG') points += 100 / findings.length;
    else if (f.status === 'WEAK') points += 50 / findings.length;
  }

  return {
    findings,
    presentCount,
    missingCount,
    warningCount,
    score: Math.round(points),
    note: 'HTTP security headers reduce browser-level risk, but do not on their own prove a website is completely secure.',
  };
}
