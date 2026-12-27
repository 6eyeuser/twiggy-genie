'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DishArt } from '../../../components/DishArt';
import { VegMark } from '../../../components/VegMark';
import { ToastHost, useToasts } from '../../../components/Kit';
import { Skeleton } from '../../../components/Skeleton';
import { rupees } from '../../../lib/types';

interface GroupItem {
  id: string;
  group_order_id?: string;
  participant_name: string;
  dish_id: string;
  dish_name: string;
  name?: string;
  price_paise: number;
  quantity: number;
  line_total_paise: number;
}

interface GroupParticipant {
  participant_name: string;
  items: GroupItem[];
  subtotal_paise: number;
  total_paise?: number;
  item_count?: number;
}

interface GroupDish {
  id: string;
  name: string;
  price_paise: number;
  price?: number;
  veg_type: string;
  spice_level?: number;
  rating?: number;
  prep_minutes?: number;
  allergens?: string[];
}

interface GroupDetail {
  id: string;
  code: string;
  status: 'open' | 'locked' | 'placed' | string;
  is_host?: boolean;
  host_user_id?: string;
  restaurant_id: string;
  restaurant_name: string;
  city: string;
  restaurant?: { id: string; name: string; city: string; open_now?: boolean; cuisine?: string; open_hours?: string };
  menu?: GroupDish[];
  dishes?: GroupDish[];
  participants?: GroupParticipant[];
  items?: GroupItem[];
  subtotal_paise: number;
  grand_total_paise: number;
  total_paise?: number;
  item_count?: number;
}

