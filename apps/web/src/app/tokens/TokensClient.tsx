'use client';

import { useEffect, useState } from 'react';
import { EmptyState, ErrorState } from '../../components/EmptyState';
import { PageHead, ToastHost, useToasts } from '../../components/Kit';
import { Skeleton } from '../../components/Skeleton';

interface TokenRow {
  id: string;
  name: string;
  prefix?: string;
  created_at?: string;
  expires_at?: string | null;
  revoked_at?: string | null;
  last_used_at?: string | null;
}

export function TokensClient() {
  const [tokens, setTokens] = useState<TokenRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [days, setDays] = useState('30');
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<{ token: string; name?: string } | null>(null);
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const { toasts, push } = useToasts();

  const load = async () => {
    try {
      const res = await fetch('/api/tokens');
      if (res.status === 401) return;
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error?.message || 'Could not load tokens.');
        return;
      }
      setTokens((data.tokens ?? []) as TokenRow[]);
    } catch {
      setError('Cannot reach the server. Try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFresh(null);
    const n = Number(days);
    if (!Number.isFinite(n) || n < 1 || n > 365) {
      setError('Expiry must be between 1 and 365 days.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/tokens', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: name.trim() || undefined, expires_in_days: Math.floor(n) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error?.message || 'Could not create the token.');
        return;
      }
      setFresh({ token: data.token ?? data.raw_token ?? '', name: data.name });
      setName('');
      push('Token created. Copy it now — it is shown once.');
      await load();
    } catch {
      setError('Cannot reach the server. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id: string) => {
    setRevokeId(id);
    try {
      const res = await fetch(`/api/tokens/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        push(data?.error?.message || 'Could not revoke the token.', 'danger');
        return;
      }
      push('Token revoked.');
      await load();
    } catch {
      push('Cannot reach the server.', 'danger');
    } finally {
      setRevokeId(null);
    }
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      push('Copied to clipboard');
    } catch {
      push('Copy failed. Select the token and copy it manually.', 'danger');
    }
  };

  return (
    <div className="container page">
      <PageHead
        eyebrow="For the MCP client"
        title="API tokens"
        sub="Create a personal token to call the MCP server at /mcp. The token is shown once and stored only as a hash."
      />

      <div className="two-col">
        <div className="stack">
          {loading ? (
            <div className="stack"><Skeleton height={90} /><Skeleton height={90} /></div>
          ) : error && tokens.length === 0 ? (
            <ErrorState message={error} onRetry={() => void load()} />
          ) : tokens.length === 0 ? (
            <EmptyState title="No API tokens yet" description="Create one with the form. Give it a name so you can tell it apart later." pose="thinking" />
          ) : (
            <div className="tokens-list">
              {tokens.map((t) => {
                const revoked = Boolean(t.revoked_at);
                return (
                  <div key={t.id} className={`token-row ${revoked ? 'revoked' : ''}`}>
                    <div className="row-between">
                      <strong>{t.name || 'Unnamed token'}</strong>
                      <span className={`sticker ${revoked ? 'sticker-closed' : 'sticker-yellow'}`}>{revoked ? 'Revoked' : 'Active'}</span>
                    </div>
                    <div className="small muted">
                      {t.prefix ? <code>{t.prefix}…</code> : <span>ID: {t.id.slice(0, 12)}</span>}
                      {t.created_at ? ` · created ${new Date(t.created_at).toLocaleDateString('en-IN')}` : ''}
                      {t.expires_at ? ` · expires ${new Date(t.expires_at).toLocaleDateString('en-IN')}` : ' · no expiry'}
                      {t.last_used_at ? ` · last used ${new Date(t.last_used_at).toLocaleString('en-IN')}` : ''}
                    </div>
                    {!revoked && (
                      <div className="row">
                        <button type="button" className="btn btn-sm btn-danger" disabled={revokeId === t.id} onClick={() => void revoke(t.id)}>
                          {revokeId === t.id ? 'Revoking…' : 'Revoke'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <aside className="summary-card card stack" aria-label="Create a token">
          <h2 className="card-title" style={{ margin: 0 }}>Create a token</h2>
          <form className="stack" onSubmit={create}>
            <div className="field" style={{ margin: 0 }}>
              <label htmlFor="t-name">Name (optional)</label>
              <input id="t-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="e.g. Claude Desktop" />
            </div>
            <div className="field" style={{ margin: 0 }}>
              <label htmlFor="t-days">Expires in (days)</label>
              <input id="t-days" type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} />
            </div>
            {error && <div className="notice notice-danger" role="alert">{error}</div>}
            <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
              {busy ? 'Creating…' : 'Create token'}
            </button>
          </form>
          {fresh && fresh.token && (
            <div className="stack-sm">
              <div className="notice notice-warn" role="status">
                Copy this token now. It will not be shown again.
              </div>
              <code className="fresh-token">{fresh.token}</code>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copy(fresh.token)}>Copy token</button>
            </div>
          )}
          <div className="small muted">
            MCP endpoint: <code>/mcp</code> with header <code>Authorization: Bearer &lt;token&gt;</code>.
          </div>
        </aside>
      </div>
      <ToastHost toasts={toasts} />
    </div>
  );
}
