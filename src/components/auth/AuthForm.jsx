'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, Compass, Loader2, Lock, Mail, User } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { setRuntimeSupabaseConfig } from '@/lib/supabase/config';

export default function AuthForm({
  nextPath = '/trips',
  initialError = '',
  supabaseConfigured = true,
  runtimeSupabaseConfig = null,
}) {
  useEffect(() => {
    if (runtimeSupabaseConfig) {
      setRuntimeSupabaseConfig(runtimeSupabaseConfig);
    }
  }, [runtimeSupabaseConfig]);

  const [mode, setMode] = useState('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [needsEmailConfirm, setNeedsEmailConfirm] = useState(false);
  const [error, setError] = useState(initialError || '');
  const [info, setInfo] = useState('');

  const safeNext =
    typeof nextPath === 'string' && nextPath.startsWith('/') && !nextPath.startsWith('//')
      ? nextPath
      : '/trips';

  function getRedirectUrl() {
    if (typeof window === 'undefined') return undefined;
    return `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
  }

  function hasSessionCookie() {
    if (typeof document === 'undefined') return true;
    return document.cookie.split(';').some((part) => part.trim().startsWith('sb-'));
  }

  async function handleResendConfirmation() {
    if (!email.trim()) return;
    setResending(true);
    setError('');
    setInfo('');

    try {
      if (runtimeSupabaseConfig) {
        setRuntimeSupabaseConfig(runtimeSupabaseConfig);
      }
      const supabase = createClient();
      const { error: resendError } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: {
          emailRedirectTo: getRedirectUrl(),
        },
      });
      if (resendError) throw resendError;
      setInfo('Confirmation email resent! Check your inbox (and spam folder) and click the link.');
    } catch (err) {
      setError(err?.message || 'Could not resend confirmation email.');
    } finally {
      setResending(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    setNeedsEmailConfirm(false);
    setLoading(true);

    try {
      if (runtimeSupabaseConfig) {
        setRuntimeSupabaseConfig(runtimeSupabaseConfig);
      }
      const supabase = createClient();

      if (mode === 'signup') {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: getRedirectUrl(),
            data: {
              full_name: fullName.trim(),
            },
          },
        });

        if (signUpError) throw signUpError;

        if (data?.session) {
          if (!hasSessionCookie()) {
            throw new Error(
              'Your browser blocked the session cookie inside this embedded preview. Allow third-party cookies for this preview or open the app URL in a new browser tab to sign in.'
            );
          }
          window.location.assign(safeNext);
          return;
        }

        setNeedsEmailConfirm(true);
        setInfo(
          'Account created! Check your inbox for the confirmation link, or disable "Confirm email" in Supabase Auth settings for instant sign-in.'
        );
        setMode('signin');
      } else {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (signInError) throw signInError;

        if (!data?.session) {
          throw new Error('Sign-in completed without an active session. Please verify your email or try again.');
        }

        if (!hasSessionCookie()) {
          throw new Error(
            'Your browser blocked the session cookie inside this embedded preview. Allow third-party cookies for this preview or open the app URL in a new browser tab to sign in.'
          );
        }

        window.location.assign(safeNext);
      }
    } catch (err) {
      const msg = err?.message || 'Authentication failed. Please check your credentials.';
      if (msg.toLowerCase().includes('email not confirmed')) {
        setNeedsEmailConfirm(true);
        setError(
          'Your email is not confirmed yet. Click the link in your inbox, resend below, or confirm the user / disable "Confirm email" in Supabase.'
        );
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="w-full max-w-md rounded-xl border border-[#E4DED0] bg-white p-6 shadow-xs sm:p-8">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#173D32] text-[#F7F4EC]">
          <Compass className="h-5 w-5" />
        </div>
        <div>
          <h1 className="font-editorial text-2xl text-[#173D32]">
            {mode === 'signin' ? 'Welcome back' : 'Create your account'}
          </h1>
          <p className="text-xs text-[#5A635E]">
            Plan group routes, itineraries, and shared expenses
          </p>
        </div>
      </div>

      {!supabaseConfigured && (
        <div className="mb-5 rounded-xl border border-[#EBA77E]/60 bg-[#FDF6F1] p-3.5 text-xs text-[#7F3416]">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B8572A]" />
            <div>
              <p className="font-semibold">Supabase environment variables are not set</p>
              <p className="mt-1 leading-relaxed">
                Add <code className="font-mono font-semibold">NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
                <code className="font-mono font-semibold">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in{' '}
                <code className="font-mono">.env.local</code> or your environment configuration, then restart the server to enable sign-in.
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 rounded-lg bg-[#F0ECE1] p-1">
        <button
          type="button"
          suppressHydrationWarning
          onClick={() => {
            setMode('signin');
            setError('');
            setInfo('');
            setNeedsEmailConfirm(false);
          }}
          className={`rounded-md py-2 text-sm font-medium transition ${
            mode === 'signin'
              ? 'bg-white text-[#173D32] shadow-2xs'
              : 'text-[#5A635E] hover:text-[#252B28]'
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          suppressHydrationWarning
          onClick={() => {
            setMode('signup');
            setError('');
            setInfo('');
            setNeedsEmailConfirm(false);
          }}
          className={`rounded-md py-2 text-sm font-medium transition ${
            mode === 'signup'
              ? 'bg-white text-[#173D32] shadow-2xs'
              : 'text-[#5A635E] hover:text-[#252B28]'
          }`}
        >
          Sign Up
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-[#B43F2B]/25 bg-[#FFF5F3] px-3.5 py-2.5 text-sm text-[#8F2918]">
          <p>{error}</p>
          {needsEmailConfirm && email.trim() && (
            <button
              type="button"
              disabled={resending}
              onClick={handleResendConfirmation}
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#7F2315] underline hover:opacity-80 disabled:opacity-50"
            >
              {resending ? 'Sending...' : 'Resend confirmation email'}
            </button>
          )}
        </div>
      )}

      {info && (
        <div className="mb-4 rounded-xl border border-[#173D32]/20 bg-[#E9F1E8] px-3.5 py-2.5 text-sm text-[#173D32]">
          {info}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === 'signup' && (
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#5A635E]">
              Full Name
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5A635E]" />
              <input
                type="text"
                autoComplete="name"
                suppressHydrationWarning
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Aarav Sharma"
                className="w-full rounded-lg border border-[#D9D2C4] bg-white py-2.5 pr-3 pl-9 text-sm text-[#252B28] outline-none transition focus:border-[#173D32] focus:ring-2 focus:ring-[#173D32]/15"
              />
            </div>
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#5A635E]">
            Email Address
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5A635E]" />
            <input
              type="email"
              autoComplete="email"
              suppressHydrationWarning
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-lg border border-[#D9D2C4] bg-white py-2.5 pr-3 pl-9 text-sm text-[#252B28] outline-none transition focus:border-[#173D32] focus:ring-2 focus:ring-[#173D32]/15"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#5A635E]">
            Password
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5A635E]" />
            <input
              type="password"
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              suppressHydrationWarning
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              className="w-full rounded-lg border border-[#D9D2C4] bg-white py-2.5 pr-3 pl-9 text-sm text-[#252B28] outline-none transition focus:border-[#173D32] focus:ring-2 focus:ring-[#173D32]/15"
            />
          </div>
        </div>

        <button
          type="submit"
          suppressHydrationWarning
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#173D32] px-4 py-2.5 text-sm font-semibold text-[#F7F4EC] transition hover:bg-[#102B23] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          {mode === 'signin' ? 'Sign In' : 'Create Account'}
        </button>
      </form>
    </div>
  );
}
