'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DishArt } from '../../../components/DishArt';
import { VegMark } from '../../../components/VegMark';
import { Modal, ToastHost, useToasts } from '../../../components/Kit';
import { Skeleton } from '../../../components/Skeleton';
import { rupees } from '../../../lib/types';

interface GroupItem {
  id: string;
  participant_name: string;
  dish_id: string;
  dish_name: string;
  name?: string;
  price_paise: number;
  quantity: number;
  line_total_paise: number;
  is_mine?: boolean;
}

interface GroupParticipant {
  participant_name: string;
  items: GroupItem[];
  subtotal_paise: number;
  fee_share_paise?: number;
  total_paise?: number;
  share_paise?: number;
  item_count?: number;
  is_me?: boolean;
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

interface PreviewInfo {
  confirmation_id?: string;
  expires_at: string | null;
  expired: boolean;
  total_paise: number;
  fees_paise?: number;
  eta_minutes?: number | null;
  requires_high_value_ack: boolean;
}

interface GroupDetail {
  id: string;
  code: string;
  status: 'open' | 'locked' | 'placed' | string;
  never_placed?: boolean;
  is_host?: boolean;
  logged_in?: boolean;
  joined?: boolean;
  can_add?: boolean;
  me?: { name: string; diet: string | null; allergens: string[]; is_host: boolean; is_guest: boolean } | null;
  host_constraints?: { diet: string; allergens: string[] };
  placed_order_id?: string | null;
  order_id?: string | null;
  order_status?: string | null;
  order_eta_minutes?: number | null;
  preview?: PreviewInfo | null;
  restaurant_id: string;
  restaurant_name: string;
  city: string;
  restaurant?: { id: string; name: string; city: string; open_now?: boolean; cuisine?: string; open_hours?: string };
  menu?: GroupDish[];
  dishes?: GroupDish[];
  participants?: GroupParticipant[];
  participant_count?: number;
  items?: GroupItem[];
  my_items?: GroupItem[];
  my_share_paise?: number;
  subtotal_paise: number;
  fees_paise?: number;
  grand_total_paise: number;
  total_paise?: number;
  item_count?: number;
}

const DIETS: Array<{ value: string; label: string }> = [
  { value: 'nonveg', label: 'Non-veg (anything)' },
  { value: 'eggetarian', label: 'Eggetarian' },
  { value: 'veg', label: 'Vegetarian' },
  { value: 'jain', label: 'Jain' },
];
const ALLERGEN_OPTIONS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];

function statusLabel(detail: GroupDetail) {
  if (detail.never_placed) return 'NEVER PLACED';
  switch (detail.status) {
    case 'open':
      return 'OPEN';
    case 'locked':
      return 'LOCKED';
    case 'placed':
      return 'PLACED';
    default:
      return String(detail.status || '').toUpperCase();
  }
}

