'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

interface ApiToken {
  id: string;
  name: string;
  created_at: string;
  expires_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

export default function TokensPage() {
  const [tokens, setTokens] = useState<ApiToken[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [days, setDays] = useState('30');
  const [creating, setCreating] = useState(false);
  const [fresh, setFresh] = useState<{ token: string; name: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/tokens');
      if (res.status === 401) {
        window.location.href = '/login';
        return;
      }
      const data: any = await res.json();
      if (!res.ok) {
        setError(data?.error?.message || 'Could not load tokens.');
        return;
      }
      setTokens(data.tokens ?? []);
    } catch {
      setError('Cannot reach the server. Refresh to try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFresh(null);
    setCopied(false);
    const d = Number(days);
    if (!Number.isInteger(d) || d < 1 || d > 365) {
      setError('Days must be a whole number from 1 to 365.');
      return;
    }
    setCreating(true);
    try {
      const res = await fetch('/api/tokens', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: name.trim() || 'API token', expires_in_days: d }),
      });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error?.message || 'Could not create the token.');
        return;
      }
      setFresh({ token: data.token, name: data.name });
      setName('');
      await load();
    } catch {
      setError('Cannot reach the server. Try again.');
    } finally {
      setCreating(false);
    }
  };

  const revoke = async (id: string) => {
    setError(null);
    setRevoking(id);
    try {
      const res = await fetch(`/api/tokens/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error?.message || 'Could not revoke the token.');
        return;
      }
      await load();
    } catch {
      setError('Cannot reach the server. Try again.');
    } finally {
      setRevoking(null);
    }
  };

  const copy = async () => {
    if (!fresh) return;
    try {
      await navigator.clipboard.writeText(fresh.token);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="page stack" style={{ maxWidth: 760 }}>
      <div>
        <h1 className="title">API tokens</h1>
        <p className="muted" style={{ margin: 0 }}>
          Use a token as <code>Authorization: Bearer &lt;token&gt;</code> for the REST API or the MCP endpoint at <code>/mcp</code>. A token has the same
          permissions as your account. Treat it like a password.
        </p>
      </div>

      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}

      {fresh && (
        <div className="notice stack" role="status" style={{ gap: 8 }}>
          <strong>Token “{fresh.name}” created. Copy it now — it is shown only once.</strong>
          <code style={{ wordBreak: 'break-all', background: '#10131a', padding: 10, borderRadius: 8, border: '1px solid #2a2f3a' }}>{fresh.token}</code>
          <div className="row">
            <button type="button" className="primary" onClick={copy}>
              {copied ? 'Copied' : 'Copy token'}
            </button>
            <button type="button" className="ghost" onClick={() => setFresh(null)}>
              I saved it
            </button>
          </div>
        </div>
      )}

      <form className="card row" onSubmit={create} style={{ alignItems: 'flex-end' }}>
        <div style={{ flex: '2 1 200px' }}>
          <label htmlFor="t-name">Token name</label>
          <input id="t-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Claude Desktop" maxLength={80} />
        </div>
        <div style={{ flex: '1 1 110px' }}>
          <label htmlFor="t-days">Expires in (days)</label>
          <input id="t-days" type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} />
        </div>
        <button className="primary" type="submit" disabled={creating}>
          {creating ? <span className="spinner" /> : null} {creating ? 'Creating…' : 'Create token'}
        </button>
      </form>

      <div className="card stack">
        <div className="panel-title">
          <span>Your tokens</span>
          <span className="muted">{tokens.filter((t) => !t.revoked_at).length} active</span>
        </div>
        {loading ? (
          <div className="empty">
            <span className="spinner" /> Loading tokens…
          </div>
        ) : tokens.length === 0 ? (
          <div className="empty">No tokens yet. Create one above for API or MCP access.</div>
        ) : (
          tokens.map((t) => {
            const revoked = !!t.revoked_at;
            const expired = new Date(t.expires_at).getTime() < Date.now();
            return (
              <div key={t.id} className="row" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, wordBreak: 'break-word' }}>{t.name}</div>
                  <div className="muted">
                    Created {new Date(t.created_at).toLocaleDateString()} · Expires {new Date(t.expires_at).toLocaleDateString()} ·{' '}
                    {t.last_used_at ? `Last used ${new Date(t.last_used_at).toLocaleString()}` : 'Never used'}
                  </div>
                </div>
                <div className="row" style={{ gap: 8 }}>
                  {revoked ? (
                    <span className="badge">Revoked</span>
                  ) : expired ? (
                    <span className="badge warn">Expired</span>
                  ) : (
                    <span className="badge ok">Active</span>
                  )}
                  {!revoked && (
                    <button type="button" className="danger" onClick={() => revoke(t.id)} disabled={revoking === t.id} style={{ minHeight: 36, padding: '6px 10px' }}>
                      {revoking === t.id ? 'Revoking…' : 'Revoke'}
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <p className="muted" style={{ margin: 0 }}>
        <Link href="/chat">Back to chat</Link>
      </p>
    </div>
  );
}
