import React, { useState, useEffect } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { authFetch } from '../lib/firebase.ts';
import { formatDateTime, formatShortTime, statusColorClass } from '../lib/format.ts';
import { useTheme } from './ThemeProvider.tsx';
import type { MonitoringCheck, Website } from '../types.ts';

interface PerfData {
  period: string;
  thresholdMs: number;
  stats: {
    averageMs: number | null;
    minMs: number | null;
    maxMs: number | null;
    slowCount: number;
    failedCount: number;
    totalChecks: number;
    uptimePercentage: number | null;
  };
  series: MonitoringCheck[];
}

export function PerformancePage({ websites }: { websites: Website[] }) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const [selectedId, setSelectedId] = useState(websites[0]?.id ?? '');
  const [period, setPeriod] = useState<'24H' | '7D' | '30D'>('7D');
  const [perf, setPerf] = useState<PerfData | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!selectedId && websites.length > 0) setSelectedId(websites[0].id);
  }, [websites, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const resp = await authFetch(`/api/websites/${selectedId}/performance?period=${period}`);
        const data = await resp.json();
        if (!cancelled && resp.ok) setPerf(data);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedId, period]);

  const chartSeries = (perf?.series ?? []).map((row) => ({
    time: formatShortTime(row.checkedAt),
    responseTimeMs: row.responseTimeMs ?? 0,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Performance</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Measured HTTP response duration trends (not full browser page load time).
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
            <div className="inline-flex p-1 rounded-lg bg-slate-200/70 dark:bg-[#172033]">
              {(['24H', '7D', '30D'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`px-3 py-1 rounded-md text-xs font-medium ${
                    period === p
                      ? 'bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {websites.length === 0 ? (
        <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] text-center text-sm text-slate-500 dark:text-slate-400">
          Register a website and execute checks to view performance trends.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
              <p className="text-xs text-slate-500 dark:text-slate-400">Average response</p>
              <p className="mt-2 text-2xl font-bold font-mono tabular-nums">
                {perf?.stats.averageMs !== null && perf?.stats.averageMs !== undefined
                  ? `${perf.stats.averageMs} ms`
                  : '—'}
              </p>
            </div>
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
              <p className="text-xs text-slate-500 dark:text-slate-400">Min / Max</p>
              <p className="mt-2 text-lg font-bold font-mono tabular-nums">
                {perf?.stats.minMs !== null && perf?.stats.minMs !== undefined
                  ? `${perf.stats.minMs} / ${perf.stats.maxMs} ms`
                  : '—'}
              </p>
            </div>
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
              <p className="text-xs text-slate-500 dark:text-slate-400">Slow responses</p>
              <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                {perf?.stats.slowCount ?? 0}
              </p>
            </div>
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
              <p className="text-xs text-slate-500 dark:text-slate-400">Failed checks</p>
              <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
                {perf?.stats.failedCount ?? 0}
              </p>
            </div>
          </div>

          <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
            <h2 className="text-base font-semibold mb-4">Historical response duration ({period})</h2>
            {loading ? (
              <div className="h-64 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
            ) : chartSeries.length === 0 ? (
              <p className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                No measurements recorded in this timeframe yet.
              </p>
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartSeries}>
                    <defs>
                      <linearGradient id="sxPerfGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={isDark ? '#06B6D4' : '#4F46E5'} stopOpacity={0.28} />
                        <stop offset="95%" stopColor={isDark ? '#06B6D4' : '#4F46E5'} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1E293B' : '#E2E8F0'} vertical={false} />
                    <XAxis dataKey="time" tick={{ fill: isDark ? '#94A3B8' : '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: isDark ? '#94A3B8' : '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} width={48} unit="ms" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: isDark ? '#172033' : '#FFFFFF',
                        borderColor: isDark ? '#334155' : '#E2E8F0',
                        borderRadius: 10,
                        fontSize: 12,
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="responseTimeMs"
                      name="Response (ms)"
                      stroke={isDark ? '#06B6D4' : '#4F46E5'}
                      strokeWidth={2}
                      fill="url(#sxPerfGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {perf && perf.series.length > 0 && (
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-base font-semibold">Recent check samples</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-6 py-3">Timestamp</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">HTTP</th>
                      <th className="px-6 py-3 text-right">Duration</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {[...perf.series].reverse().slice(0, 15).map((r) => (
                      <tr key={r.id}>
                        <td className="px-6 py-3 font-mono text-xs text-slate-500 dark:text-slate-400">
                          {formatDateTime(r.checkedAt)}
                        </td>
                        <td className={`px-4 py-3 text-xs font-semibold ${statusColorClass(r.status)}`}>
                          {r.status}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                          {r.httpStatus ?? '—'}
                        </td>
                        <td className="px-6 py-3 text-right font-mono text-xs tabular-nums">
                          {r.responseTimeMs !== null ? `${r.responseTimeMs} ms` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