export function GroupOrderClient({ code }: { code: string }) {
  const router = useRouter();
  const [detail, setDetail] = useState<GroupDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [nameDraft, setNameDraft] = useState('');
  const [askedName, setAskedName] = useState(false);
  const [busyDish, setBusyDish] = useState<string | null>(null);
  const [busyItem, setBusyItem] = useState<string | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);
  const [copied, setCopied] = useState(false);
  const { toasts, push } = useToasts();
  const nameKey = `tg_group_name_${code}`;
  const mountedRef = useRef(true);

  const load = useCallback(
    async (spinner = false) => {
      if (spinner) setLoading(true);
      try {
        const res = await fetch(`/api/group-orders/${encodeURIComponent(code)}`, { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (!mountedRef.current) return;
        if (!res.ok) {
          setError(data?.error?.message || 'Could not load this group order.');
          if (spinner) setDetail(null);
          return;
        }
        setError(null);
        setDetail(data as GroupDetail);
      } catch {
        if (mountedRef.current && spinner) setError('Cannot reach the server. Try again.');
      } finally {
        if (mountedRef.current && spinner) setLoading(false);
      }
    },
    [code],
  );

  useEffect(() => {
    mountedRef.current = true;
    try {
      const saved = window.localStorage.getItem(nameKey) ?? '';
      if (saved) {
        setName(saved);
        setNameDraft(saved);
      }
    } catch {
      /* localStorage may be unavailable */
    }
    void load(true);
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') void load(false);
    }, 5000);
    const onFocus = () => void load(false);
    window.addEventListener('focus', onFocus);
    return () => {
      mountedRef.current = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [load, nameKey]);

  const saveName = () => {
    const trimmed = nameDraft.trim().slice(0, 40);
    if (!trimmed) {
      push('Please enter your name first.');
      return;
    }
    setName(trimmed);
    setAskedName(false);
    try {
      window.localStorage.setItem(nameKey, trimmed);
    } catch {
      /* ignore */
    }
  };

  const ensureName = (): string | null => {
    const current = name.trim();
    if (current) return current;
    setAskedName(true);
    push('Enter your name so friends know whose dish is whose.');
    return null;
  };

  const addDish = async (dish: GroupDish) => {
    const participant = ensureName();
    if (!participant) return;
    setBusyDish(dish.id);
    try {
      const res = await fetch(`/api/group-orders/${encodeURIComponent(code)}/items`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ participant_name: participant, dish_id: dish.id, quantity: 1 }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        push(data?.error?.message || 'Could not add that dish.', 'danger');
        return;
      }
      if (data?.code) setDetail(data as GroupDetail);
      else void load(false);
      push(`Added ${dish.name}`);
    } catch {
      push('Cannot reach the server.', 'danger');
    } finally {
      setBusyDish(null);
    }
  };

  const removeItem = async (item: GroupItem) => {
    setBusyItem(item.id);
    try {
      const res = await fetch(`/api/group-orders/${encodeURIComponent(code)}/items/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        push(data?.error?.message || 'Could not remove that item.', 'danger');
        return;
      }
      if (data?.code) setDetail(data as GroupDetail);
      else void load(false);
    } catch {
      push('Cannot reach the server.', 'danger');
    } finally {
      setBusyItem(null);
    }
  };

  const copyShare = async () => {
    try {
      await navigator.clipboard?.writeText(window.location.href);
      setCopied(true);
      push('Share link copied');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      push('Could not copy the link. Copy it from the address bar.');
    }
  };

  const checkout = async () => {
    setCheckingOut(true);
    try {
      const res = await fetch(`/api/group-orders/${encodeURIComponent(code)}/checkout`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        push('Log in as the host to check out this group order.', 'danger');
        router.push('/login');
        return;
      }
      if (!res.ok) {
        push(data?.error?.message || 'Could not check out the group order.', 'danger');
        return;
      }
      if (data?.code) setDetail(data as GroupDetail);
      push('Group order merged into your cart');
      router.push('/cart');
      router.refresh();
    } catch {
      push('Cannot reach the server.', 'danger');
    } finally {
      setCheckingOut(false);
    }
  };

  const menu = detail?.menu ?? detail?.dishes ?? [];
  const participants = detail?.participants ?? [];
  const items = detail?.items ?? [];
  const isOpen = detail?.status === 'open';
  const grandTotal = detail?.grand_total_paise ?? detail?.total_paise ?? detail?.subtotal_paise ?? 0;

  if (loading) {
    return (
      <div className="container page group-page">
        <Skeleton width="40%" height={40} />
        <div style={{ height: 16 }} />
        <div className="two-col">
          <div className="stack"><Skeleton height={96} /><Skeleton height={96} /><Skeleton height={96} /></div>
          <Skeleton height={260} />
        </div>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="container page group-page">
        <div className="card group-error card-yellow">
          <h1 style={{ marginTop: 0 }}>Group order not found</h1>
          <p>{error || 'Check the link or ask the host for a new code.'}</p>
          <div className="row">
            <Link href="/discover" className="btn btn-primary">Browse restaurants</Link>
            <Link href="/chat" className="btn btn-secondary">Ask Genie</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container page group-page">
      <section className="group-head card card-yellow">
        <div className="row-between" style={{ alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <div className="small" style={{ fontWeight: 800, textTransform: 'uppercase' }}>Group order · {detail.code}</div>
            <h1 className="group-title">{detail.restaurant_name}</h1>
            <div className="small muted">
              {detail.city}
              {detail.restaurant?.open_now === false ? ' · Closed right now' : ''}
              {' · '}Share this link with friends — no login needed to add dishes.
            </div>
          </div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void copyShare()}>
              {copied ? 'Link copied ✓' : 'Copy share link'}
            </button>
            <Link href="/cart" className="btn btn-sm btn-secondary">Open my cart</Link>
          </div>
        </div>
        <div className="group-code-row row" style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <span className="sticker sticker-violet">CODE {detail.code}</span>
          {detail.status !== 'open' && <span className="sticker">{detail.status.toUpperCase()}</span>}
          {name ? (
            <span className="small">
              Adding as <strong>{name}</strong>{' '}
              <button type="button" className="link" onClick={() => { setAskedName(true); setNameDraft(name); }}>Change name</button>
            </span>
          ) : (
            <span className="small">Tell us your name to start adding dishes.</span>
          )}
        </div>
        {(!name || askedName) && (
          <form
            className="group-name-form row"
            style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }}
            onSubmit={(e) => {
              e.preventDefault();
              saveName();
            }}
          >
            <label htmlFor="group-name" className="sr-only">Your name</label>
            <input
              id="group-name"
              className="input"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              placeholder="Your name"
              maxLength={40}
              autoComplete="name"
            />
            <button type="submit" className="btn btn-primary btn-sm">Continue</button>
          </form>
        )}
      </section>

      {error && <div className="notice notice-danger" role="alert">{error}</div>}
      {!isOpen && (
        <div className="notice" role="status">
          This group order is {detail.status}. Items are locked and the host has already checked out.
        </div>
      )}

      <div className="two-col group-columns">
        <section aria-label="Group menu">
          <div className="row-between" style={{ marginBottom: 10 }}>
            <h2 style={{ margin: 0 }}>Menu · {menu.length} dish{menu.length === 1 ? '' : 'es'}</h2>
            <span className="small muted">Everyone orders from {detail.restaurant_name}</span>
          </div>
          <div className="group-menu">
            {menu.map((d) => (
              <div key={d.id} className="group-dish card">
                <div className="group-dish-art"><DishArt name={d.name} /></div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 900 }}>{d.name}</div>
                  <div className="row" style={{ gap: 6, marginTop: 2 }}>
                    <VegMark type={d.veg_type} size={14} />
                    <span className="small">{rupees(d.price_paise)}</span>
                    {d.rating != null && <span className="small muted">★ {Number(d.rating).toFixed(1)}</span>}
                    {d.prep_minutes != null && <span className="small muted">⏱ {d.prep_minutes} min</span>}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={!isOpen || busyDish === d.id}
                  title={`Add ${d.name} to the group order`}
                  onClick={() => void addDish(d)}
                >
                  {busyDish === d.id ? '…' : 'Add'}
                </button>
              </div>
            ))}
          </div>
        </section>

        <aside className="group-cart" aria-label="Group cart">
          <div className="card group-cart-card">
            <div className="row-between">
              <h2 style={{ margin: 0, fontSize: 'var(--ts-3)' }}>Group cart</h2>
              <span className="sticker">{items.reduce((n, it) => n + it.quantity, 0)} item{items.reduce((n, it) => n + it.quantity, 0) === 1 ? '' : 's'}</span>
            </div>
            {participants.length === 0 ? (
              <p className="small muted">No dishes yet. Add from the menu and they show up here for everyone.</p>
            ) : (
              <>
                {participants.map((p) => (
                  <div key={p.participant_name} className="group-participant">
                    <div className="row-between">
                      <strong>{p.participant_name}</strong>
                      <span className="small muted">{rupees(p.subtotal_paise)}</span>
                    </div>
                    {p.items.map((it) => (
                      <div key={it.id} className="group-item row-between">
                        <span className="small">
                          {it.quantity} × {it.dish_name || it.name}
                        </span>
                        <span className="row" style={{ gap: 6 }}>
                          <span className="small" style={{ fontWeight: 800 }}>{rupees(it.line_total_paise)}</span>
                          {isOpen && (
                            <button
                              type="button"
                              className="link small"
                              disabled={busyItem === it.id}
                              aria-label={`Remove ${it.dish_name || it.name} for ${it.participant_name}`}
                              onClick={() => void removeItem(it)}
                            >
                              Remove
                            </button>
                          )}
                        </span>
                      </div>
                    ))}
                    <div className="small muted" style={{ textAlign: 'right' }}>Subtotal {rupees(p.subtotal_paise)}</div>
                  </div>
                ))}
                <div className="row-between group-grand-total">
                  <strong>Grand total</strong>
                  <strong>{rupees(grandTotal)}</strong>
                </div>
              </>
            )}
            {detail.is_host ? (
              <div className="stack-sm" style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  disabled={!isOpen || checkingOut || participants.length === 0}
                  onClick={() => void checkout()}
                >
                  {checkingOut ? 'Merging into cart…' : 'Checkout Group Order'}
                </button>
                <div className="small muted">Merges everyone&apos;s dishes into your cart, then you preview and pay on the cart page.</div>
              </div>
            ) : (
              <div className="small muted" style={{ marginTop: 12 }}>
                The host will check out the group order. <Link href="/login">Log in as host</Link> to pay.
              </div>
            )}
          </div>
        </aside>
      </div>
      <ToastHost toasts={toasts} />
    </div>
  );
}
