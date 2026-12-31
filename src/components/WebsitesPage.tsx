import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft,
  Plus,
  RefreshCw,
  Trash2,
  ShieldCheck,
  Download,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Copy,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { authFetch } from '../lib/firebase.ts';
import {
  downloadHistoryCsv,
  formatDateTime,
  formatRelativeTime,
  formatShortTime,
  statusColorClass,
} from '../lib/format.ts';
import { useTheme } from './ThemeProvider.tsx';
import type {
  HeaderCheck,
  MonitoringCheck,
  SslCheck,
  VerificationRecord,
  Website,
} from '../types.ts';

interface WebsitesPageProps {
  websites: Website[];
  loading: boolean;
  searchQuery: string;
  selectedWebsiteId: string | null;
  onSelectWebsite: (id: string | null) => void;
  onOpenAddWebsite: () => void;
  onRefreshList: () => void;
  onNotify: (type: 'success' | 'error', msg: string) => void;
}

export function WebsitesPage({
  websites,
  loading,
  searchQuery,
  selectedWebsiteId,
  onSelectWebsite,
  onOpenAddWebsite,
  onRefreshList,
  onNotify,
}: WebsitesPageProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ONLINE' | 'DEGRADED' | 'OFFLINE' | 'UNKNOWN'>('ALL');
  const [confirmDeleteSite, setConfirmDeleteSite] = useState<Website | null>(null);
  const [checkingId, setCheckingId] = useState<string | null>(null);

  if (selectedWebsiteId) {
    return (
      <WebsiteDetailView
        websiteId={selectedWebsiteId}
        onBack={() => onSelectWebsite(null)}
        onListUpdated={onRefreshList}
        onNotify={onNotify}
      />
    );
  }

  const filtered = websites.filter((w) => {
    const matchesStatus = statusFilter === 'ALL' || w.currentStatus === statusFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q || w.name.toLowerCase().includes(q) || w.normalizedUrl.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const handleCheck = async (site: Website) => {
    setCheckingId(site.id);
    try {
      const resp = await authFetch(`/api/websites/${site.id}/check`, { method: 'POST' });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Check failed.');
      onNotify(
        'success',
        `${site.name}: ${data.result.status}${data.result.responseTimeMs ? ` (${data.result.responseTimeMs} ms)` : ''}`
      );
      onRefreshList();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Monitoring check failed.');
    } finally {
      setCheckingId(null);
    }
  };

  const handleToggleMonitoring = async (site: Website) => {
    try {
      const resp = await authFetch(`/api/websites/${site.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ monitoringEnabled: !site.monitoringEnabled }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not update monitoring state.');
      onNotify(
        'success',
        `Recurring monitoring ${data.website.monitoringEnabled ? 'enabled' : 'paused'} for ${site.name}.`
      );
      onRefreshList();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDelete = async (site: Website) => {
    try {
      const resp = await authFetch(`/api/websites/${site.id}`, { method: 'DELETE' });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Delete failed.');
      setConfirmDeleteSite(null);
      onNotify('success', `${site.name} deactivated. Historical records preserved.`);
      onRefreshList();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not deactivate website.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">My Websites</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Register domains, verify ownership, toggle recurring monitoring, and run live checks.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAddWebsite}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#4F46E5] dark:bg-[#6366F1] text-white text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Website
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#172033]">
          {(['ALL', 'ONLINE', 'DEGRADED', 'OFFLINE', 'UNKNOWN'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === tab
                  ? 'bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab === 'ALL' ? 'All' : tab.charAt(0) + tab.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
        <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
          {filtered.length} website(s)
        </span>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] overflow-hidden">
        {loading && websites.length === 0 ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No websites match this view
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Add a public http:// or https:// website URL to begin ownership verification and monitoring.
            </p>
            <button
              type="button"
              onClick={onOpenAddWebsite}
              className="mt-4 px-4 py-2 rounded-lg bg-[#4F46E5] dark:bg-[#6366F1] text-white text-xs font-semibold"
            >
              Add Website
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-6 py-3">Website</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Verification</th>
                  <th className="px-4 py-3">Monitoring</th>
                  <th className="px-4 py-3">SSL</th>
                  <th className="px-4 py-3 text-right">Response</th>
                  <th className="px-4 py-3 text-right">Checked</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((site) => (
                  <tr
                    key={site.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="px-6 py-3.5">
                      <button
                        type="button"
                        onClick={() => onSelectWebsite(site.id)}
                        className="font-semibold hover:text-[#4F46E5] dark:hover:text-indigo-300 text-left"
                      >
                        {site.name}
                      </button>
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate max-w-[240px]">
                        {site.normalizedUrl}
                      </p>
                    </td>
                    <td className={`px-4 py-3.5 text-xs font-semibold ${statusColorClass(site.currentStatus)}`}>
                      {site.currentStatus}
                    </td>
                    <td className={`px-4 py-3.5 text-xs font-medium ${statusColorClass(site.verificationStatus)}`}>
                      {site.verificationStatus}
                    </td>
                    <td className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => handleToggleMonitoring(site)}
                        className={`text-xs font-medium hover:underline ${
                          site.monitoringEnabled
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {site.monitoringEnabled ? 'Active' : 'Paused'}
                      </button>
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
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCheck(site)}
                          disabled={checkingId === site.id}
                          className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          {checkingId === site.id ? 'Checking...' : 'Check'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectWebsite(site.id)}
                          className="px-2.5 py-1.5 rounded-md text-xs font-medium text-[#4F46E5] dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 whitespace-nowrap shrink-0"
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${site.name}`}
                          onClick={() => setConfirmDeleteSite(site)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {confirmDeleteSite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] p-6 shadow-xl">
            <h2 className="text-lg font-semibold">Deactivate website?</h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              <strong>{confirmDeleteSite.name}</strong> will be removed from active monitoring. Past
              uptime, SSL, and alert records are safely preserved.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeleteSite(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDelete(confirmDeleteSite)}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
              >
                Deactivate
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function WebsiteDetailView({
  websiteId,
  onBack,
  onListUpdated,
  onNotify,
}: {
  websiteId: string;
  onBack: () => void;
  onListUpdated: () => void;
  onNotify: (type: 'success' | 'error', msg: string) => void;
}) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const [site, setSite] = useState<Website | null>(null);
  const [verification, setVerification] = useState<VerificationRecord | null>(null);
  const [ssl, setSsl] = useState<SslCheck | null>(null);
  const [headers, setHeaders] = useState<HeaderCheck | null>(null);
  const [checks, setChecks] = useState<MonitoringCheck[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'overview' | 'verify' | 'ssl' | 'headers' | 'history'>('overview');
  const [checking, setChecking] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [selectedMethod, setSelectedMethod] = useState<'DNS_TXT' | 'FILE_HOSTED'>('DNS_TXT');
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await authFetch(`/api/websites/${websiteId}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not load website.');
      setSite(data.website);
      setVerification(data.verification);
      setSsl(data.ssl);
      setHeaders(data.headers);
      setChecks(data.recentChecks ?? []);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load website details.');
    } finally {
      setLoading(false);
    }
  }, [websiteId, onNotify]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleRunCheck = async () => {
    setChecking(true);
    try {
      const resp = await authFetch(`/api/websites/${websiteId}/check`, { method: 'POST' });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Check failed.');
      onNotify(
        'success',
        `Check complete: ${data.result.status}${data.result.responseTimeMs ? ` (${data.result.responseTimeMs} ms)` : ''}`
      );
      await loadDetail();
      onListUpdated();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Check failed.');
    } finally {
      setChecking(false);
    }
  };

  const handleGenerateToken = async () => {
    setGenerating(true);
    try {
      const resp = await authFetch(`/api/websites/${websiteId}/verification`, {
        method: 'POST',
        body: JSON.stringify({ method: selectedMethod }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Token generation failed.');
      setVerification(data.verification);
      onNotify('success', 'New verification token generated (expires in 24 hours).');
      await loadDetail();
      onListUpdated();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not generate token.');
    } finally {
      setGenerating(false);
    }
  };

  const handleVerifyNow = async () => {
    setVerifying(true);
    try {
      const resp = await authFetch(`/api/websites/${websiteId}/verify`, { method: 'POST' });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Verification attempt failed.');
      onNotify(data.verified ? 'success' : 'error', data.message);
      await loadDetail();
      onListUpdated();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  const handleRevoke = async () => {
    try {
      const resp = await authFetch(`/api/websites/${websiteId}/verification`, {
        method: 'DELETE',
      });
      if (!resp.ok) throw new Error('Could not revoke verification.');
      onNotify('success', 'Ownership verification revoked and recurring monitoring paused.');
      await loadDetail();
      onListUpdated();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Revocation failed.');
    }
  };

  const handleClearHistory = async () => {
    try {
      const resp = await authFetch(`/api/websites/${websiteId}/history`, { method: 'DELETE' });
      if (!resp.ok) throw new Error('Could not clear monitoring history.');
      setConfirmClearHistory(false);
      onNotify('success', 'Monitoring history cleared for this website.');
      await loadDetail();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'History cleanup failed.');
    }
  };

  const copyToken = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify('success', 'Verification token copied to clipboard.');
    } catch {
      onNotify('error', 'Clipboard copy unavailable.');
    }
  };

  if (loading && !site) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-40 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
        <div className="h-48 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      </div>
    );
  }

  if (!site) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to My Websites
        </button>
        <p className="text-sm text-rose-600 dark:text-rose-400">Website could not be found.</p>
      </div>
    );
  }

  const healthyCount = checks.filter((c) => c.status === 'ONLINE' || c.status === 'DEGRADED').length;
  const uptimePct = checks.length > 0 ? ((healthyCount / checks.length) * 100).toFixed(2) : null;
  const chartData = [...checks].reverse().map((c) => ({
    time: formatShortTime(c.checkedAt),
    responseTimeMs: c.responseTimeMs ?? 0,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to My Websites
          </button>
          <h1 className="text-2xl font-bold tracking-tight">{site.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <a
              href={site.normalizedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono inline-flex items-center gap-1 hover:text-[#4F46E5] dark:hover:text-indigo-400"
            >
              {site.normalizedUrl}
              <ExternalLink className="w-3 h-3" />
            </a>
            <span aria-hidden="true">·</span>
            <span className={`font-semibold ${statusColorClass(site.currentStatus)}`}>
              {site.currentStatus}
            </span>
            <span aria-hidden="true">·</span>
            <span className={`font-medium ${statusColorClass(site.verificationStatus)}`}>
              Ownership {site.verificationStatus}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleRunCheck}
          disabled={checking}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#4F46E5] dark:bg-[#6366F1] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60 whitespace-nowrap shrink-0 self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
          {checking ? 'Running Check...' : 'Check Now'}
        </button>
      </div>

      {/* Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#172033]">
        {[
          { id: 'overview', label: 'Overview' },
          { id: 'verify', label: 'Ownership Verification' },
          { id: 'ssl', label: 'SSL / TLS' },
          { id: 'headers', label: 'Security Headers' },
          { id: 'history', label: 'History' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as typeof tab)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === item.id
                ? 'bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
              <p className="text-xs text-slate-500 dark:text-slate-400">Uptime (recent)</p>
              <p className="mt-1.5 text-xl font-bold font-mono tabular-nums">
                {uptimePct !== null ? `${uptimePct}%` : '—'}
              </p>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
              <p className="text-xs text-slate-500 dark:text-slate-400">Latest response</p>
              <p className="mt-1.5 text-xl font-bold font-mono tabular-nums">
                {site.lastResponseTimeMs !== null ? `${site.lastResponseTimeMs} ms` : '—'}
              </p>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
              <p className="text-xs text-slate-500 dark:text-slate-400">TLS certificate</p>
              <p className={`mt-1.5 text-xl font-bold ${statusColorClass(site.lastSslStatus)}`}>
                {site.lastSslStatus}
              </p>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
              <p className="text-xs text-slate-500 dark:text-slate-400">Header score</p>
              <p className="mt-1.5 text-xl font-bold font-mono tabular-nums">
                {site.lastHeaderScore !== null ? `${site.lastHeaderScore}/100` : '—'}
              </p>
            </div>
          </div>

          <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
            <h2 className="text-base font-semibold mb-4">Recent HTTP response times</h2>
            {chartData.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                Run Check Now to capture your first real uptime, SSL, and security header measurement.
              </p>
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1E293B' : '#E2E8F0'} vertical={false} />
                    <XAxis dataKey="time" tick={{ fill: isDark ? '#94A3B8' : '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: isDark ? '#94A3B8' : '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} unit="ms" width={48} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: isDark ? '#172033' : '#FFFFFF',
                        borderColor: isDark ? '#334155' : '#E2E8F0',
                        borderRadius: 10,
                        fontSize: 12,
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="responseTimeMs"
                      name="Response (ms)"
                      stroke={isDark ? '#06B6D4' : '#4F46E5'}
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'verify' && (
        <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Domain ownership verification</h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Recurring automated monitoring stays paused until ownership of{' '}
                <span className="font-mono">{site.hostname}</span> is verified.
              </p>
            </div>
            <span className={`text-xs font-semibold ${statusColorClass(site.verificationStatus)}`}>
              {site.verificationStatus}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-[#0F172A]">
              <button
                type="button"
                onClick={() => setSelectedMethod('DNS_TXT')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                  selectedMethod === 'DNS_TXT'
                    ? 'bg-white dark:bg-[#172033] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                DNS TXT Record
              </button>
              <button
                type="button"
                onClick={() => setSelectedMethod('FILE_HOSTED')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                  selectedMethod === 'FILE_HOSTED'
                    ? 'bg-white dark:bg-[#172033] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Website File
              </button>
            </div>
            <button
              type="button"
              onClick={handleGenerateToken}
              disabled={generating}
              className="px-4 py-2 rounded-lg bg-[#4F46E5] dark:bg-[#6366F1] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60"
            >
              {generating ? 'Generating...' : verification ? 'Regenerate Token' : 'Generate Token'}
            </button>
            {site.verificationStatus === 'VERIFIED' && (
              <button
                type="button"
                onClick={handleRevoke}
                className="px-3.5 py-2 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-medium hover:bg-rose-50 dark:hover:bg-rose-500/10"
              >
                Revoke Verification
              </button>
            )}
          </div>

          {verification && (
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium">
                  Method: {verification.method === 'DNS_TXT' ? 'DNS TXT Record' : 'Hosted Verification File'}
                </span>
                <span className="font-mono text-slate-500 dark:text-slate-400">
                  Expires {formatDateTime(verification.expiresAt)}
                </span>
              </div>

              {verification.method === 'DNS_TXT' ? (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Add a TXT record on <span className="font-mono">_sentinelx.{site.hostname}</span> (or the apex{' '}
                  <span className="font-mono">{site.hostname}</span>) with the value below:
                </p>
              ) : (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Host a plain-text file at{' '}
                  <span className="font-mono">{site.normalizedUrl.replace(/\/$/, '')}/.well-known/sentinelx-verify.txt</span>{' '}
                  containing only this token:
                </p>
              )}

              <div className="flex items-center gap-2">
                <code className="flex-1 min-w-0 px-3 py-2 rounded-md bg-white dark:bg-[#172033] border border-slate-200 dark:border-slate-700 font-mono text-xs break-all">
                  {verification.token}
                </code>
                <button
                  type="button"
                  onClick={() => copyToken(verification.token)}
                  aria-label="Copy token"
                  className="p-2 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>

              {verification.lastAttemptMessage && (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Last result: {verification.lastAttemptMessage}
                </p>
              )}

              {verification.status === 'PENDING' && (
                <button
                  type="button"
                  onClick={handleVerifyNow}
                  disabled={verifying}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-60"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {verifying ? 'Verifying...' : 'Verify Ownership Now'}
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {tab === 'ssl' && (
        <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033]">
          <h2 className="text-base font-semibold mb-4">TLS / SSL Certificate Inspection</h2>
          {!ssl ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No TLS inspection has been recorded yet. Click Check Now above to inspect the live certificate.
            </p>
          ) : (
            <div className="space-y-4">
              {ssl.warningMessage && (
                <p className="text-sm text-amber-700 dark:text-amber-400">{ssl.warningMessage}</p>
              )}
              <dl className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4 text-sm">
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Status</dt>
                  <dd className={`mt-1 font-semibold ${statusColorClass(ssl.status)}`}>{ssl.status}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Days remaining</dt>
                  <dd className="mt-1 font-mono tabular-nums">
                    {ssl.daysRemaining !== null ? `${ssl.daysRemaining} days` : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Hostname match</dt>
                  <dd className="mt-1 font-medium inline-flex items-center gap-1.5">
                    {ssl.hostnameMatches ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" /> Matched
                      </>
                    ) : (
                      <>
                        <XCircle className="w-4 h-4 text-rose-500" /> Mismatch
                      </>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Issuer</dt>
                  <dd className="mt-1 font-mono text-xs break-words">{ssl.issuer ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Subject</dt>
                  <dd className="mt-1 font-mono text-xs break-words">{ssl.subject ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Protocol</dt>
                  <dd className="mt-1 font-mono text-xs">{ssl.protocol ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Valid from</dt>
                  <dd className="mt-1 font-mono text-xs">{formatDateTime(ssl.validFrom)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Expires on</dt>
                  <dd className="mt-1 font-mono text-xs">{formatDateTime(ssl.validTo)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Inspected</dt>
                  <dd className="mt-1 font-mono text-xs">{formatDateTime(ssl.checkedAt)}</dd>
                </div>
              </dl>
            </div>
          )}
        </section>
      )}

      {tab === 'headers' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">HTTP Security Headers</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Headers reduce browser-level risk, but alone do not prove a website is completely secure.
              </p>
            </div>
            {headers && (
              <span className="font-mono text-sm font-semibold tabular-nums">
                Score: {headers.score}/100
              </span>
            )}
          </div>
          {!headers ? (
            <p className="px-6 py-8 text-sm text-slate-500 dark:text-slate-400">
              No header inspection yet. Click Check Now above to analyze live HTTP response headers.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {headers.findings.map((f) => (
                <div key={f.headerName} className="px-6 py-4 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold">{f.headerName}</span>
                    <span className={`text-xs font-semibold ${statusColorClass(f.status)}`}>
                      {f.status} · {f.severity}
                    </span>
                  </div>
                  {f.value && (
                    <p className="font-mono text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#0F172A] px-2.5 py-1.5 rounded-md break-all">
                      {f.value}
                    </p>
                  )}
                  <p className="text-xs text-slate-600 dark:text-slate-400">{f.assessment}</p>
                  {f.status !== 'STRONG' && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Recommendation: {f.recommendation}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'history' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold">Monitoring history</h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={checks.length === 0}
                onClick={() => downloadHistoryCsv(site.name, checks)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                disabled={checks.length === 0}
                onClick={() => setConfirmClearHistory(true)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 disabled:opacity-50"
              >
                Clear history
              </button>
            </div>
          </div>

          {checks.length === 0 ? (
            <p className="px-6 py-8 text-sm text-slate-500 dark:text-slate-400">
              No checks recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-6 py-3">Checked</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">HTTP</th>
                    <th className="px-4 py-3 text-right">Duration</th>
                    <th className="px-6 py-3">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {checks.map((c) => (
                    <tr key={c.id}>
                      <td className="px-6 py-3 font-mono text-xs text-slate-500 dark:text-slate-400">
                        {formatDateTime(c.checkedAt)}
                      </td>
                      <td className={`px-4 py-3 text-xs font-semibold ${statusColorClass(c.status)}`}>
                        {c.status}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {c.httpStatus ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {c.responseTimeMs !== null ? `${c.responseTimeMs} ms` : '—'}
                      </td>
                      <td className="px-6 py-3 text-xs text-slate-500 dark:text-slate-400 max-w-sm truncate">
                        {c.errorMessage ?? 'OK'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {confirmClearHistory && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
              <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] p-6">
                <h3 className="text-base font-semibold">Clear check history?</h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                  This permanently removes stored uptime check rows for {site.name}. This cannot be undone.
                </p>
                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmClearHistory(false)}
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleClearHistory}
                    className="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                  >
                    Clear History
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
