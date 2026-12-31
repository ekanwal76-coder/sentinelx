import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import ipaddr from 'ipaddr.js';

export const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);
export const ALLOWED_PORTS = new Set([80, 443]);
export const MAX_REDIRECTS = 5;
export const MAX_RESPONSE_BYTES = 256 * 1024; // 256 KB strict cap
export const DEFAULT_TIMEOUT_MS = 8000;

const BLOCKED_HOSTNAME_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.home.arpa',
  '.localdomain',
  '.svc',
  '.cluster.local',
];

const BLOCKED_EXACT_HOSTNAMES = new Set([
  'localhost',
  'metadata',
  'metadata.google.internal',
  'metadata.goog',
  'kubernetes',
  'kubernetes.default',
]);

const BLOCKED_EXACT_IPS = new Set([
  '169.254.169.254',
  '169.254.170.2',
  '100.100.100.200',
  'fd00:ec2::254',
]);

export class SsrfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SsrfError';
  }
}

export interface NormalizedTarget {
  rawUrl: string;
  normalizedUrl: string;
  url: URL;
  hostname: string;
  port: number;
}

export interface ResolvedTarget extends NormalizedTarget {
  pinnedIp: string;
  family: 4 | 6;
}

export function normalizeAndValidateUrl(input: string): NormalizedTarget {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new SsrfError('Please enter a website URL.');
  }

  // Add https:// only when user clearly entered a bare domain without scheme
  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new SsrfError('Invalid URL format. Use a full address such as https://example.com.');
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    throw new SsrfError('Only http:// and https:// URLs are permitted.');
  }

  if (parsed.username || parsed.password) {
    throw new SsrfError('URLs containing embedded credentials are not permitted.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!hostname) {
    throw new SsrfError('URL must include a valid hostname.');
  }

  if (BLOCKED_EXACT_HOSTNAMES.has(hostname)) {
    throw new SsrfError('Internal or loopback hostnames are blocked.');
  }

  for (const suffix of BLOCKED_HOSTNAME_SUFFIXES) {
    if (hostname.endsWith(suffix)) {
      throw new SsrfError('Private or internal domain suffixes are blocked.');
    }
  }

  const effectivePort = parsed.port ? Number(parsed.port) : parsed.protocol === 'https:' ? 443 : 80;
  if (!Number.isInteger(effectivePort) || !ALLOWED_PORTS.has(effectivePort)) {
    throw new SsrfError('Only standard HTTP (80) and HTTPS (443) ports are permitted.');
  }

  // Reject single-label hostnames unless they are a valid public IP literal (which is checked next)
  const ipLiteral = hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname;
  const isIp = net.isIP(ipLiteral) !== 0;
  if (isIp) {
    assertPublicIp(ipLiteral);
  } else if (!hostname.includes('.')) {
    throw new SsrfError('Single-label internal hostnames are not permitted.');
  }

  // Normalize URL: lowercase host, strip fragment, strip default port, clean trailing slash for root
  parsed.hash = '';
  parsed.hostname = hostname;
  if (
    (parsed.protocol === 'https:' && effectivePort === 443) ||
    (parsed.protocol === 'http:' && effectivePort === 80)
  ) {
    parsed.port = '';
  }

  const normalizedUrl = parsed.toString();

  return {
    rawUrl: trimmed,
    normalizedUrl,
    url: parsed,
    hostname,
    port: effectivePort,
  };
}

export function assertPublicIp(rawIp: string): { normalizedIp: string; family: 4 | 6 } {
  const cleaned = rawIp.trim().toLowerCase();
  if (BLOCKED_EXACT_IPS.has(cleaned)) {
    throw new SsrfError('Access to cloud metadata endpoints is strictly blocked.');
  }

  let parsed: ipaddr.IPv4 | ipaddr.IPv6;
  try {
    parsed = ipaddr.parse(cleaned);
  } catch {
    throw new SsrfError('Unable to parse destination IP address.');
  }

  if (parsed.kind() === 'ipv6') {
    const v6 = parsed as ipaddr.IPv6;
    if (v6.isIPv4MappedAddress()) {
      const v4 = v6.toIPv4Address();
      const v4Str = v4.toString();
      if (BLOCKED_EXACT_IPS.has(v4Str) || v4.range() !== 'unicast') {
        throw new SsrfError('Destination resolves to a blocked private or reserved IP address.');
      }
      return { normalizedIp: v4Str, family: 4 };
    }
    if (v6.range() !== 'unicast') {
      throw new SsrfError('Destination resolves to a blocked private, loopback, or reserved IPv6 address.');
    }
    return { normalizedIp: v6.toNormalizedString(), family: 6 };
  }

  const v4 = parsed as ipaddr.IPv4;
  if (v4.range() !== 'unicast') {
    throw new SsrfError('Destination resolves to a blocked private, loopback, or reserved IP address.');
  }

  return { normalizedIp: v4.toString(), family: 4 };
}

