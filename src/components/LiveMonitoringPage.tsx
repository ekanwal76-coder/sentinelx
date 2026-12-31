import React, { useState, useEffect, useCallback } from 'react';
import { Play, RefreshCw } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatDateTime, formatRelativeTime, statusColorClass } from '../lib/format.ts';
import type { MonitoringJob, Website } from '../types.ts';

interface LiveMonitoringPageProps {
  websites: Website[];
  onRefreshWebsites: () => void;
  onSelectWebsite: (id: string) => void;
  onNotify: (type: 'success' | 'error', msg: string) => void;
}

export function LiveMonitoringPage({
  websites,
  onRefreshWebsites,
  onSelectWebsite,
  onNotify,
}: LiveMonitoringPageProps) {
  const [jobs, setJobs] = useState<MonitoringJob[]>([]);
  const [runningBatch, setRunningBatch] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);

  const loadJobs = useCallback(async () => {
    try {
      const resp = await authFetch('/api/jobs');
      const data = await resp.json();
      if (resp.ok) setJobs(data.jobs ?? []);
    } catch {
      // handled silently on secondary list
    }
  }, []);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const handleRunBatch = async () => {
    setRunningBatch(true);
    try {
      const resp = await authFetch('/api/cron/monitor');
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Batch run failed.');
      onNotify(
        data.skipped ? 'error' : 'success',
        data.summaryMessage || data.reason || 'Monitoring batch finished.'
      );
      onRefreshWebsites();
      await loadJobs();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Batch failed.');
    } finally {
      setRunningBatch(false);
    }
  };

  const handleSingleCheck = async (site: Website) => {
    setCheckingId(site.id);
    try {
      const resp = await authFetch(`/api/websites/${site.id}/check`, { method: 'POST' });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Check failed.');
      onNotify('success', `${site.name}: ${data.result.status}`);
      onRefreshWebsites();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Check failed.');
    } finally {
      setCheckingId(null);
    }
  };

  const verifiedActiveCount = websites.filter(
    (w) => w.verificationStatus === 'VERIFIED' && w.monitoringEnabled
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Live Monitoring</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Execute real outbound checks and review overlap-safe monitoring batch logs.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRunBatch}
          disabled={runningBatch}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#4F46E5] dark:bg-[#6366F1] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          {runningBatch ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Play className="w-3.5 h-3.5" />
          )}
          {runningBatch ? 'Running batch...' : `Run verified batch (${verifiedActiveCount})`}
        </button>
      </div>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold">Registered endpoints</h2>
        </div>
        {websites.length === 0 ? (
          <p className="px-6 py-8 text-sm text-slate-500 dark:text-slate-400">
            Add a website to begin live monitoring.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {websites.map((site) => (
              <div
                key={site.id}
                className="px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onSelectWebsite(site.id)}
                    className="font-semibold text-sm hover:text-[#4F46E5] dark:hover:text-indigo-400"
                  >
                    {site.name}
                  </button>
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                    {site.normalizedUrl} · HTTP {site.lastHttpStatus ?? '—'} ·{' '}
                    {site.lastResponseTimeMs !== null ? `${site.lastResponseTimeMs} ms` : 'no timing'}
                  </p>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <span className={`text-xs font-semibold ${statusColorClass(site.currentStatus)}`}>
                    {site.currentStatus}
                  </span>
                  <span className="text-xs font-mono text-slate-400">
                    {formatRelativeTime(site.lastCheckedAt)}
                  </span>
                  <button
                    type="button"
                    disabled={checkingId === site.id}
                    onClick={() => handleSingleCheck(site)}
                    className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    {checkingId === site.id ? 'Checking...' : 'Check Now'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold">Recent monitoring jobs</h2>
        </div>
        {jobs.length === 0 ? (
          <p className="px-6 py-8 text-sm text-slate-500 dark:text-slate-400">
            No batch jobs have run yet. Verify ownership on at least one website and run a batch above.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-6 py-3">Started</th>
                  <th className="px-4 py-3">Trigger</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Checked</th>
                  <th className="px-6 py-3">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {jobs.map((job) => (
                  <tr key={job.id}>
                    <td className="px-6 py-3 font-mono text-xs text-slate-500 dark:text-slate-400">
                      {formatDateTime(job.startedAt)}
                    </td>
                    <td className="px-4 py-3 text-xs">{job.triggerType}</td>
                    <td className={`px-4 py-3 text-xs font-semibold ${statusColorClass(job.status)}`}>
                      {job.status}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                      {job.websitesChecked}
                    </td>
                    <td className="px-6 py-3 text-xs text-slate-600 dark:text-slate-400">
                      {job.summaryMessage ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
