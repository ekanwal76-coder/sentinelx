import React, { useState } from 'react';
import { X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { Website } from '../types.ts';

interface AddWebsiteModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (site: Website) => void;
}

export function AddWebsiteModal({ open, onClose, onCreated }: AddWebsiteModalProps) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [thresholdMs, setThresholdMs] = useState(1500);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const resp = await authFetch('/api/websites', {
        method: 'POST',
        body: JSON.stringify({ name, url, degradedThresholdMs: Number(thresholdMs) }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not add website.');
      setName('');
      setUrl('');
      setThresholdMs(1500);
      onCreated(data.website);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register website.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] p-6 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">Add website</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Website name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Production Marketing Site"
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-sm focus:outline-none focus:border-[#4F46E5]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Public URL (HTTP or HTTPS)
            </label>
            <input
              type="text"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-sm font-mono focus:outline-none focus:border-[#4F46E5]"
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Private, loopback, and metadata addresses are automatically blocked.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Slow response threshold (ms)
            </label>
            <input
              type="number"
              min={300}
              max={10000}
              value={thresholdMs}
              onChange={(e) => setThresholdMs(Number(e.target.value))}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-sm font-mono tabular-nums focus:outline-none focus:border-[#4F46E5]"
            />
          </div>

          {error && (
            <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
              {error}
            </p>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-[#4F46E5] dark:bg-[#6366F1] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60"
            >
              {busy ? 'Adding...' : 'Register Website'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
