import tls from 'node:tls';
import { resolveSafeTarget, SsrfError } from './ssrf.ts';

export interface SslInspectionResult {
  status: 'VALID' | 'EXPIRING' | 'EXPIRED' | 'INVALID' | 'UNAVAILABLE';
  isValid: boolean;
  hostnameMatches: boolean;
  issuer: string | null;
  subject: string | null;
  serialNumber: string | null;
  protocol: string | null;
  validFrom: Date | null;
  validTo: Date | null;
  daysRemaining: number | null;
  warningMessage: string | null;
}

function formatDistinguishedName(obj?: Record<string, string | string[]>): string | null {
  if (!obj) return null;
  const parts: string[] = [];
  if (obj['CN']) parts.push(Array.isArray(obj['CN']) ? obj['CN'][0] : obj['CN']);
  if (obj['O']) parts.push(Array.isArray(obj['O']) ? obj['O'][0] : obj['O']);
  return parts.length > 0 ? parts.join(' · ') : null;
}

export async function inspectSslCertificate(
  urlInput: string,
  warningThresholdDays = 30
): Promise<SslInspectionResult> {
  let target;
  try {
    target = await resolveSafeTarget(urlInput);
  } catch (err) {
    return {
      status: 'UNAVAILABLE',
      isValid: false,
      hostnameMatches: false,
      issuer: null,
      subject: null,
      serialNumber: null,
      protocol: null,
      validFrom: null,
      validTo: null,
      daysRemaining: null,
      warningMessage:
        err instanceof SsrfError
          ? err.message
          : 'Unable to resolve host for TLS inspection.',
    };
  }

  if (target.url.protocol !== 'https:') {
    return {
      status: 'INVALID',
      isValid: false,
      hostnameMatches: false,
      issuer: null,
      subject: null,
      serialNumber: null,
      protocol: null,
      validFrom: null,
      validTo: null,
      daysRemaining: null,
      warningMessage: 'Website uses plain HTTP without TLS encryption.',
    };
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: SslInspectionResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const socket = tls.connect(
      {
        host: target.pinnedIp,
        port: target.port,
        servername: target.hostname,
        // Read peer certificate even when invalid so we can report the exact failure honestly.
        // Validity is strictly determined below using socket.authorized & tls.checkServerIdentity.
        rejectUnauthorized: false,
        timeout: 8000,
      },
      () => {
        try {
          const cert = socket.getPeerCertificate(false);
          const protocol = socket.getProtocol() ?? null;
          const authorized = socket.authorized;
          const authError = socket.authorizationError
            ? String(socket.authorizationError)
            : null;

          if (!cert || Object.keys(cert).length === 0) {
            socket.end();
            finish({
              status: 'INVALID',
              isValid: false,
              hostnameMatches: false,
              issuer: null,
              subject: null,
              serialNumber: null,
              protocol,
              validFrom: null,
              validTo: null,
              daysRemaining: null,
              warningMessage: 'Server did not present a TLS peer certificate.',
            });
            return;
          }

          const identityError = tls.checkServerIdentity(target.hostname, cert);
          const hostnameMatches = !identityError;

          const validFrom = cert.valid_from ? new Date(cert.valid_from) : null;
          const validTo = cert.valid_to ? new Date(cert.valid_to) : null;
          const now = Date.now();
          const daysRemaining = validTo
            ? Math.floor((validTo.getTime() - now) / (1000 * 60 * 60 * 24))
            : null;

          const isExpired = validTo ? validTo.getTime() <= now : false;
          const notYetValid = validFrom ? validFrom.getTime() > now : false;
          const issuer = formatDistinguishedName(cert.issuer as unknown as Record<string, string | string[]>);
          const subject = formatDistinguishedName(cert.subject as unknown as Record<string, string | string[]>);
          const serialNumber = cert.serialNumber ?? null;

          socket.end();

          if (isExpired) {
            finish({
              status: 'EXPIRED',
              isValid: false,
              hostnameMatches,
              issuer,
              subject,
              serialNumber,
              protocol,
              validFrom,
              validTo,
              daysRemaining,
              warningMessage: 'TLS certificate has expired and must be renewed immediately.',
            });
            return;
          }

          if (!authorized || !hostnameMatches || notYetValid) {
            const reasons: string[] = [];
            if (!hostnameMatches) reasons.push(`hostname mismatch for ${target.hostname}`);
            if (notYetValid) reasons.push('certificate is not yet valid');
            if (!authorized && authError) reasons.push(`TLS chain error (${authError})`);
            finish({
              status: 'INVALID',
              isValid: false,
              hostnameMatches,
              issuer,
              subject,
              serialNumber,
              protocol,
              validFrom,
              validTo,
              daysRemaining,
              warningMessage: `Certificate validation failed: ${reasons.join('; ') || 'untrusted certificate'}.`,
            });
            return;
          }

          if (daysRemaining !== null && daysRemaining <= warningThresholdDays) {
            const urgency =
              daysRemaining <= 7
                ? 'critical (< 7 days)'
                : daysRemaining <= 14
                  ? 'urgent (< 14 days)'
                  : 'upcoming (< 30 days)';
            finish({
              status: 'EXPIRING',
              isValid: true,
              hostnameMatches,
              issuer,
              subject,
              serialNumber,
              protocol,
              validFrom,
              validTo,
              daysRemaining,
              warningMessage: `Certificate renewal is ${urgency}: ${daysRemaining} day(s) remaining.`,
            });
            return;
          }

          finish({
            status: 'VALID',
            isValid: true,
            hostnameMatches,
            issuer,
            subject,
            serialNumber,
            protocol,
            validFrom,
            validTo,
            daysRemaining,
            warningMessage: null,
          });
        } catch {
          socket.destroy();
          finish({
            status: 'UNAVAILABLE',
            isValid: false,
            hostnameMatches: false,
            issuer: null,
            subject: null,
            serialNumber: null,
            protocol: null,
            validFrom: null,
            validTo: null,
            daysRemaining: null,
            warningMessage: 'TLS handshake completed, but certificate metadata could not be parsed.',
          });
        }
      }
    );

    socket.on('timeout', () => {
      socket.destroy();
      finish({
        status: 'UNAVAILABLE',
        isValid: false,
        hostnameMatches: false,
        issuer: null,
        subject: null,
        serialNumber: null,
        protocol: null,
        validFrom: null,
        validTo: null,
        daysRemaining: null,
        warningMessage: 'TLS connection timed out during certificate inspection.',
      });
    });

    socket.on('error', (err) => {
      socket.destroy();
      finish({
        status: 'UNAVAILABLE',
        isValid: false,
        hostnameMatches: false,
        issuer: null,
        subject: null,
        serialNumber: null,
        protocol: null,
        validFrom: null,
        validTo: null,
        daysRemaining: null,
        warningMessage: `TLS connection failed: ${err.message}`,
      });
    });
  });
}
