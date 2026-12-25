'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function AuthForm({ mode }: { mode: 'login' | 'signup' }) {
  const router = useRouter();
  const isSignup = mode === 'signup';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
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
        body: JSON.stringify(isSignup ? { email: email.trim(), password, name: name.trim() || 'Twiggy user' } : { email: email.trim(), password }),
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

  return (
    <div className="auth-wrap">
      <form className="card stack" onSubmit={submit}>
        <div>
          <h1 className="title">{isSignup ? 'Create your account' : 'Welcome back'}</h1>
          <p className="muted" style={{ margin: 0 }}>
            {isSignup ? 'Set your diet and allergies once. Genie checks every dish for you.' : 'Log in to chat with Genie and see your orders.'}
          </p>
        </div>
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        {isSignup && (
          <div>
            <label htmlFor="name">Name</label>
            <input id="name" name="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
          </div>
        )}
        <div>
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </div>
        <div>
          <label htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete={isSignup ? 'new-password' : 'current-password'}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={isSignup ? 'At least 8 characters' : 'Your password'}
          />
        </div>
        <button className="primary" type="submit" disabled={busy}>
          {busy ? <span className="spinner" /> : null} {busy ? 'Please wait…' : isSignup ? 'Sign up' : 'Log in'}
        </button>
        <p className="muted" style={{ margin: 0, textAlign: 'center' }}>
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
  );
}
