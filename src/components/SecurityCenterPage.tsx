import React, { useState, useEffect } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatDateTime, statusColorClass } from '../lib/format.ts';
import type { HeaderCheck, SslCheck, Website } from '../types.ts';

interface SecurityCenterPageProps {
  websites: Website[];
  onRefreshWebsites: () => void;
  onNotify: (type: 'success' | 'error', msg: string) => void;
}

export function SecurityCenterPage({
  websites,
  onRefreshWebsites,
  onNotify,
}: SecurityCenterPageProps) {
  const [selectedId, setSelectedId] = useState<string>(websites[0]?.id ?? '');
  const [ssl, setSsl] = useState<SslCheck | null>(null);
  const [headers, setHeaders] = useState<HeaderCheck | null>(null);
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    if (!selectedId && websites.length > 0) setSelectedId(websites[0].id);
  }, [websites, selectedId]);

  useEffect(() => {
    if (!selectedId) {
      setSsl(null);
      setHeaders(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const [sslResp, hdrResp] = await Promise.all([
          authFetch(`/api/websites/${selectedId}/ssl`),
          authFetch(`/api/websites/${selectedId}/headers`),
        ]);
        const sslData = await sslResp.json();
        const hdrData = await hdrResp.json();
        if (!cancelled) {
          setSsl(sslData.latest ?? null);
          setHeaders(hdrData.latest ?? null);
        }
      } catch {
        // leave empty on error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const handleScan = async () => {
    if (!selectedId) return;
    setScanning(true);
    try {
      const resp = await authFetch(`/api/websites/${selectedId}/check`, { method: 'POST' });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Security inspection failed.');
      const [sslResp, hdrResp] = await Promise.all([
        authFetch(`/api/websites/${selectedId}/ssl`),
        authFetch(`/api/websites/${selectedId}/headers`),
      ]);
      const sslData = await sslResp.json();
      const hdrData = await hdrResp.json();
      setSsl(sslData.latest ?? null);
      setHeaders(hdrData.latest ?? null);
      onRefreshWebsites();
      onNotify('success', 'TLS certificate and HTTP security header scan completed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Scan failed.');
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Security Center</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Genuine TLS certificate verification and configuration-level HTTP security header evaluation.
          </p>
        </div>

        {websites.length > 0 && (
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#172033] text-sm"
            >
              {websites.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleScan}
              disabled={scanning}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#4F46E5] dark:bg-[#6366F1] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
              {scanning ? 'Inspecting...' : 'Run Inspection'}
            </button>
          </div>
        )}
      </div>

      {websites.length === 0 ? (
        <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] text-center">
          <ShieldCheck className="w-6 h-6 text-slate-400 mx-auto mb-2" />
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Add a website first to inspect SSL certificates and HTTP security headers.
          </p>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-4">
            <h2 className="text-base font-semibold">SSL / TLS Certificate</h2>
            {!ssl ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No TLS data recorded for this website yet.
              </p>
            ) : (
              <dl className="space-y-3 text-sm">
                <div className="flex justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                  <dt className="text-slate-500 dark:text-slate-400">Status</dt>
                  <dd className={`font-semibold ${statusColorClass(ssl.status)}`}>{ssl.status}</dd>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                  <dt className="text-slate-500 dark:text-slate-400">Days remaining</dt>
                  <dd className="font-mono tabular-nums">
                    {ssl.daysRemaining !== null ? `${ssl.daysRemaining}d` : '—'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                  <dt className="text-slate-500 dark:text-slate-400">Hostname match</dt>
                  <dd className="font-medium">{ssl.hostnameMatches ? 'Yes' : 'No'}</dd>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                  <dt className="text-slate-500 dark:text-slate-400">Issuer</dt>
                  <dd className="font-mono text-xs text-right max-w-[60%] break-words">
                    {ssl.issuer ?? '—'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                  <dt className="text-slate-500 dark:text-slate-400">Expires</dt>
                  <dd className="font-mono text-xs">{formatDateTime(ssl.validTo)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Protocol</dt>
                  <dd className="font-mono text-xs">{ssl.protocol ?? '—'}</dd>
                </div>
                {ssl.warningMessage && (
                  <p className="pt-2 text-xs text-amber-600 dark:text-amber-400">
                    {ssl.warningMessage}
                  </p>
                )}
              </dl>
            )}
          </section>

          <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold">HTTP Security Headers</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Headers reduce browser risk but do not alone guarantee full security.
                </p>
              </div>
              {headers && (
                <span className="font-mono text-sm font-bold tabular-nums">{headers.score}/100</span>
              )}
            </div>
            {!headers ? (
              <p className="px-6 py-8 text-sm text-slate-500 dark:text-slate-400">
                No security header scan recorded yet. Click Run Inspection above.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {headers.findings.map((f) => (
                  <div key={f.headerName} className="px-6 py-4 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-semibold">{f.headerName}</span>
                      <span className={`text-xs font-semibold ${statusColorClass(f.status)}`}>
                        {f.status} · {f.severity}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{f.assessment}</p>
                    {f.status !== 'STRONG' && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Fix: {f.recommendation}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
