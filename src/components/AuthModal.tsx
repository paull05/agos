import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { AuthUser } from '../services/agosApi';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (resp: { credential?: string }) => void;
          }) => void;
          renderButton: (
            el: HTMLElement,
            options: {
              theme?: string;
              size?: string;
              width?: number;
              text?: string;
              shape?: string;
            }
          ) => void;
        };
      };
    };
  }
}

interface Props {
  open: boolean;
  onClose: () => void;
  onLogin: (email: string, password: string) => Promise<AuthUser>;
  onRegister: (displayName: string, email: string, password: string) => Promise<AuthUser>;
  onGoogleLogin: (credential: string) => Promise<AuthUser>;
  backendConnected: boolean;
  demoMode: boolean;
  googleClientId: string;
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
  onRegister,
  onGoogleLogin,
  demoMode,
  googleClientId,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState(demoMode ? 'admin@agos.local' : '');
  const [password, setPassword] = useState(demoMode ? 'Admin1234!' : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleReady, setGoogleReady] = useState(false);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || !googleClientId) {
      setGoogleReady(false);
      return;
    }

    let cancelled = false;
    const initGsi = () => {
      if (cancelled || !window.google?.accounts?.id || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (resp) => {
          if (!resp.credential) return;
          setBusy(true);
          setError(null);
          try {
            await onGoogleLogin(resp.credential);
            onClose();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Google sign-in failed.');
          } finally {
            setBusy(false);
          }
        },
      });
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'filled_black',
        size: 'large',
        width: 312,
        text: 'continue_with',
        shape: 'rectangular',
      });
      setGoogleReady(true);
    };

    if (window.google?.accounts?.id) {
      initGsi();
    } else {
      const existing = document.querySelector('script[data-agos-gsi="1"]');
      if (!existing) {
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        script.dataset.agosGsi = '1';
        script.onload = initGsi;
        document.head.appendChild(script);
      } else {
        existing.addEventListener('load', initGsi, { once: true });
      }
    }

    return () => {
      cancelled = true;
    };
  }, [open, googleClientId, onGoogleLogin, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'signup') {
        await onRegister(displayName.trim(), email.trim(), password);
      } else {
        await onLogin(email.trim(), password);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleFallbackClick = () => {
    if (!googleClientId) {
      setError(
        'Google Sign-In requires VITE_GOOGLE_CLIENT_ID in .env or Vercel/Render Environment Variables.'
      );
      return;
    }
    if (window.google?.accounts?.id) {
      if (googleBtnRef.current) {
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: async (resp) => {
            if (!resp.credential) return;
            setBusy(true);
            setError(null);
            try {
              await onGoogleLogin(resp.credential);
              onClose();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Google sign-in failed.');
            } finally {
              setBusy(false);
            }
          },
        });
        googleBtnRef.current.innerHTML = '';
        window.google.accounts.id.renderButton(googleBtnRef.current, {
          theme: 'filled_black',
          size: 'large',
          width: 312,
          text: 'continue_with',
          shape: 'rectangular',
        });
        setGoogleReady(true);
      }
      return;
    }
    setError(
      'Google Sign-In script could not load. Please restart `npm start` (so updated CSP headers apply) and refresh.'
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'signin' ? 'Sign in' : 'Create account'}
    >
      <div className="w-full max-w-[360px] rounded-xl bg-[#111113] border border-white/[0.1] p-6 shadow-2xl agos-enter">
        <div className="flex items-center justify-between mb-5">
          <div className="inline-flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
              }}
              className={`font-display text-sm font-semibold transition-colors cursor-pointer ${
                mode === 'signin' ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              Sign in
            </button>
            <span className="text-zinc-700">/</span>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setEmail('');
                setPassword('');
                setError(null);
              }}
              className={`font-display text-sm font-semibold transition-colors cursor-pointer ${
                mode === 'signup' ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              Sign up
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1 rounded-md text-zinc-500 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Google Sign-In — Custom AGOS Obsidian Style + Official GSI Overlay */}
        <div className="mb-4 relative">
          <button
            type="button"
            onClick={handleGoogleFallbackClick}
            className="w-full h-10 px-3 rounded-lg bg-[#18181B] hover:bg-[#202024] border border-white/[0.1] hover:border-white/[0.2] text-xs font-medium text-zinc-100 inline-flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.2 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z"
              />
              <path
                fill="#34A853"
                d="M3.6 7.3l3.2 2.3C7.7 7.6 9.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 8.2 2.5 5 4.6 3.6 7.3z"
              />
              <path
                fill="#FBBC05"
                d="M12 21.5c2.5 0 4.6-.8 6.2-2.3l-2.9-2.4c-.8.6-1.8 1-3.3 1-2.5 0-4.7-1.7-5.4-4l-3.2 2.5C4.8 19.3 8.1 21.5 12 21.5z"
              />
              <path
                fill="#4285F4"
                d="M21.1 12.3c0-.6-.1-1.1-.2-1.6H12v3.9h5.4c-.3 1.4-1.1 2.4-2.1 3.1l2.9 2.4c1.7-1.6 2.9-4 2.9-7.8z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>

          {googleClientId ? (
            <div
              ref={googleBtnRef}
              className={`absolute inset-0 overflow-hidden rounded-lg flex items-center justify-center ${
                googleReady ? 'opacity-[0.01] cursor-pointer' : 'pointer-events-none opacity-0'
              }`}
              aria-label="Continue with Google"
            />
          ) : null}
        </div>

        <div className="relative my-4 flex items-center">
          <div className="flex-1 border-t border-white/[0.08]" />
          <span className="px-2.5 text-[10px] font-mono uppercase text-zinc-500">or</span>
          <div className="flex-1 border-t border-white/[0.08]" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'signup' && (
            <div>
              <label
                htmlFor="agos-signup-name"
                className="block text-xs font-medium text-zinc-400 mb-1.5"
              >
                Full name
              </label>
              <input
                id="agos-signup-name"
                type="text"
                required
                autoComplete="name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
                placeholder="Juan Dela Cruz"
              />
            </div>
          )}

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
              minLength={mode === 'signup' ? 8 : undefined}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.1] text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
              placeholder={mode === 'signup' ? 'Minimum 8 characters' : '••••••••'}
            />
          </div>

          {error && (
            <div className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/25 text-[11px] text-rose-300 leading-relaxed">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-lg bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {busy
              ? mode === 'signup'
                ? 'Creating account...'
                : 'Signing in...'
              : mode === 'signup'
                ? 'Create account'
                : 'Continue'}
          </button>

          {demoMode && mode === 'signin' && (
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
