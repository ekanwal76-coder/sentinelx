import React, { useState, useEffect, useCallback } from 'react';
import { authFetch } from '../lib/firebase.ts';
import { useTheme, type ThemeMode } from './ThemeProvider.tsx';
import { formatDateTime } from '../lib/format.ts';
import type { AuditLogEntry, MonitoringSettings, NotificationPrefs, Profile } from '../types.ts';

interface SettingsPageProps {
  profile: Profile;
  onProfileUpdated: (p: Profile) => void;
  onNotify: (type: 'success' | 'error', msg: string) => void;
}

export function SettingsPage({ profile, onProfileUpdated, onNotify }: SettingsPageProps) {
  const { theme, setTheme } = useTheme();
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [settings, setSettings] = useState<MonitoringSettings | null>(null);
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  const loadSettings = useCallback(async () => {
    try {
      const resp = await authFetch('/api/settings');
      const data = await resp.json();
      if (resp.ok) {
        setSettings(data.settings);
        setPrefs(data.notificationPreferences);
        setLogs(data.auditLogs ?? []);
        setEmailConfigured(Boolean(data.emailProviderConfigured));
      }
    } catch {
      // ignore initial error
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const resp = await authFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ displayName }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not update profile.');
      onProfileUpdated(data.profile);
      onNotify('success', 'Profile updated.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Profile save failed.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveMonitoringAndNotifs = async () => {
    if (!settings || !prefs) return;
    setSavingSettings(true);
    try {
      const resp = await authFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          defaultTimeoutMs: settings.defaultTimeoutMs,
          defaultSlowThresholdMs: settings.defaultSlowThresholdMs,
          sslWarningDays: settings.sslWarningDays,
          alertCooldownMinutes: settings.alertCooldownMinutes,
          themePreference: theme,
          inAppEnabled: prefs.inAppEnabled,
          emailEnabled: prefs.emailEnabled,
          notifyDowntime: prefs.notifyDowntime,
          notifyRecovery: prefs.notifyRecovery,
          notifySslExpiry: prefs.notifySslExpiry,
          notifySlowResponse: prefs.notifySlowResponse,
          notifyHeaderWarnings: prefs.notifyHeaderWarnings,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to save settings.');
      setSettings(data.settings);
      setPrefs(data.notificationPreferences);
      onNotify('success', 'Monitoring and notification settings saved.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Manage your profile, monitoring thresholds, notification channels, theme, and audit history.
        </p>
      </div>

      {/* Profile */}
      <form
        onSubmit={handleSaveProfile}
        className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-4"
      >
        <h2 className="text-base font-semibold">Profile</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Display name
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Account email
            </label>
            <input
              type="email"
              value={profile.email}
              disabled
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0F172A]/60 text-sm text-slate-500"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={savingProfile}
          className="px-4 py-2 rounded-lg bg-[#4F46E5] dark:bg-[#6366F1] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60"
        >
          {savingProfile ? 'Saving...' : 'Save profile'}
        </button>
      </form>

      {/* Theme */}
      <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-3">
        <h2 className="text-base font-semibold">Appearance</h2>
        <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-[#0F172A]">
          {(['light', 'dark', 'system'] as ThemeMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setTheme(mode)}
              className={`px-4 py-1.5 rounded-md text-xs font-medium capitalize ${
                theme === mode
                  ? 'bg-white dark:bg-[#172033] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </section>

      {/* Monitoring & Notification preferences */}
      {settings && prefs && (
        <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-5">
          <h2 className="text-base font-semibold">Monitoring thresholds & notifications</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                Request timeout (ms)
              </label>
              <input
                type="number"
                min={2000}
                max={15000}
                value={settings.defaultTimeoutMs}
                onChange={(e) =>
                  setSettings({ ...settings, defaultTimeoutMs: Number(e.target.value) })
                }
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                Slow threshold (ms)
              </label>
              <input
                type="number"
                min={300}
                max={10000}
                value={settings.defaultSlowThresholdMs}
                onChange={(e) =>
                  setSettings({ ...settings, defaultSlowThresholdMs: Number(e.target.value) })
                }
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                SSL warning (days)
              </label>
              <input
                type="number"
                min={7}
                max={90}
                value={settings.sslWarningDays}
                onChange={(e) =>
                  setSettings({ ...settings, sslWarningDays: Number(e.target.value) })
                }
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                Alert cooldown (min)
              </label>
              <input
                type="number"
                min={5}
                max={1440}
                value={settings.alertCooldownMinutes}
                onChange={(e) =>
                  setSettings({ ...settings, alertCooldownMinutes: Number(e.target.value) })
                }
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="pt-2 space-y-2.5 text-sm">
            {[
              { key: 'inAppEnabled', label: 'In-app notifications' },
              { key: 'notifyDowntime', label: 'Website downtime alerts' },
              { key: 'notifyRecovery', label: 'Website recovery notifications' },
              { key: 'notifySslExpiry', label: 'SSL expiry and validation alerts' },
              { key: 'notifySlowResponse', label: 'Slow response warnings' },
              { key: 'notifyHeaderWarnings', label: 'Security header gap alerts' },
              {
                key: 'emailEnabled',
                label: emailConfigured
                  ? 'Email alerts (provider connected)'
                  : 'Email alerts (provider not configured in environment)',
              },
            ].map((item) => (
              <label key={item.key} className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(prefs[item.key as keyof NotificationPrefs])}
                  onChange={(e) =>
                    setPrefs({ ...prefs, [item.key]: e.target.checked } as NotificationPrefs)
                  }
                  className="accent-[#4F46E5] w-4 h-4"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>

          <button
            type="button"
            disabled={savingSettings}
            onClick={handleSaveMonitoringAndNotifs}
            className="px-4 py-2 rounded-lg bg-[#4F46E5] dark:bg-[#6366F1] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60"
          >
            {savingSettings ? 'Saving...' : 'Save settings'}
          </button>
        </section>
      )}

      {/* Audit Log */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold">Recent audit trail</h2>
        </div>
        {logs.length === 0 ? (
          <p className="px-6 py-6 text-sm text-slate-500 dark:text-slate-400">No actions recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-6 py-2.5">Time</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-6 py-2.5">Resource</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-6 py-2.5 font-mono text-slate-500 dark:text-slate-400">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 font-medium">{log.action}</td>
                    <td className="px-6 py-2.5 font-mono text-slate-500 dark:text-slate-400">
                      {log.resourceType}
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
