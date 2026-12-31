import React, { useState, useEffect, useCallback } from 'react';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { LearningModule } from '../types.ts';

export function LearningPage({
  onNotify,
}: {
  onNotify: (type: 'success' | 'error', msg: string) => void;
}) {
  const [modules, setModules] = useState<LearningModule[]>([]);
  const [selected, setSelected] = useState<LearningModule | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadModules = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await authFetch('/api/learning');
      const data = await resp.json();
      if (resp.ok) setModules(data.modules ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadModules();
  }, [loadModules]);

  const toggleCompletion = async (mod: LearningModule) => {
    setSaving(true);
    try {
      const nextCompleted = !mod.completed;
      const resp = await authFetch(`/api/learning/${mod.id}/progress`, {
        method: 'POST',
        body: JSON.stringify({ completed: nextCompleted }),
      });
      if (!resp.ok) throw new Error('Could not save learning progress.');
      setModules((prev) =>
        prev.map((m) => (m.id === mod.id ? { ...m, completed: nextCompleted } : m))
      );
      setSelected((prev) => (prev && prev.id === mod.id ? { ...prev, completed: nextCompleted } : prev));
      onNotify('success', nextCompleted ? 'Module marked complete.' : 'Module marked incomplete.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Progress update failed.');
    } finally {
      setSaving(false);
    }
  };

  if (selected) {
    return (
      <div className="space-y-6 max-w-3xl">
        <button
          type="button"
          onClick={() => setSelected(null)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Cyber Learning
        </button>

        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Module {selected.orderIndex} · {selected.category} · {selected.difficulty} ·{' '}
            {selected.estimatedMinutes} min
          </p>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight">{selected.title}</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {selected.summary}
          </p>
        </div>

        <div className="space-y-5">
          {selected.sections.map((section) => (
            <article
              key={section.heading}
              className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-3"
            >
              <h2 className="text-base font-semibold">{section.heading}</h2>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {section.body}
              </p>
              {section.example && (
                <pre className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F172A] font-mono text-xs text-slate-700 dark:text-slate-300 overflow-x-auto">
                  {section.example}
                </pre>
              )}
            </article>
          ))}
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => toggleCompletion(selected)}
          className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
            selected.completed
              ? 'border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-400'
              : 'bg-[#4F46E5] dark:bg-[#6366F1] text-white hover:opacity-90'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
          {selected.completed ? 'Completed (Click to undo)' : 'Mark Module Complete'}
        </button>
      </div>
    );
  }

  const completedCount = modules.filter((m) => m.completed).length;

  return (
    <div className="space-y-6">
      <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#0F172A] min-h-[180px] flex items-end">
        <img
          src="/src/assets/images/sentinelx_learning_cover_1798709537105.jpg"
          alt="Layered glass shields representing defensive cybersecurity fundamentals"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#080D19]/90 via-[#080D19]/50 to-[#080D19]/20" />
        <div className="relative p-6 lg:p-8 text-white">
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight">Cyber Learning Center</h1>
          <p className="mt-1.5 text-sm text-slate-200 max-w-2xl">
            Eight defensive cybersecurity modules with progress persisted in your account ({completedCount} of{' '}
            {modules.length} completed).
          </p>
        </div>
      </div>

      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-40 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {modules.map((mod) => (
            <button
              key={mod.id}
              type="button"
              onClick={() => setSelected(mod)}
              className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] text-left hover:border-[#4F46E5] dark:hover:border-[#6366F1] transition-colors flex flex-col"
            >
              <p className="text-xs text-slate-500 dark:text-slate-400">
                0{mod.orderIndex} · {mod.difficulty} · {mod.estimatedMinutes} min
              </p>
              <h2 className="mt-2 text-base font-semibold leading-snug">{mod.title}</h2>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed flex-1">
                {mod.summary}
              </p>
              <p
                className={`mt-4 text-xs font-semibold ${
                  mod.completed
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-[#4F46E5] dark:text-indigo-400'
                }`}
              >
                {mod.completed ? 'Completed' : 'Open module'}
              </p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
