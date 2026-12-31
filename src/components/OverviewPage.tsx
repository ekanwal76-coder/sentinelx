import React from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Plus, RefreshCw, AlertTriangle, FileText, ArrowRight } from 'lucide-react';
import { useTheme } from './ThemeProvider.tsx';
import { formatRelativeTime, formatShortTime, statusColorClass } from '../lib/format.ts';
import type { DashboardPayload, PageId } from '../types.ts';

interface OverviewPageProps {
  data: DashboardPayload | null;
  loading: boolean;
  onRefresh: () => void;
  onNavigate: (page: PageId) => void;
  onOpenAddWebsite: () => void;
  onSelectWebsite: (websiteId: string) => void;
  onQuickCheck: (websiteId: string) => void;
  checkingId: string | null;
}

export function OverviewPage({
  data,
  loading,
  onRefresh,
  onNavigate,
  onOpenAddWebsite,
  onSelectWebsite,
  onQuickCheck,
  checkingId,
}: OverviewPageProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const gridColor = isDark ? '#1E293B' : '#E2E8F0';
  const tickColor = isDark ? '#94A3B8' : '#64748B';
  const tooltipBg = isDark ? '#172033' : '#FFFFFF';
  const tooltipBorder = isDark ? '#334155' : '#E2E8F0';
  const accentColor = isDark ? '#6366F1' : '#4F46E5';

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-52 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      </div>
    );
  }

  const stats = data?.stats ?? {
    totalWebsites: 0,
    onlineCount: 0,
    offlineCount: 0,
    degradedCount: 0,
    activeAlertCount: 0,
    avgResponseTimeMs: null,
    sslWarningCount: 0,
    unreadNotificationCount: 0,
  };

  const chartData = (data?.chartPoints ?? []).map((p) => ({
    time: formatShortTime(p.checkedAt),
    responseTimeMs: p.responseTimeMs,
    websiteName: p.websiteName,
    status: p.status,
  }));

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Overview</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Live status computed directly from stored monitoring checks, SSL inspections, and alerts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#172033] text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={onOpenAddWebsite}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#4F46E5] dark:bg-[#6366F1] text-white text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Website
          </button>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Monitored websites</p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums">{stats.totalWebsites}</p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="text-emerald-600 dark:text-emerald-400 tabular-nums">{stats.onlineCount} online</span>
            <span className="mx-1.5">·</span>
            <span className="text-amber-600 dark:text-amber-400 tabular-nums">{stats.degradedCount} degraded</span>
            <span className="mx-1.5">·</span>
            <span className="text-rose-600 dark:text-rose-400 tabular-nums">{stats.offlineCount} offline</span>
          </p>
        </div>

        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Average response</p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums">
            {stats.avgResponseTimeMs !== null ? `${stats.avgResponseTimeMs} ms` : '—'}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Across latest recorded checks
          </p>
        </div>

        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active alerts</p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums">{stats.activeAlertCount}</p>
          <button
            type="button"
            onClick={() => onNavigate('alerts')}
            className="mt-1.5 text-xs font-medium text-[#4F46E5] dark:text-indigo-400 hover:underline"
          >
            Open alert queue
          </button>
        </div>

        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">SSL warnings</p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums">{stats.sslWarningCount}</p>
          <button
            type="button"
            onClick={() => onNavigate('security')}
            className="mt-1.5 text-xs font-medium text-[#4F46E5] dark:text-indigo-400 hover:underline"
          >
            Inspect certificates
          </button>
        </div>
      </div>

      {/* Response-time Trend + Active Alerts Split */}
      <div className="grid lg:grid-cols-12 gap-6">
        <section className="lg:col-span-8 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="text-base font-semibold">Response time trend (7 days)</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Measured HTTP response duration in milliseconds
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('performance')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#4F46E5] dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0"
            >
              Full performance
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {chartData.length === 0 ? (
            <div className="h-60 flex flex-col items-center justify-center text-center px-4 border border-dashed border-slate-200 dark:border-slate-700/80 rounded-lg">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No monitoring measurements yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                Add a website and run a live check to chart real HTTP response times and uptime history.
              </p>
              <button
                type="button"
                onClick={onOpenAddWebsite}
                className="mt-4 px-4 py-2 rounded-lg bg-[#4F46E5] dark:bg-[#6366F1] text-white text-xs font-semibold hover:opacity-90"
              >
                Add First Website
              </button>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="sxRespGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={accentColor} stopOpacity={0.28} />
                      <stop offset="95%" stopColor={accentColor} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="time" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fill: tickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={46}
                    unit="ms"
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: tooltipBg,
                      borderColor: tooltipBorder,
                      borderRadius: 10,
                      fontSize: 12,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="responseTimeMs"
                    name="Response (ms)"
                    stroke={accentColor}
                    strokeWidth={2}
                    fill="url(#sxRespGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="lg:col-span-4 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-semibold">Recent alerts</h2>
            <button
              type="button"
              onClick={() => onNavigate('alerts')}
              className="text-xs font-medium text-[#4F46E5] dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0"
            >
              View all
            </button>
          </div>
          {!data || data.recentAlerts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <AlertTriangle className="w-5 h-5 text-slate-400 mb-2" />
              <p className="text-sm text-slate-600 dark:text-slate-400">No active alerts</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-500">
                Alerts appear here automatically when real checks detect downtime, slow responses, or TLS warnings.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.recentAlerts.slice(0, 5).map((alert) => (
                <div key={alert.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className={`font-semibold ${statusColorClass(alert.severity)}`}>
                      {alert.severity}
                    </span>
                    <span className="font-mono text-slate-400">
                      {formatRelativeTime(alert.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-medium leading-snug">{alert.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                    {alert.message}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <FileText className="w-3.5 h-3.5" />
              Reports
            </button>
            <button
              type="button"
              onClick={() => onNavigate('live')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Run batch
            </button>
          </div>
        </section>
      </div>

      {/* Websites Table */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] overflow-hidden">
        <div className="px-6 py-4 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold">Websites</h2>
          <button
            type="button"
            onClick={() => onNavigate('websites')}
            className="text-xs font-medium text-[#4F46E5] dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0"
          >
            Manage all
          </button>
        </div>

        {!data || data.websites.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No websites registered yet. Add your first domain to verify ownership and start monitoring.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-6 py-3">Website</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Ownership</th>
                  <th className="px-4 py-3">SSL</th>
                  <th className="px-4 py-3 text-right">Response</th>
                  <th className="px-4 py-3 text-right">Checked</th>
                  <th className="px-6 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.websites.map((site) => (
                  <tr
                    key={site.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="px-6 py-3.5">
                      <button
                        type="button"
                        onClick={() => onSelectWebsite(site.id)}
                        className="font-medium hover:text-[#4F46E5] dark:hover:text-indigo-300 text-left"
                      >
                        {site.name}
                      </button>
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate max-w-[260px]">
                        {site.normalizedUrl}
                      </p>
                    </td>
                    <td className={`px-4 py-3.5 text-xs font-semibold ${statusColorClass(site.currentStatus)}`}>
                      {site.currentStatus}
                    </td>
                    <td className={`px-4 py-3.5 text-xs font-medium ${statusColorClass(site.verificationStatus)}`}>
                      {site.verificationStatus}
                    </td>
                    <td className={`px-4 py-3.5 text-xs font-medium ${statusColorClass(site.lastSslStatus)}`}>
                      {site.lastSslStatus}
                      {site.lastSslDaysRemaining !== null ? ` · ${site.lastSslDaysRemaining}d` : ''}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums">
                      {site.lastResponseTimeMs !== null ? `${site.lastResponseTimeMs} ms` : '—'}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-500 dark:text-slate-400">
                      {formatRelativeTime(site.lastCheckedAt)}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <button
                        type="button"
                        disabled={checkingId === site.id}
                        onClick={() => onQuickCheck(site.id)}
                        className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        {checkingId === site.id ? 'Checking...' : 'Check Now'}
                      </button>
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
