import React, { useState, useEffect, useCallback } from 'react';
import { Check, CheckCheck } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatDateTime, statusColorClass } from '../lib/format.ts';
import type { AlertItem } from '../types.ts';

interface AlertsPageProps {
  searchQuery: string;
  onNotify: (type: 'success' | 'error', msg: string) => void;
  onChanged: () => void;
}

export function AlertsPage({ searchQuery, onNotify, onChanged }: AlertsPageProps) {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED'>('ALL');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | 'CRITICAL' | 'WARNING' | 'INFO'>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      if (severityFilter !== 'ALL') qs.set('severity', severityFilter);
      const resp = await authFetch(`/api/alerts?${qs.toString()}`);
      const data = await resp.json();
      if (resp.ok) setAlerts(data.alerts ?? []);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, severityFilter]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  const handleAction = async (id: string, action: 'ACKNOWLEDGE' | 'RESOLVE') => {
    setBusyId(id);
    try {
      const resp = await authFetch(`/api/alerts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not update alert.');
      onNotify('success', action === 'ACKNOWLEDGE' ? 'Alert acknowledged.' : 'Alert marked resolved.');
      await loadAlerts();
      onChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Alert update failed.');
    } finally {
      setBusyId(null);
    }
  };

  const q = searchQuery.trim().toLowerCase();
  const visible = alerts.filter(
    (a) =>
      !q ||
      a.title.toLowerCase().includes(q) ||
      a.message.toLowerCase().includes(q) ||
      (a.websiteName ?? '').toLowerCase().includes(q)
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Alerts</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Deduplicated alerts generated automatically from real uptime, performance, TLS, and header checks.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-lg bg-slate-200/70 dark:bg-[#172033]">
          {(['ALL', 'ACTIVE', 'ACKNOWLEDGED', 'RESOLVED'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                statusFilter === s
                  ? 'bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {s === 'ALL' ? 'All' : s.charAt(0) + s.slice(1).toLowerCase()}
            </button>
          ))}
        </div>

        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value as typeof severityFilter)}
          className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#172033] text-xs font-medium"
        >
          <option value="ALL">All severities</option>
          <option value="CRITICAL">Critical</option>
          <option value="WARNING">Warning</option>
          <option value="INFO">Info</option>
        </select>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-14 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <p className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            No alerts match the selected filters.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {visible.map((alert) => (
              <div
                key={alert.id}
                className="px-6 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={`font-semibold ${statusColorClass(alert.severity)}`}>
                      {alert.severity}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={`font-medium ${statusColorClass(alert.status)}`}>
                      {alert.status}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-500 dark:text-slate-400">{alert.websiteName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-slate-400">{formatDateTime(alert.createdAt)}</span>
                  </div>
                  <p className="text-sm font-semibold">{alert.title}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{alert.message}</p>
                </div>

                {alert.status !== 'RESOLVED' && (
                  <div className="flex items-center gap-2 shrink-0">
                    {alert.status === 'ACTIVE' && (
                      <button
                        type="button"
                        disabled={busyId === alert.id}
                        onClick={() => handleAction(alert.id, 'ACKNOWLEDGE')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Acknowledge
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === alert.id}
                      onClick={() => handleAction(alert.id, 'RESOLVE')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      Resolve
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
