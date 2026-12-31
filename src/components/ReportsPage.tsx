import React, { useState, useEffect, useCallback } from 'react';
import { FileDown, FileText } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { downloadReportCsv, downloadReportPdf, formatDateTime } from '../lib/format.ts';
import type { ReportRecord, Website } from '../types.ts';

interface ReportsPageProps {
  websites: Website[];
  onNotify: (type: 'success' | 'error', msg: string) => void;
}

export function ReportsPage({ websites, onNotify }: ReportsPageProps) {
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [activeReport, setActiveReport] = useState<ReportRecord | null>(null);
  const [websiteId, setWebsiteId] = useState<string>('');
  const [reportType, setReportType] = useState<'WEBSITE' | 'SECURITY' | 'UPTIME'>('UPTIME');
  const [periodLabel, setPeriodLabel] = useState<'24H' | '7D' | '30D'>('7D');
  const [generating, setGenerating] = useState(false);

  const loadReports = useCallback(async () => {
    try {
      const resp = await authFetch('/api/reports');
      const data = await resp.json();
      if (resp.ok) {
        const list = (data.reports ?? []) as ReportRecord[];
        setReports(list);
        if (!activeReport && list.length > 0) setActiveReport(list[0]);
      }
    } catch {
      // handled cleanly
    }
  }, [activeReport]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const resp = await authFetch('/api/reports/generate', {
        method: 'POST',
        body: JSON.stringify({
          websiteId: websiteId || undefined,
          reportType,
          periodLabel,
          format: 'JSON',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not generate report.');
      setActiveReport(data.report);
      setReports((prev) => [data.report, ...prev]);
      onNotify('success', 'Report generated from stored monitoring records.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Report generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Reports</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Generate uptime, security, and website reports strictly from recorded PostgreSQL data. Export as CSV or PDF.
        </p>
      </div>

      <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
        <h2 className="text-base font-semibold mb-4">Generate new report</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Website scope
            </label>
            <select
              value={websiteId}
              onChange={(e) => setWebsiteId(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-sm"
            >
              <option value="">All websites</option>
              {websites.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Report type
            </label>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value as typeof reportType)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-sm"
            >
              <option value="UPTIME">Uptime report</option>
              <option value="SECURITY">Security report</option>
              <option value="WEBSITE">Complete website summary</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Reporting period
            </label>
            <select
              value={periodLabel}
              onChange={(e) => setPeriodLabel(e.target.value as typeof periodLabel)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-sm"
            >
              <option value="24H">Last 24 Hours</option>
              <option value="7D">Last 7 Days</option>
              <option value="30D">Last 30 Days</option>
            </select>
          </div>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className="h-10 px-4 rounded-lg bg-[#4F46E5] dark:bg-[#6366F1] text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60"
          >
            {generating ? 'Generating...' : 'Generate Report'}
          </button>
        </div>
      </section>

      {activeReport && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">
                {activeReport.reportType} report · {activeReport.periodLabel}
              </h2>
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                Generated {formatDateTime(activeReport.summary.generatedAt)} ·{' '}
                {activeReport.summary.totalChecks} checks
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => downloadReportCsv(activeReport)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <FileDown className="w-3.5 h-3.5" />
                Download CSV
              </button>
              <button
                type="button"
                onClick={() => downloadReportPdf(activeReport)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#4F46E5] dark:bg-[#6366F1] text-white text-xs font-semibold hover:opacity-90"
              >
                <FileText className="w-3.5 h-3.5" />
                Download PDF
              </button>
            </div>
          </div>

          {activeReport.summary.insufficientData && (
            <p className="px-6 py-3 text-xs text-amber-700 dark:text-amber-400 bg-amber-50/70 dark:bg-amber-500/10">
              Insufficient check data recorded for this period. Run website checks to populate uptime and latency statistics.
            </p>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-6 py-3">Website</th>
                  <th className="px-4 py-3 text-right">Checks</th>
                  <th className="px-4 py-3 text-right">Uptime</th>
                  <th className="px-4 py-3 text-right">Avg ms</th>
                  <th className="px-4 py-3">SSL</th>
                  <th className="px-4 py-3 text-right">Headers</th>
                  <th className="px-6 py-3 text-right">Alerts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {activeReport.summary.sites.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-8 text-center text-sm text-slate-500">
                      No websites included in this report scope.
                    </td>
                  </tr>
                ) : (
                  activeReport.summary.sites.map((s) => (
                    <tr key={s.websiteId}>
                      <td className="px-6 py-3">
                        <p className="font-medium">{s.name}</p>
                        <p className="text-xs font-mono text-slate-500 dark:text-slate-400">{s.url}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {s.totalChecks} ({s.failedChecks} failed)
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {s.uptimePercentage !== null ? `${s.uptimePercentage}%` : 'Insufficient'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {s.averageResponseMs !== null ? `${s.averageResponseMs} ms` : '—'}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {s.sslStatus}
                        {s.sslDaysRemaining !== null ? ` · ${s.sslDaysRemaining}d` : ''}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {s.headerScore !== null ? `${s.headerScore}/100` : '—'}
                      </td>
                      <td className="px-6 py-3 text-right font-mono text-xs tabular-nums">
                        {s.alertCount}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <p className="px-6 py-3 text-xs text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800">
            {activeReport.summary.disclaimer}
          </p>
        </section>
      )}

      {reports.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold">Saved report history</h2>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {reports.map((r) => (
              <div key={r.id} className="px-6 py-3 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setActiveReport(r)}
                  className="text-left hover:text-[#4F46E5] dark:hover:text-indigo-400"
                >
                  <span className="text-sm font-medium">
                    {r.reportType} · {r.periodLabel}
                  </span>
                  <span className="ml-2 text-xs font-mono text-slate-400">
                    {formatDateTime(r.createdAt)}
                  </span>
                </button>
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  {r.summary.websitesCount} site(s) · {r.summary.totalChecks} checks
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
