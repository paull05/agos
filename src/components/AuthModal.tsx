import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { AuthUser } from '../services/agosApi';

interface Props {
  open: boolean;
  onClose: () => void;
  onLogin: (email: string, password: string) => Promise<AuthUser>;
  backendConnected: boolean;
  demoMode: boolean;
}

const DEMO_ACCOUNTS = [
  { label: 'Admin', email: 'admin@agos.local', pass: 'Admin1234!' },
  { label: 'Operator', email: 'operator@agos.local', pass: 'Operator123!' },
  { label: 'Crew', email: 'crew@agos.local', pass: 'Crew1234!' },
];

export const AuthModal: React.FC<Props> = ({
  open,
  onClose,
  onLogin,
  demoMode,
}) => {
  const [email, setEmail] = useState(demoMode ? 'admin@agos.local' : '');
  const [password, setPassword] = useState(demoMode ? 'Admin1234!' : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onLogin(email.trim(), password);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid credentials.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Sign in"
    >
      <div className="w-full max-w-[360px] rounded-xl bg-[#111113] border border-white/[0.1] p-6 shadow-2xl agos-enter">
        <div className="flex items-center justify-between mb-5">
          <h2 className="font-display text-base font-semibold text-white">Sign in</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="p-1 rounded-md text-zinc-500 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="agos-login-email"
              className="block text-xs font-medium text-zinc-400 mb-1.5"
            >
              Email
            </label>
            <input
              id="agos-login-email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
              placeholder="name@organization.gov.ph"
            />
          </div>

          <div>
            <label
              htmlFor="agos-login-password"
              className="block text-xs font-medium text-zinc-400 mb-1.5"
            >
              Password
            </label>
            <input
              id="agos-login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
              placeholder="••••••••"
            />
          </div>

          {error && (
            <div className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-lg bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {busy ? 'Signing in...' : 'Continue'}
          </button>

          {demoMode && (
            <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
              <span className="text-[11px] text-zinc-500">Demo</span>
              <div className="flex items-center gap-1.5">
                {DEMO_ACCOUNTS.map((acct) => (
                  <button
                    key={acct.email}
                    type="button"
                    onClick={() => {
                      setEmail(acct.email);
                      setPassword(acct.pass);
                      setError(null);
                    }}
                    className={`px-2 py-1 rounded-md text-[11px] transition-colors cursor-pointer ${
                      email === acct.email
                        ? 'bg-white/10 text-white font-medium'
                        : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    {acct.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
