import React, { useState, useEffect, useCallback } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, authFetch, logOut } from './lib/firebase.ts';
import { ThemeProvider } from './components/ThemeProvider.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { AppShell } from './components/AppShell.tsx';
import { OverviewPage } from './components/OverviewPage.tsx';
import { WebsitesPage } from './components/WebsitesPage.tsx';
import { LiveMonitoringPage } from './components/LiveMonitoringPage.tsx';
import { SecurityCenterPage } from './components/SecurityCenterPage.tsx';
import { PerformancePage } from './components/PerformancePage.tsx';
import { AlertsPage } from './components/AlertsPage.tsx';
import { NotificationsPage } from './components/NotificationsPage.tsx';
import { ReportsPage } from './components/ReportsPage.tsx';
import { LearningPage } from './components/LearningPage.tsx';
import { ChallengesPage } from './components/ChallengesPage.tsx';
import { SettingsPage } from './components/SettingsPage.tsx';
import { AddWebsiteModal } from './components/AddWebsiteModal.tsx';
import type {
  DashboardPayload,
  NotificationItem,
  PageId,
  Profile,
  Website,
} from './types.ts';

function SentinelXApp() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [activePage, setActivePage] = useState<PageId>('overview');
  const [selectedWebsiteId, setSelectedWebsiteId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [websites, setWebsites] = useState<Website[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const notify = useCallback((type: 'success' | 'error', msg: string) => {
    setToast({ type, msg });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 4000);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setDashboard(null);
        setWebsites([]);
        setNotifications([]);
        setUnreadCount(0);
      }
    });
    return () => unsub();
  }, []);

  const refreshAll = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    try {
      const [profResp, dashResp, siteResp, notifResp] = await Promise.all([
        authFetch('/api/profile'),
        authFetch('/api/dashboard'),
        authFetch('/api/websites'),
        authFetch('/api/notifications'),
      ]);
      if (profResp.ok) {
        const profData = await profResp.json();
        setProfile(profData.profile);
      }
      if (dashResp.ok) {
        setDashboard(await dashResp.json());
      }
      if (siteResp.ok) {
        const sData = await siteResp.json();
        setWebsites(sData.websites ?? []);
      }
      if (notifResp.ok) {
        const nData = await notifResp.json();
        setNotifications(nData.notifications ?? []);
        setUnreadCount(nData.unreadCount ?? 0);
      }
    } catch (err) {
      console.error('Initial data load error:', err);
      notify('error', 'Could not reach the monitoring backend.');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, notify]);

  useEffect(() => {
    if (firebaseUser) {
      refreshAll();
    }
  }, [firebaseUser, refreshAll]);

  const handleQuickCheck = async (websiteId: string) => {
    setCheckingId(websiteId);
    try {
      const resp = await authFetch(`/api/websites/${websiteId}/check`, { method: 'POST' });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Check failed.');
      notify(
        'success',
        `Live check completed: ${data.result.status}${
          data.result.responseTimeMs ? ` (${data.result.responseTimeMs} ms)` : ''
        }`
      );
      await refreshAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Live check failed.');
    } finally {
      setCheckingId(null);
    }
  };

  const handleMarkRead = async (id: string) => {
    try {
      const resp = await authFetch(`/api/notifications/${id}`, { method: 'PATCH' });
      if (!resp.ok) return;
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // handled cleanly
    }
  };

  const handleMarkAllRead = async () => {
    try {
      const resp = await authFetch('/api/notifications/read-all', { method: 'POST' });
      if (!resp.ok) return;
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // handled cleanly
    }
  };

  const handleNavigate = (page: PageId) => {
    setActivePage(page);
    if (page !== 'websites') {
      setSelectedWebsiteId(null);
    }
  };

  const handleOpenWebsite = (websiteId: string) => {
    setSelectedWebsiteId(websiteId);
    setActivePage('websites');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#080D19]">
        <div className="text-sm font-medium text-slate-500 dark:text-slate-400">
          Loading SentinelX...
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <AuthGate onAuthError={(msg) => notify('error', msg)} />;
  }

  const activeProfile: Profile = profile ?? {
    id: '',
    uid: firebaseUser.uid,
    email: firebaseUser.email ?? '',
    displayName: firebaseUser.displayName ?? firebaseUser.email?.split('@')[0] ?? 'Analyst',
    avatarUrl: firebaseUser.photoURL ?? '',
    role: 'USER',
  };

  return (
    <AppShell
      activePage={activePage}
      onNavigate={handleNavigate}
      profile={activeProfile}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      notifications={notifications}
      unreadCount={unreadCount}
      onMarkAllRead={handleMarkAllRead}
      onSignOut={() => logOut()}
    >
      {activePage === 'overview' && (
        <OverviewPage
          data={dashboard}
          loading={loading}
          onRefresh={refreshAll}
          onNavigate={handleNavigate}
          onOpenAddWebsite={() => setAddModalOpen(true)}
          onSelectWebsite={handleOpenWebsite}
          onQuickCheck={handleQuickCheck}
          checkingId={checkingId}
        />
      )}

      {activePage === 'websites' && (
        <WebsitesPage
          websites={websites}
          loading={loading}
          searchQuery={searchQuery}
          selectedWebsiteId={selectedWebsiteId}
          onSelectWebsite={setSelectedWebsiteId}
          onOpenAddWebsite={() => setAddModalOpen(true)}
          onRefreshList={refreshAll}
          onNotify={notify}
        />
      )}

      {activePage === 'live' && (
        <LiveMonitoringPage
          websites={websites}
          onRefreshWebsites={refreshAll}
          onSelectWebsite={handleOpenWebsite}
          onNotify={notify}
        />
      )}

      {activePage === 'security' && (
        <SecurityCenterPage
          websites={websites}
          onRefreshWebsites={refreshAll}
          onNotify={notify}
        />
      )}

      {activePage === 'performance' && <PerformancePage websites={websites} />}

      {activePage === 'alerts' && (
        <AlertsPage searchQuery={searchQuery} onNotify={notify} onChanged={refreshAll} />
      )}

      {activePage === 'notifications' && (
        <NotificationsPage
          notifications={notifications}
          unreadCount={unreadCount}
          onMarkRead={handleMarkRead}
          onMarkAllRead={handleMarkAllRead}
        />
      )}

      {activePage === 'reports' && <ReportsPage websites={websites} onNotify={notify} />}

      {activePage === 'learning' && <LearningPage onNotify={notify} />}

      {activePage === 'challenges' && <ChallengesPage onNotify={notify} />}

      {activePage === 'settings' && (
        <SettingsPage
          profile={activeProfile}
          onProfileUpdated={(updated) => setProfile(updated)}
          onNotify={notify}
        />
      )}

      <AddWebsiteModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onCreated={async (site) => {
          notify('success', `${site.name} registered. Verify ownership to enable scheduled monitoring.`);
          await refreshAll();
          setSelectedWebsiteId(site.id);
          setActivePage('websites');
        }}
      />

      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-xl shadow-lg border text-sm font-medium ${
            toast.type === 'success'
              ? 'bg-emerald-600 text-white border-emerald-500'
              : 'bg-rose-600 text-white border-rose-500'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <SentinelXApp />
    </ThemeProvider>
  );
}