export async function resolveSafeTarget(urlInput: string): Promise<ResolvedTarget> {
  const normalized = normalizeAndValidateUrl(urlInput);
  const ipLiteral =
    normalized.hostname.startsWith('[') && normalized.hostname.endsWith(']')
      ? normalized.hostname.slice(1, -1)
      : normalized.hostname;

  if (net.isIP(ipLiteral) !== 0) {
    const safe = assertPublicIp(ipLiteral);
    return { ...normalized, pinnedIp: safe.normalizedIp, family: safe.family };
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(normalized.hostname, { all: true, verbatim: true });
  } catch {
    const err = new Error('DNS resolution failed for the target hostname.');
    err.name = 'DnsFailureError';
    throw err;
  }

  if (!records || records.length === 0) {
    const err = new Error('No IP addresses resolved for the target hostname.');
    err.name = 'DnsFailureError';
    throw err;
  }

  // Validate EVERY returned DNS record so round-robin records cannot sneak in a private IP
  const validated: Array<{ normalizedIp: string; family: 4 | 6 }> = [];
  for (const record of records) {
    validated.push(assertPublicIp(record.address));
  }

  const chosen = validated.find((r) => r.family === 4) ?? validated[0];
  return {
    ...normalized,
    pinnedIp: chosen.normalizedIp,
    family: chosen.family,
  };
}

export interface HardenedFetchResult {
  httpStatus: number;
  responseTimeMs: number;
  finalUrl: string;
  redirectCount: number;
  headers: Record<string, string>;
  body: string;
  truncated: boolean;
}

function singlePinnedRequest(
  target: ResolvedTarget,
  timeoutMs: number
): Promise<{
  statusCode: number;
  headers: http.IncomingHttpHeaders;
  body: string;
  truncated: boolean;
  elapsedMs: number;
}> {
  return new Promise((resolve, reject) => {
    const startTime = process.hrtime.bigint();
    const isHttps = target.url.protocol === 'https:';
    const transport = isHttps ? https : http;
    let settled = false;

    const finishReject = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const req = transport.request(
      {
        protocol: target.url.protocol,
        hostname: target.hostname,
        port: target.port,
        path: `${target.url.pathname}${target.url.search}`,
        method: 'GET',
        timeout: timeoutMs,
        headers: {
          Host: target.url.host,
          'User-Agent': 'SentinelX-Monitor/1.0 (+defensive-monitoring)',
          Accept: 'text/html,text/plain,application/xhtml+xml;q=0.9,*/*;q=0.5',
          'Accept-Encoding': 'identity',
          Connection: 'close',
        },
        servername: isHttps ? target.hostname : undefined,
        // Pin DNS resolution to the pre-validated IP address to prevent DNS rebinding
        lookup: (_hostname, _options, callback) => {
          callback(null, target.pinnedIp, target.family);
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let totalBytes = 0;
        let truncated = false;

        res.on('data', (chunk: Buffer) => {
          if (settled) return;
          totalBytes += chunk.length;
          if (totalBytes > MAX_RESPONSE_BYTES) {
            const remaining = MAX_RESPONSE_BYTES - (totalBytes - chunk.length);
            if (remaining > 0) {
              chunks.push(chunk.subarray(0, remaining));
            }
            truncated = true;
            res.destroy();
            const elapsedMs = Math.max(
              1,
              Math.round(Number(process.hrtime.bigint() - startTime) / 1_000_000)
            );
            settled = true;
            resolve({
              statusCode: res.statusCode ?? 0,
              headers: res.headers,
              body: Buffer.concat(chunks).toString('utf8'),
              truncated,
              elapsedMs,
            });
            return;
          }
          chunks.push(chunk);
        });

        res.on('end', () => {
          if (settled) return;
          const elapsedMs = Math.max(
            1,
            Math.round(Number(process.hrtime.bigint() - startTime) / 1_000_000)
          );
          settled = true;
          resolve({
            statusCode: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
            truncated,
            elapsedMs,
          });
        });

        res.on('error', (err) => {
          finishReject(err);
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      const timeoutErr = new Error(`Request timed out after ${timeoutMs} ms.`);
      timeoutErr.name = 'TimeoutError';
      finishReject(timeoutErr);
    });

    req.on('error', (err) => {
      finishReject(err);
    });

    req.end();
  });
}

export async function hardenedFetch(
  initialUrl: string,
  options: { timeoutMs?: number; maxRedirects?: number } = {}
): Promise<HardenedFetchResult> {
  const timeoutMs = Math.min(Math.max(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, 2000), 15000);
  const maxRedirects = Math.min(options.maxRedirects ?? MAX_REDIRECTS, MAX_REDIRECTS);

  let currentUrl = initialUrl;
  let redirectCount = 0;
  let totalElapsedMs = 0;

  while (true) {
    const safeTarget = await resolveSafeTarget(currentUrl);
    const res = await singlePinnedRequest(safeTarget, timeoutMs);
    totalElapsedMs += res.elapsedMs;

    const location = res.headers['location'];
    const isRedirect =
      res.statusCode >= 300 && res.statusCode < 400 && typeof location === 'string' && location.length > 0;

    if (isRedirect) {
      redirectCount += 1;
      if (redirectCount > maxRedirects) {
        const err = new Error(`Exceeded maximum redirect limit (${maxRedirects}).`);
        err.name = 'RedirectError';
        throw err;
      }
      let nextUrl: string;
      try {
        nextUrl = new URL(location, safeTarget.normalizedUrl).toString();
      } catch {
        const err = new Error('Target returned a malformed redirect destination.');
        err.name = 'RedirectError';
        throw err;
      }
      currentUrl = nextUrl;
      continue;
    }

    const flatHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(res.headers)) {
      if (typeof v === 'string') {
        flatHeaders[k.toLowerCase()] = v;
      } else if (Array.isArray(v)) {
        flatHeaders[k.toLowerCase()] = v.join('; ');
      }
    }

    return {
      httpStatus: res.statusCode,
      responseTimeMs: totalElapsedMs,
      finalUrl: safeTarget.normalizedUrl,
      redirectCount,
      headers: flatHeaders,
      body: res.body,
      truncated: res.truncated,
    };
  }
}
