import React, { useState, useEffect, useCallback } from 'react';
import { ArrowLeft, CheckCircle2, XCircle } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { CyberChallenge } from '../types.ts';

interface Summary {
  solvedCount: number;
  totalChallenges: number;
  totalPoints: number;
  totalAttempts: number;
}

export function ChallengesPage({
  onNotify,
}: {
  onNotify: (type: 'success' | 'error', msg: string) => void;
}) {
  const [challenges, setChallenges] = useState<CyberChallenge[]>([]);
  const [summary, setSummary] = useState<Summary>({
    solvedCount: 0,
    totalChallenges: 0,
    totalPoints: 0,
    totalAttempts: 0,
  });
  const [selected, setSelected] = useState<CyberChallenge | null>(null);
  const [choice, setChoice] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    isCorrect: boolean;
    pointsAwarded: number;
    explanation: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const loadChallenges = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await authFetch('/api/challenges');
      const data = await resp.json();
      if (resp.ok) {
        setChallenges(data.challenges ?? []);
        if (data.summary) setSummary(data.summary);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadChallenges();
  }, [loadChallenges]);

  const handleSubmit = async () => {
    if (!selected || !choice) return;
    setSubmitting(true);
    try {
      const resp = await authFetch(`/api/challenges/${selected.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ optionId: choice }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not evaluate answer.');
      setFeedback({
        isCorrect: data.isCorrect,
        pointsAwarded: data.pointsAwarded,
        explanation: data.explanation,
      });
      onNotify(
        data.isCorrect ? 'success' : 'error',
        data.isCorrect
          ? `Correct answer! +${data.pointsAwarded} points awarded.`
          : 'Not quite right. Review the explanation and try again.'
      );
      await loadChallenges();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (selected) {
    return (
      <div className="space-y-6 max-w-3xl">
        <button
          type="button"
          onClick={() => {
            setSelected(null);
            setChoice('');
            setFeedback(null);
          }}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Cyber Challenges
        </button>

        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {selected.category} · {selected.difficulty} · {selected.points} points
          </p>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight">{selected.title}</h1>
        </div>

        <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] space-y-4">
          <p className="text-sm font-medium">{selected.instructions}</p>
          <p className="text-sm text-slate-600 dark:text-slate-400 p-4 rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
            {selected.scenario}
          </p>

          <div className="space-y-2.5 pt-2">
            {selected.options.map((opt) => (
              <label
                key={opt.id}
                className={`flex items-start gap-3 p-3.5 rounded-lg border cursor-pointer transition-colors ${
                  choice === opt.id
                    ? 'border-[#4F46E5] dark:border-[#6366F1] bg-indigo-50/40 dark:bg-indigo-500/10'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <input
                  type="radio"
                  name="challenge-option"
                  value={opt.id}
                  checked={choice === opt.id}
                  onChange={() => setChoice(opt.id)}
                  className="mt-0.5 accent-[#4F46E5]"
                />
                <span className="text-sm font-mono leading-snug">{opt.label}</span>
              </label>
            ))}
          </div>

          <button
            type="button"
            disabled={!choice || submitting}
            onClick={handleSubmit}
            className="px-5 py-2.5 rounded-lg bg-[#4F46E5] dark:bg-[#6366F1] text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50"
          >
            {submitting ? 'Evaluating...' : 'Submit Answer'}
          </button>

          {feedback && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <p
                className={`inline-flex items-center gap-2 text-sm font-semibold ${
                  feedback.isCorrect
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {feedback.isCorrect ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" /> Correct (+{feedback.pointsAwarded} pts)
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4" /> Incorrect attempt
                  </>
                )}
              </p>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {feedback.explanation}
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#0F172A] min-h-[180px] flex items-end">
        <img
          src="/src/assets/images/sentinelx_challenge_cover_1798709538963.jpg"
          alt="Precision graphite interlocking rings representing cryptography and defensive security challenges"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#080D19]/90 via-[#080D19]/50 to-[#080D19]/20" />
        <div className="relative p-6 lg:p-8 text-white">
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight">Cyber Challenge Center</h1>
          <p className="mt-1.5 text-sm text-slate-200 max-w-2xl">
            Safe simulated defensive scenarios validated strictly on the server. {summary.solvedCount} of{' '}
            {summary.totalChallenges} solved · {summary.totalPoints} points earned.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-36 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {challenges.map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => {
                setSelected(ch);
                setChoice('');
                setFeedback(null);
              }}
              className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#172033] text-left hover:border-[#4F46E5] dark:hover:border-[#6366F1] transition-colors flex flex-col"
            >
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {ch.category} · {ch.difficulty} · {ch.points} pts
              </p>
              <h2 className="mt-2 text-base font-semibold">{ch.title}</h2>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 flex-1 line-clamp-2">
                {ch.instructions}
              </p>
              <p
                className={`mt-4 text-xs font-semibold ${
                  ch.solved
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-[#4F46E5] dark:text-indigo-400'
                }`}
              >
                {ch.solved ? 'Solved' : 'Start challenge'}
              </p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
