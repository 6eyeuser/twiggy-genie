'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { Icon } from '../../components/Icons';
import { EmptyState } from '../../components/EmptyState';
import { Skeleton } from '../../components/Skeleton';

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
  const [revokeConfirm, setRevokeConfirm] = useState<string | null>(null);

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
      setRevokeConfirm(null);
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

  const formatDate = (s: string) => new Date(s).toLocaleDateString();
  const formatDateTime = (s: string) => new Date(s).toLocaleString();

  return (
    <div className="page">
      <div className="tokens-page">
        <div className="tokens-head">
          <h1 className="title">API tokens</h1>
          <p className="muted" style={{ margin: 0, maxWidth: 600, lineHeight: 1.5 }}>
            Use a token as{' '}
            <code>Authorization: Bearer &lt;token&gt;</code> for the REST API or the MCP endpoint at{' '}
            <code>/mcp</code>. A token has the same permissions as your account. Treat it like a password.
          </p>
        </div>

        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}

        {fresh && (
          <Card className="fresh-token-card" role="status">
            <div className="fresh-token-head">
              <strong>Token "{fresh.name}" created. Copy it now — it is shown only once.</strong>
            </div>
            <div className="fresh-token-wrap">
              <code className="fresh-token">{fresh.token}</code>
            </div>
            <div className="fresh-token-actions">
              <Button
                type="button"
                variant="primary"
                onClick={copy}
                disabled={copied}
              >
                {copied ? (
                  <>
                    <Icon name="check" size={16} /> Copied
                  </>
                ) : (
                  <>
                    <Icon name="copy" size={16} /> Copy token
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="quiet"
                onClick={() => setFresh(null)}
              >
                I saved it
              </Button>
            </div>
          </Card>
        )}

        <form className="create-form" onSubmit={create}>
          <div className="create-fields">
            <div className="field">
              <label htmlFor="t-name">Token name</label>
              <input
                id="t-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Claude Desktop"
                maxLength={80}
              />
            </div>
            <div className="field" style={{ maxWidth: 140 }}>
              <label htmlFor="t-days">Expires in (days)</label>
              <input
                id="t-days"
                type="number"
                min={1}
                max={365}
                value={days}
                onChange={(e) => setDays(e.target.value)}
              />
            </div>
          </div>
          <Button type="submit" variant="primary" loading={creating} disabled={creating}>
            {creating ? 'Creating…' : 'Create token'}
          </Button>
        </form>

        <Card className="tokens-list-card" aria-label="Your tokens">
          <div className="panel-title">
            <span>Your tokens</span>
            {!loading && (
              <span className="muted">
                {tokens.filter((t) => !t.revoked_at).length} active
              </span>
            )}
          </div>

          {loading ? (
            <div className="tokens-skeleton">
              <Skeleton height={48} width="100%" />
              <Skeleton height={48} width="100%" />
              <Skeleton height={48} width="70%" />
            </div>
          ) : tokens.length === 0 ? (
            <EmptyState
              icon={<Icon name="bag" size={32} />}
              title="No tokens yet"
              description="Create one above for API or MCP access. You can revoke a token at any time."
            />
          ) : (
            <div className="tokens-list" role="list">
              {tokens.map((t) => {
                const revoked = !!t.revoked_at;
                const expired = new Date(t.expires_at).getTime() < Date.now();
                return (
                  <div key={t.id} className={['token-row', revoked ? 'token-revoked' : ''].filter(Boolean).join(' ')} role="listitem">
                    <div className="token-info">
                      <div className="token-name">{t.name}</div>
                      <div className="token-meta muted">
                        Created {formatDate(t.created_at)} · Expires {formatDate(t.expires_at)}
                        {t.last_used_at ? ` · Last used ${formatDateTime(t.last_used_at)}` : ' · Never used'}
                      </div>
                    </div>
                    <div className="token-state">
                      {revoked ? (
                        <Chip label="Revoked" on variant="danger" />
                      ) : expired ? (
                        <Chip label="Expired" on variant="warn" />
                      ) : (
                        <Chip label="Active" on variant="ok" />
                      )}
                      {!revoked && (
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          onClick={() => setRevokeConfirm(revokeConfirm === t.id ? null : t.id)}
                          disabled={revoking === t.id}
                          aria-label={revokeConfirm === t.id ? `Confirm revoke ${t.name}` : `Revoke ${t.name}`}
                        >
                          {revoking === t.id ? 'Revoking…' : revokeConfirm === t.id ? 'Confirm revoke' : 'Revoke'}
                        </Button>
                      )}
                    </div>
                    {revokeConfirm === t.id && (
                      <div className="revoke-confirm">
                        <span>Revoke "{t.name}"? This cannot be undone.</span>
                        <div className="revoke-confirm-actions">
                          <Button type="button" variant="danger" onClick={() => revoke(t.id)} disabled={revoking === t.id}>
                            Yes, revoke
                          </Button>
                          <Button type="button" variant="quiet" onClick={() => setRevokeConfirm(null)}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <div className="tokens-foot">
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            The MCP endpoint is at{' '}
            <code>/mcp</code>. Pass the token as{' '}
            <code>Authorization: Bearer &lt;token&gt;</code>.
          </p>
          <p className="muted" style={{ margin: '6px 0 0', fontSize: 12 }}>
            <a href="/chat">Back to chat</a>
          </p>
        </div>
      </div>
    </div>
  );
}