export function GroupOrderClient({ code }: { code: string }) {
  const router = useRouter();
  const [detail, setDetail] = useState<GroupDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [busyDish, setBusyDish] = useState<string | null>(null);
  const [busyItem, setBusyItem] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [previewInfo, setPreviewInfo] = useState<PreviewInfo | null>(null);
  const [askReplace, setAskReplace] = useState(false);
  const [askHighValue, setAskHighValue] = useState(false);
  const [billOpen, setBillOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [joinName, setJoinName] = useState('');
  const [joinDiet, setJoinDiet] = useState('nonveg');
  const [joinAllergens, setJoinAllergens] = useState<string[]>([]);
  const { toasts, push } = useToasts();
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
        if (!data?.preview) setPreviewInfo((p) => (data?.status === 'placed' ? null : p));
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
    void load(true);
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') void load(false);
    }, 4000);
    const onFocus = () => void load(false);
    window.addEventListener('focus', onFocus);
    return () => {
      mountedRef.current = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [load]);

  const menu = detail?.menu ?? detail?.dishes ?? [];
  const participants = detail?.participants ?? [];
  const items = detail?.items ?? [];
  const isOpen = detail?.status === 'open' && !detail?.never_placed;
  const isLocked = detail?.status === 'locked';
  const isPlaced = detail?.status === 'placed' && Boolean(detail?.placed_order_id) && !detail?.never_placed;
  const isNeverPlaced = Boolean(detail?.never_placed);
  const grandTotal = detail?.grand_total_paise ?? detail?.total_paise ?? detail?.subtotal_paise ?? 0;
  const fees = detail?.fees_paise ?? 0;
  const participantCount = detail?.participant_count ?? participants.length;
  const orderId = detail?.placed_order_id ?? detail?.order_id ?? null;
  const orderHref = orderId ? `/orders/${encodeURIComponent(orderId)}` : null;
  const hostRules = detail?.host_constraints;
  const myName = detail?.me?.name ?? '';
  const canAdd = Boolean(detail?.can_add && isOpen);
  const needJoin = Boolean(detail && !detail.joined);

  const effectivePreview: PreviewInfo | null = useMemo(() => {
    if (previewInfo) return previewInfo;
    if (detail?.preview) return detail.preview;
    return null;
  }, [previewInfo, detail?.preview]);

  const filteredMenu = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return menu;
    return menu.filter((d) => {
      const hay = `${d.name} ${(d.allergens ?? []).join(' ')} ${d.veg_type} spice ${d.spice_level ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [menu, search]);

  const dishTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const it of items) map.set(it.dish_id, (map.get(it.dish_id) ?? 0) + it.quantity);
    return map;
  }, [items]);

  const myDishItems = (dishId: string) => items.filter((it) => it.dish_id === dishId && it.is_mine);

  const postAction = async (path: string, body: unknown, token: string) => {
    if (tryingRef.current) return null;
    tryingRef.current = true;
    setBusyAction(token);
    try {
      const res = await fetch(`/api/group-orders/${encodeURIComponent(code)}/${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body ?? {}),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        push('Log in as the host for this action.', 'danger');
        router.push('/login');
        return null;
      }
      if (!res.ok) {
        push(data?.error?.message || 'Something went wrong. Please try again.', 'danger');
        if (data?.error?.code === 'CONFIRMATION_INVALID') await load(false);
        return null;
      }
      return data;
    } catch {
      push('Cannot reach the server.', 'danger');
      return null;
    } finally {
      tryingRef.current = false;
      setBusyAction(null);
    }
  };
  const tryingRef = useRef(false);

  const join = async () => {
    if (tryingRef.current) return;
    const name = joinName.trim().slice(0, 40);
    if (!name) {
      push('Enter your name first.', 'danger');
      return;
    }
    tryingRef.current = true;
    setBusyAction('join');
    try {
      const res = await fetch(`/api/group-orders/${encodeURIComponent(code)}/join`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ participant_name: name, diet: joinDiet, allergens: joinAllergens }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        push(data?.error?.message || 'Could not join the group order.', 'danger');
        return;
      }
      if (data?.code) setDetail(data as GroupDetail);
      else void load(false);
      push(`Joined as ${name}`);
    } catch {
      push('Cannot reach the server.', 'danger');
    } finally {
      tryingRef.current = false;
      setBusyAction(null);
    }
  };

  const addDish = async (dish: GroupDish) => {
    if (!canAdd) {
      if (needJoin) push('Enter your name, diet and allergens first.', 'danger');
      return;
    }
    setBusyDish(dish.id);
    try {
      const res = await fetch(`/api/group-orders/${encodeURIComponent(code)}/items`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ dish_id: dish.id, quantity: 1 }),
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
      const res = await fetch(`/api/group-orders/${encodeURIComponent(code)}/items/${encodeURIComponent(item.id)}`, {
        method: 'DELETE',
      });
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

  const decrementDish = async (dish: GroupDish) => {
    if (!isOpen) return;
    const mine = myDishItems(dish.id);
    const last = mine[mine.length - 1];
    if (last) await removeItem(last);
  };

  const previewOrder = async (replaceCart: boolean) => {
    const data = await postAction('preview', { replace_cart: replaceCart }, 'preview');
    if (!data) return;
    setAskReplace(false);
    if (data.code) setDetail(data as GroupDetail);
    if (data.preview) setPreviewInfo(data.preview as PreviewInfo);
    push(replaceCart ? 'Group cart previewed. Your cart was replaced.' : 'Group order locked and preview ready.');
  };

  const handlePreview = async () => {
    // Probe without replacing; the server returns a conflict when the host cart is non-empty.
    let res: Response;
    try {
      res = await fetch(`/api/group-orders/${encodeURIComponent(code)}/preview`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ replace_cart: false }),
      });
    } catch {
      push('Cannot reach the server.', 'danger');
      return;
    }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      push('Log in as the host to preview this group order.', 'danger');
      router.push('/login');
      return;
    }
    if (!res.ok) {
      if (data?.error?.hint === 'replace_cart: true') {
        setAskReplace(true);
        return;
      }
      push(data?.error?.message || 'Could not preview the group order.', 'danger');
      return;
    }
    if (data?.code) setDetail(data as GroupDetail);
    if (data?.preview) setPreviewInfo(data.preview as PreviewInfo);
    push('Group order locked and preview ready.');
  };

  const unlock = async () => {
    const data = await postAction('unlock', {}, 'unlock');
    if (!data) return;
    if (data.code) setDetail(data as GroupDetail);
    setPreviewInfo(null);
    push('Group order unlocked. Friends can add dishes again.');
  };

  const confirmPlace = async (ackHighValue: boolean) => {
    const data = await postAction('confirm', ackHighValue ? { acknowledge_high_value: true } : {}, 'confirm');
    if (!data) return;
    setAskHighValue(false);
    if (data.code) setDetail(data as GroupDetail);
    setPreviewInfo(null);
    const placedId = data?.placed_order_id ?? data?.order?.id;
    push(placedId ? `Order placed (#${String(placedId).slice(-6)})` : 'Order placed');
    router.refresh();
  };

  const onConfirmClick = () => {
    if (effectivePreview?.requires_high_value_ack) {
      setAskHighValue(true);
      return;
    }
    void confirmPlace(false);
  };

  const copyShare = async () => {
    try {
      await navigator.clipboard?.writeText(window.location.href);
      setCopied(true);
      push('Invite link copied');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      push('Could not copy the link. Copy it from the address bar.');
    }
  };

  if (loading) {
    return (
      <div className="container page group-page">
        <Skeleton width="40%" height={40} />
        <div style={{ height: 16 }} />
        <div className="two-col">
          <div className="stack">
            <Skeleton height={96} />
            <Skeleton height={96} />
            <Skeleton height={96} />
          </div>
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

  const itemCount = items.reduce((n, it) => n + it.quantity, 0);
  const previewExpired = effectivePreview ? effectivePreview.expired : false;
  const previewReady = Boolean(effectivePreview && !previewExpired);

  const bill = (
    <div className="card group-cart-card">
      <div className="row-between">
        <h2 style={{ margin: 0, fontSize: 'var(--ts-3)' }}>Split bill</h2>
        <div className="row" style={{ gap: 6 }}>
          <span className="sticker">{itemCount} item{itemCount === 1 ? '' : 's'}</span>
          <button type="button" className="btn btn-sm btn-secondary group-sheet-close" onClick={() => setBillOpen(false)}>
            Close
          </button>
        </div>
      </div>
      {participants.length === 0 ? (
        <p className="small muted">No dishes yet. Add from the menu and they show up here for everyone.</p>
      ) : (
        <>
          <div className="group-bill-scroll">
            {participants.map((p, idx) => (
              <div key={`${p.participant_name}-${idx}`} className={`group-participant${p.is_me ? ' group-participant-me' : ''}`}>
                <div className="row-between">
                  <strong>
                    {p.participant_name}
                    {p.is_me ? ' (You)' : ''}
                  </strong>
                  <span className="small muted">{rupees(p.subtotal_paise)}</span>
                </div>
                {p.items.map((it) => (
                  <div key={it.id} className="group-item row-between">
                    <span className="small">
                      {it.quantity} × {it.dish_name || it.name}
                    </span>
                    <span className="row" style={{ gap: 6 }}>
                      <span className="small" style={{ fontWeight: 800 }}>{rupees(it.line_total_paise)}</span>
                      {isOpen && (it.is_mine || detail.is_host) && (
                        <button
                          type="button"
                          className="link small"
                          disabled={busyItem === it.id}
                          aria-label={`Remove ${it.dish_name || it.name} for ${p.participant_name}`}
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
          </div>
          {fees > 0 && (
            <div className="row-between small">
              <span>Fees</span>
              <span>{rupees(fees)}</span>
            </div>
          )}
          <div className="row-between group-grand-total">
            <strong>Grand total</strong>
            <strong>{rupees(grandTotal)}</strong>
          </div>
          {detail.joined && (
            <div className="row-between group-my-share">
              <span className="small" style={{ fontWeight: 800 }}>Your share</span>
              <strong>{rupees(detail.my_share_paise ?? 0)}</strong>
            </div>
          )}
        </>
      )}

      {detail.is_host ? (
        <div className="stack-sm group-host-actions" style={{ marginTop: 12 }}>
          {isNeverPlaced && (
            <div className="notice notice-danger" role="status">
              <strong>Never placed.</strong> This group order has no linked order. Preview it again to place it.
            </div>
          )}
          {(isOpen || isNeverPlaced) && (
            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={busyAction === 'preview' || lockingDisabled(items.length === 0 || detail.restaurant?.open_now === false)}
              onClick={() => void handlePreview()}
            >
              {busyAction === 'preview' ? 'Preparing preview…' : 'Preview group order'}
            </button>
          )}
          {isLocked && (
            <>
              {previewReady ? (
                <>
                  <div className="notice group-preview-box" role="status">
                    <strong>Preview ready</strong> · {rupees(effectivePreview!.total_paise)}
                    {effectivePreview!.eta_minutes != null ? ` · ETA ${effectivePreview!.eta_minutes} min` : ''}
                    {effectivePreview!.requires_high_value_ack ? ' · above ₹2,000 (second confirmation needed)' : ''}
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-block"
                    disabled={busyAction === 'confirm'}
                    onClick={onConfirmClick}
                  >
                    {busyAction === 'confirm' ? 'Placing order…' : 'Confirm and place'}
                  </button>
                </>
              ) : (
                <>
                  <div className="notice notice-danger" role="status">
                    {previewExpired ? 'Preview expired. Make a new preview to place the order.' : 'No preview yet. Preview the group order to check items and total.'}
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-block"
                    disabled={busyAction === 'preview'}
                    onClick={() => void handlePreview()}
                  >
                    {busyAction === 'preview' ? 'Preparing preview…' : previewExpired ? 'Preview again' : 'Preview group order'}
                  </button>
                </>
              )}
              <button type="button" className="btn btn-secondary btn-block" disabled={busyAction === 'unlock'} onClick={() => void unlock()}>
                {busyAction === 'unlock' ? 'Unlocking…' : 'Unlock'}
              </button>
            </>
          )}
          {isPlaced && (
            <div className="stack-sm">
              <div className="small muted">
                Placed. {detail.order_status ? `Current status: ${String(detail.order_status).replace(/_/g, ' ')}.` : 'Track the order for live status.'}
              </div>
              {orderHref && (
                <Link href={orderHref} className="btn btn-primary btn-block">Track order →</Link>
              )}
            </div>
          )}
          {isLocked && previewExpired && (
            <div className="small muted">An expired preview cannot be placed. Preview again for a fresh confirmation.</div>
          )}
        </div>
      ) : isPlaced ? (
        <div className="stack-sm" style={{ marginTop: 12 }}>
          <div className="notice group-placed-banner" role="status">
            <strong>Order placed.</strong>
            {detail.order_status ? ` Status: ${String(detail.order_status).replace(/_/g, ' ')}.` : ''}
          </div>
          {orderHref && (
            <Link href={orderHref} className="btn btn-primary btn-block">Track order →</Link>
          )}
          <div className="small muted">Read-only tracking. Only the host can cancel the order.</div>
        </div>
      ) : (
        <div className="small muted" style={{ marginTop: 12 }}>
          <strong>Waiting for host</strong>
          {isLocked ? ' to confirm and place the order.' : ' to preview and place the group order.'}
        </div>
      )}
    </div>
  );

  return (
    <div className="container page group-page">
      <section className="group-head group-topbar card card-yellow">
        <div className="row-between" style={{ alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <div className="small" style={{ fontWeight: 800, textTransform: 'uppercase' }}>Group order · {detail.code}</div>
            <h1 className="group-title">{detail.restaurant_name}</h1>
            <div className="group-status-row row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <span className={`sticker group-status-pill group-status-${detail.never_placed ? 'never' : detail.status}`}>{statusLabel(detail)}</span>
              <span className={`sticker ${detail.restaurant?.open_now === false ? 'sticker-closed' : 'sticker-paper'}`}>
                {detail.restaurant?.open_now === false ? 'Closed right now' : 'Open now'}
              </span>
              <span className="sticker">{participantCount} {participantCount === 1 ? 'person' : 'people'}</span>
              <span className="small muted">{detail.city}</span>
            </div>
            {hostRules && (
              <div className="small" style={{ marginTop: 6 }}>
                <strong>Host rules:</strong> {hostRules.diet || 'unknown'} diet
                {hostRules.allergens.length ? ` · no ${hostRules.allergens.join(', ')}` : ' · no listed allergens'}
              </div>
            )}
          </div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void copyShare()}>
              {copied ? 'Invite copied ✓' : 'Copy invite link'}
            </button>
            <Link href="/cart" className="btn btn-sm btn-secondary">Open my cart</Link>
          </div>
        </div>
        <div className="group-code-row row" style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <span className="sticker sticker-violet">CODE {detail.code}</span>
          <span className="small">Friends can join with the link — no login needed to add dishes.</span>
        </div>
        {detail.joined && !isPlaced && (
          <div className="small" style={{ marginTop: 8 }}>
            Adding as <strong>{myName}</strong>
            {detail.me?.is_guest ? ' (guest)' : ''}
            {detail.me?.diet ? ` · ${detail.me.diet}` : ''}
            {detail.me?.allergens?.length ? ` · no ${detail.me.allergens.join(', ')}` : ''}
          </div>
        )}
      </section>

      {error && <div className="notice notice-danger" role="alert">{error}</div>}

      {detail.restaurant?.open_now === false && !isPlaced && (
        <div className="notice notice-danger" role="status">
          {detail.restaurant_name} is closed right now. Preview and placing need an open restaurant.
        </div>
      )}

      {isNeverPlaced && (
        <div className="notice notice-danger" role="status">
          <strong>Never placed</strong> — this old group order has no linked order. There is no tracking link.
        </div>
      )}

      {isPlaced && (
        <div className="notice group-placed-banner" role="status">
          <strong>Order placed.</strong> The host&apos;s order is confirmed and tracking is live for everyone in this group.{' '}
          {orderHref && <Link href={orderHref} className="link">Track order →</Link>}
          {orderHref && detail.logged_in && (
            <>
              {' · '}
              <Link href="/orders" className="link">All orders</Link>
            </>
          )}
        </div>
      )}
      {isLocked && (
        <div className="notice" role="status">
          This group order is locked. Items are final — the host can now preview and place the order, or unlock it.
        </div>
      )}

      {needJoin && !isPlaced && (
        <section className="card group-join-card" aria-label="Join the group order">
          <h2 style={{ margin: 0, fontSize: 'var(--ts-3)' }}>Join this group order</h2>
          <p className="small muted" style={{ margin: 0 }}>
            Choose your diet and allergens before adding dishes. Each dish is checked against your rules and the host&apos;s rules.
          </p>
          <form
            className="stack-sm group-join-form"
            onSubmit={(e) => {
              e.preventDefault();
              void join();
            }}
          >
            <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
              <div className="stack-sm" style={{ flex: 1, minWidth: 180 }}>
                <label htmlFor="group-name" className="small" style={{ fontWeight: 800 }}>Your name</label>
                <input
                  id="group-name"
                  className="input"
                  value={joinName}
                  onChange={(e) => setJoinName(e.target.value)}
                  placeholder="Your name"
                  maxLength={40}
                  autoComplete="name"
                  required
                />
              </div>
              <div className="stack-sm" style={{ flex: 1, minWidth: 180 }}>
                <label htmlFor="group-diet" className="small" style={{ fontWeight: 800 }}>Diet</label>
                <select id="group-diet" className="input" value={joinDiet} onChange={(e) => setJoinDiet(e.target.value)}>
                  {DIETS.map((d) => (
                    <option key={d.value} value={d.value}>{d.label}</option>
                  ))}
                </select>
              </div>
            </div>
            <fieldset className="group-allergen-field">
              <legend className="small" style={{ fontWeight: 800 }}>Allergens to avoid</legend>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                {ALLERGEN_OPTIONS.map((a) => (
                  <label key={a} className="group-check">
                    <input
                      type="checkbox"
                      checked={joinAllergens.includes(a)}
                      onChange={(e) =>
                        setJoinAllergens((prev) => (e.target.checked ? [...prev, a] : prev.filter((x) => x !== a)))
                      }
                    />
                    {a.replace('_', ' ')}
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <button type="submit" className="btn btn-primary" disabled={busyAction === 'join'}>
                {busyAction === 'join' ? 'Joining…' : 'Join group order'}
              </button>
            </div>
          </form>
        </section>
      )}

      <div className="two-col group-columns">
        <section aria-label="Group menu" className="group-menu-panel">
          <div className="row-between" style={{ marginBottom: 10, gap: 10, flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0 }}>Menu · {filteredMenu.length} dish{filteredMenu.length === 1 ? '' : 'es'}</h2>
            <input
              type="search"
              className="input group-menu-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search dishes, veg, spice, allergen"
              aria-label="Search group menu"
            />
          </div>
          {menu.length === 0 ? (
            <div className="card"><p className="small muted" style={{ margin: 0 }}>No dishes on this menu right now.</p></div>
          ) : filteredMenu.length === 0 ? (
            <div className="card"><p className="small muted" style={{ margin: 0 }}>No dishes match “{search}”. Try a different search.</p></div>
          ) : (
            <div className="group-menu">
              {filteredMenu.map((d) => {
                const totalQty = dishTotals.get(d.id) ?? 0;
                const mineQty = myDishItems(d.id).reduce((n, it) => n + it.quantity, 0);
                const busy = busyDish === d.id || busyItem !== null;
                return (
                  <div key={d.id} className={`group-dish card${totalQty > 0 ? ' group-dish-picked' : ''}`}>
                    <div className="group-dish-art"><DishArt name={d.name} /></div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        <span style={{ fontWeight: 900 }}>{d.name}</span>
                        {totalQty > 0 && <span className="sticker group-dish-badge">×{totalQty} in bill</span>}
                      </div>
                      <div className="row" style={{ gap: 6, marginTop: 2, flexWrap: 'wrap' }}>
                        <VegMark type={d.veg_type} size={14} />
                        <span className="small">{rupees(d.price_paise)}</span>
                        {d.rating != null && <span className="small muted">★ {Number(d.rating).toFixed(1)}</span>}
                        {d.prep_minutes != null && <span className="small muted">⏱ {d.prep_minutes} min</span>}
                        {d.spice_level != null && d.spice_level > 0 && (
                          <span className="sticker group-badge-spice">Spice {d.spice_level}</span>
                        )}
                        {(d.allergens ?? []).map((a) => (
                          <span key={a} className="sticker group-badge-allergen">{a.replace('_', ' ')}</span>
                        ))}
                      </div>
                    </div>
                    <div className="group-qty-controls row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-secondary group-qty-btn"
                        disabled={!isOpen || busy || mineQty <= 0}
                        aria-label={`Remove one ${d.name}`}
                        title={mineQty > 0 ? `Remove one ${d.name}` : 'Add a dish first'}
                        onClick={() => void decrementDish(d)}
                      >
                        −
                      </button>
                      <span className="group-qty-value" aria-live="polite">{mineQty}</span>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary group-qty-btn"
                        disabled={!canAdd || busyDish === d.id}
                        aria-label={`Add ${d.name}`}
                        title={canAdd ? `Add ${d.name} to the group order` : 'Join or wait for the host to unlock the group order'}
                        onClick={() => void addDish(d)}
                      >
                        {busyDish === d.id ? '…' : '+'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <aside className={`group-cart${billOpen ? ' group-cart-open' : ''}`} aria-label="Group cart">
          {bill}
        </aside>
      </div>

      {!billOpen && (
        <button type="button" className="btn btn-primary group-bill-toggle" onClick={() => setBillOpen(true)}>
          View split bill · {rupees(grandTotal)}
        </button>
      )}
      {billOpen && <div className="group-bill-overlay" onClick={() => setBillOpen(false)} aria-hidden="true" />}

      <Modal open={askReplace} title="Replace your cart?" onClose={() => setAskReplace(false)}>
        <p style={{ marginTop: 0 }}>
          Your cart already has items. Previewing this group order will replace your cart with the group order items.
        </p>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn btn-ghost" onClick={() => setAskReplace(false)}>Keep my cart</button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busyAction === 'preview'}
            onClick={() => void previewOrder(true)}
          >
            {busyAction === 'preview' ? 'Preparing…' : 'Replace cart and preview'}
          </button>
        </div>
      </Modal>

      <Modal open={askHighValue} title="Confirm a second time" onClose={() => setAskHighValue(false)}>
        <p style={{ marginTop: 0 }}>
          This group order totals <strong>{rupees(effectivePreview?.total_paise ?? grandTotal)}</strong>, which is above ₹2,000.
          Please confirm again, separately: should I place this order?
        </p>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn btn-ghost" onClick={() => setAskHighValue(false)}>Not yet</button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busyAction === 'confirm'}
            onClick={() => void confirmPlace(true)}
          >
            {busyAction === 'confirm' ? 'Placing order…' : 'Yes, place this order'}
          </button>
        </div>
      </Modal>

      <ToastHost toasts={toasts} />
    </div>
  );
}

function lockingDisabled(v: boolean): boolean {
  return v;
}
