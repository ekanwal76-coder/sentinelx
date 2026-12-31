import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import { hardenedFetch, SsrfError } from './ssrf.ts';

export function generateOwnershipToken(): string {
  return `sentinelx-verify=${crypto.randomBytes(24).toString('hex')}`;
}

export interface VerificationAttemptResult {
  verified: boolean;
  message: string;
}

export async function verifyOwnershipToken(
  method: 'DNS_TXT' | 'FILE_HOSTED',
  hostname: string,
  normalizedUrl: string,
  expectedToken: string
): Promise<VerificationAttemptResult> {
  if (method === 'DNS_TXT') {
    const candidates = [`_sentinelx.${hostname}`, hostname];
    for (const domain of candidates) {
      try {
        const records = await dns.resolveTxt(domain);
        const flattened = records.map((chunks) => chunks.join('').trim());
        if (flattened.some((txt) => txt === expectedToken || txt.includes(expectedToken))) {
          return {
            verified: true,
            message: `Verified via DNS TXT record on ${domain}.`,
          };
        }
      } catch {
        // Continue checking the next DNS TXT candidate
      }
    }
    return {
      verified: false,
      message: `Expected TXT record not found on _sentinelx.${hostname} or ${hostname}. DNS propagation can take a few minutes.`,
    };
  }

  // FILE_HOSTED verification via hardened SSRF-protected HTTP client
  let verificationUrl: string;
  try {
    const parsed = new URL(normalizedUrl);
    verificationUrl = `${parsed.protocol}//${parsed.host}/.well-known/sentinelx-verify.txt`;
  } catch {
    return { verified: false, message: 'Invalid website URL for file-hosted verification.' };
  }

  try {
    const res = await hardenedFetch(verificationUrl, { timeoutMs: 8000, maxRedirects: 3 });
    if (res.httpStatus < 200 || res.httpStatus >= 300) {
      return {
        verified: false,
        message: `Verification file returned HTTP ${res.httpStatus}. Ensure /.well-known/sentinelx-verify.txt is publicly readable.`,
      };
    }
    const content = res.body.trim();
    if (content === expectedToken || content.split(/\r?\n/).some((line) => line.trim() === expectedToken)) {
      return {
        verified: true,
        message: `Verified via hosted file at ${res.finalUrl}.`,
      };
    }
    return {
      verified: false,
      message: 'Verification file was reachable, but its contents did not match the assigned token.',
    };
  } catch (err) {
    if (err instanceof SsrfError) {
      return { verified: false, message: err.message };
    }
    return {
      verified: false,
      message:
        err instanceof Error
          ? `Could not fetch verification file: ${err.message}`
          : 'Could not reach verification file.',
    };
  }
}
