'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Orb } from './Orb';
import { Button } from './Button';

export function AuthForm({ mode }: { mode: 'login' | 'signup' }) {
  const router = useRouter();
  const isSignup = mode === 'signup';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  // orb entrance animation: scale from 0.9 once (client only)
  const [orbEnter, setOrbEnter] = useState(false);
  useEffect(() => {
    if (typeof window !== 'undefined') setOrbEnter(true);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      // error moves 4px once
      return;
    }
    if (isSignup && password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          isSignup ? { email: email.trim(), password, name: name.trim() || 'Twiggy user' } : { email: email.trim(), password }
        ),
      });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error?.message || (isSignup ? 'Could not create the account.' : 'Could not log in.') + (data?.error?.hint ? ` ${data.error.hint}` : ''));
        return;
      }
      router.push(isSignup ? '/profile?welcome=1' : '/chat');
      router.refresh();
    } catch {
      setError('Cannot reach the server. Check that it is running and try again.');
    } finally {
      setBusy(false);
    }
  };

  const passwordType = showPassword ? 'text' : 'password';

  return (
    <div className="auth-wrap">
      <div className="auth-column">
        <div className="auth-orb-wrap">
          <Orb size={160} mood="idle" className={orbEnter ? 'orb-enter' : ''} />
        </div>
        <div className="auth-brand">
          <span className="auth-tag">Tell me the craving.</span>
          <span className="auth-tag">I'll find the meal.</span>
        </div>
      </div>
      <div className="auth-column">
        <form
          ref={formRef}
          className="auth-form stack"
          onSubmit={submit}
          noValidate
        >
          <div className="auth-head">
            <h1 className="title">{isSignup ? 'Create your account' : 'Welcome back'}</h1>
            <p className="muted" style={{ margin: 0 }}>
              {isSignup ? 'Set your diet and allergies once. Genie checks every dish for you.' : 'Log in to chat with Genie and see your orders.'}
            </p>
          </div>
          {error && (
            <div className={['error', orbEnter ? 'error-enter' : ''].filter(Boolean).join(' ')} role="alert">
              {error}
            </div>
          )}
          {isSignup && (
            <div>
              <label htmlFor="name">Name</label>
              <input
                id="name"
                name="name"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                aria-invalid={error ? true : undefined}
              />
            </div>
          )}
          <div>
            <label htmlFor="email">Email</label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              aria-invalid={error ? true : undefined}
            />
          </div>
          <div>
            <label htmlFor="password">Password</label>
            <div className="password-wrap">
              <input
                id="password"
                name="password"
                type={passwordType}
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isSignup ? 'At least 8 characters' : 'Your password'}
                aria-invalid={error ? true : undefined}
              />
              <button
                type="button"
                className="btn-quiet btn-icon"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>
          <Button type="submit" variant="primary" loading={busy} disabled={busy}>
            {busy ? 'Please wait…' : isSignup ? 'Sign up' : 'Log in'}
          </Button>
          <p className="auth-switch">
            {isSignup ? (
              <>
                Already have an account? <Link href="/login">Log in</Link>
              </>
            ) : (
              <>
                New to Twiggy Genie? <Link href="/signup">Sign up</Link>
              </>
            )}
          </p>
        </form>
      </div>
    </div>
  );
}
