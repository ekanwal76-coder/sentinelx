import React from 'react';
import { CheckCheck } from 'lucide-react';
import { formatDateTime, statusColorClass } from '../lib/format.ts';
import type { NotificationItem } from '../types.ts';

interface NotificationsPageProps {
  notifications: NotificationItem[];
  unreadCount: number;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
}

export function NotificationsPage({
  notifications,
  unreadCount,
  onMarkRead,
  onMarkAllRead,
}: NotificationsPageProps) {
  const emailLabel = (status: NotificationItem['emailStatus']) => {
    switch (status) {
      case 'SENT':
        return 'Email sent';
      case 'FAILED':
        return 'Email failed';
      case 'DISABLED':
        return 'Email off';
      default:
        return 'Email not configured';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Notifications</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            In-app notification feed with persistent read tracking and honest email delivery status.
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#172033] text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            Mark all read ({unreadCount})
          </button>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] overflow-hidden">
        {notifications.length === 0 ? (
          <p className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            No notifications recorded yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                  n.isRead ? '' : 'bg-indigo-50/40 dark:bg-indigo-500/5'
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={`font-semibold ${statusColorClass(n.severity)}`}>
                      {n.severity}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-slate-400">{formatDateTime(n.createdAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {emailLabel(n.emailStatus)}
                    </span>
                  </div>
                  <p className="text-sm font-semibold">{n.title}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{n.message}</p>
                </div>

                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => onMarkRead(n.id)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 self-start sm:self-auto"
                  >
                    Mark read
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
