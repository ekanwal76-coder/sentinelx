import React, { useState } from 'react';
import { ShieldCheck, Lock, Globe, FileCheck2, Sun, Moon, ArrowRight } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase.ts';
import { useTheme } from './ThemeProvider.tsx';

export function AuthGate({ onAuthError }: { onAuthError?: (msg: string) => void }) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setBusy(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg =
        err instanceof Error && err.message.includes('popup-closed')
          ? 'Sign-in window was closed before completing authentication.'
          : 'Unable to sign in right now. Please allow popups and try again.';
      setError(msg);
      onAuthError?.(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] dark:bg-[#080D19] dark:text-[#F8FAFC] flex flex-col">
      <header className="w-full max-w-7xl mx-auto px-6 lg:px-10 h-16 flex items-center justify-between gap-8 border-b border-slate-200 dark:border-slate-800/80">
        <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
          SentinelX
        </span>
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-400">
          <a href="#capabilities" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
            Capabilities
          </a>
          <a href="#security" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
            Security
          </a>
          <a href="#training" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
            Training
          </a>
        </nav>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
          >
            {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleSignIn}
            disabled={busy}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#4F46E5] dark:bg-[#6366F1] text-white hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {busy ? 'Signing in...' : 'Sign in'}
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-6 lg:px-10 py-12 lg:py-16">
        <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <h1 className="text-4xl lg:text-[52px] font-bold tracking-tight leading-[1.08] text-balance">
              Monitor availability, TLS health, and browser defenses in one workspace.
            </h1>
            <p className="mt-5 text-base leading-relaxed text-slate-600 dark:text-slate-400 max-w-xl">
              SentinelX verifies domain ownership, executes real outbound uptime and security header
              inspections from PostgreSQL-backed services, raises deduplicated alerts, and includes
              interactive defensive training modules.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={handleSignIn}
                disabled={busy}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#4F46E5] dark:bg-[#6366F1] text-white text-sm font-semibold hover:opacity-95 transition-opacity disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {busy ? 'Opening Google Sign-In...' : 'Continue with Google'}
                <ArrowRight className="w-4 h-4" />
              </button>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Verified accounts · Isolated per-user records
              </span>
            </div>

            {error && (
              <p className="mt-4 text-sm text-rose-600 dark:text-rose-400" role="alert">
                {error}
              </p>
            )}

            <p className="mt-6 text-xs text-slate-500 dark:text-slate-500 max-w-lg">
              Authentication uses Firebase Google Sign-In and persistent monitoring records are
              stored in Cloud SQL for PostgreSQL.
            </p>
          </div>

          <div className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#080D19] min-h-[340px]">
            <img
              src="/src/assets/images/sentinelx_auth_hero_1798709538890.jpg"
              alt="Precision smoked glass architectural prisms representing SentinelX security layers"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#080D19]/85 via-[#080D19]/20 to-transparent" />
            <div className="absolute bottom-0 inset-x-0 p-6 lg:p-8 text-white">
              <p className="text-xs font-mono text-slate-300">
                Real TLS Handshakes · DNS-Pinned Requests · Header Audits
              </p>
              <p className="mt-1.5 text-lg font-semibold leading-snug">
                Zero fabricated metrics. Every check persists real HTTP status, timing, and certificate data.
              </p>
            </div>
          </div>
        </div>

        <section
          id="capabilities"
          className="mt-16 pt-10 border-t border-slate-200 dark:border-slate-800 grid sm:grid-cols-2 lg:grid-cols-4 gap-8"
        >
          <div>
            <Globe className="w-5 h-5 text-[#4F46E5] dark:text-[#06B6D4]" />
            <h2 className="mt-3 text-base font-semibold">Real Uptime Checks</h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Measures real HTTP response status and latency with strict timeout and redirect limits.
            </p>
          </div>
          <div id="security">
            <Lock className="w-5 h-5 text-[#4F46E5] dark:text-[#06B6D4]" />
            <h2 className="mt-3 text-base font-semibold">TLS & Header Inspection</h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Validates certificate expiration, issuer, hostname match, and six browser security headers.
            </p>
          </div>
          <div>
            <ShieldCheck className="w-5 h-5 text-[#4F46E5] dark:text-[#06B6D4]" />
            <h2 className="mt-3 text-base font-semibold">Hardened Outbound Client</h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Blocks loopback, private, and metadata IPs with DNS pinning and manual redirect re-checks.
            </p>
          </div>
          <div id="training">
            <FileCheck2 className="w-5 h-5 text-[#4F46E5] dark:text-[#06B6D4]" />
            <h2 className="mt-3 text-base font-semibold">Reports & Training</h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Export CSV or PDF reports alongside eight learning modules and ten defensive challenges.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
