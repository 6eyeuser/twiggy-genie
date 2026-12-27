'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DishArt } from '../../components/DishArt';
import { Genie } from '../../components/Genie';
import { EmptyState, ErrorState } from '../../components/EmptyState';
import { PageHead, QuantityStepper, ToastHost, useToasts, Modal } from '../../components/Kit';
import { Skeleton } from '../../components/Skeleton';
import { VegMark } from '../../components/VegMark';
import { rupees } from '../../lib/types';
import { addToCartApi, fetchCart, type CartView } from '../../lib/cart-client';
import { createGroupOrder } from '../../lib/group-client';

interface Preview {
  restaurant: { id: string; name: string; city: string };
  items: Array<{ dish_id: string; name: string; quantity: number; line_total_paise: number; veg_type: string }>;
  subtotal_paise: number;
  delivery_fee_paise: number;
  total_paise: number;
  eta_minutes: number;
  delivery_address: string;
  warnings: Array<{ code: string; message: string }>;
  requires_high_value_ack: boolean;
  confirmation_id: string;
  expires_at: string;
}

export function CartClient() {
  const router = useRouter();
  const [cart, setCart] = useState<CartView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [ackOpen, setAckOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [startingGroup, setStartingGroup] = useState(false);
  const [groupLink, setGroupLink] = useState<string | null>(null);
  const { toasts, push } = useToasts();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const c = await fetchCart();
      setCart(c);
    } catch {
      setError('Cannot reach the server. Try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const setQty = async (dishId: string, quantity: number, name: string) => {
    setBusyId(dishId);
    setNotice(null);
    const res = await addToCartApi(dishId, quantity, 'set');
    setBusyId(null);
    if (res.ok && res.cart) {
      setCart(res.cart);
      setPreview(null);
      if (quantity === 0) push(`Removed ${name}`);
      router.refresh();
    } else {
      push(res.error?.message || 'Could not update the cart.', 'danger');
    }
  };

  const startGroupOrder = async () => {
    if (!cart?.restaurant_id) return;
    setStartingGroup(true);
    const result = await createGroupOrder(cart.restaurant_id);
    setStartingGroup(false);
    if (!result.ok) {
      push(result.error || 'Could not start a group order.', 'danger');
      return;
    }
    setGroupLink(result.link ?? `/group/${result.code}`);
    push(`Group order ${result.code} started — link copied`);
  };

  const clearCart = async () => {
    if (!window.confirm('Clear the whole cart?')) return;
    const res = await fetch('/api/cart', { method: 'DELETE' });
    if (res.ok) {
      const data = await res.json().catch(() => null);
      setCart(data?.cart ?? (await fetchCart()));
      setPreview(null);
      push('Cart cleared');
      router.refresh();
    } else {
      push('Could not clear the cart.', 'danger');
    }
  };

  const runPreview = async () => {
    setPreviewing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/orders/preview', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const code = data?.error?.code;
        if (code === 'RESTAURANT_CLOSED') setNotice(data.error.message + ' Remove it or come back later.');
        else if (code === 'BUDGET_EXCEEDED' || code === 'ALLERGEN_CONFLICT' || code === 'DIET_CONFLICT') setError(data.error.message);
        else setError(data?.error?.message || 'Could not preview the order.');
        return;
      }
      setPreview(data as Preview);
    } catch {
      setError('Cannot reach the server. Try again.');
    } finally {
      setPreviewing(false);
    }
  };

  const place = async (ack: boolean) => {
    if (!preview) return;
    setPlacing(true);
    setError(null);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ confirmation_id: preview.confirmation_id, acknowledge_high_value: ack }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAckOpen(false);
        if (data?.error?.code === 'CONFIRMATION_INVALID') {
          setPreview(null);
          setError('That preview expired or the cart changed. Run the preview again before placing the order.');
        } else if (data?.error?.code === 'HIGH_VALUE_ACK_REQUIRED') {
          setAckOpen(true);
        } else {
          setError(data?.error?.message || 'Could not place the order.');
        }
        return;
      }
      const order = data.order ?? data;
      push('Order placed!');
      router.push(`/orders/${order.id}`);
      router.refresh();
    } catch {
      setError('Cannot reach the server. Try again.');
    } finally {
      setPlacing(false);
    }
  };

  const lines = cart?.items ?? [];

  return (
    <div className="container page">
      <PageHead
        eyebrow="One restaurant per cart"
        title="Your cart"
        sub={lines.length ? `${cart?.restaurant_name ?? 'Restaurant'} · ${cart?.item_count ?? 0} item${(cart?.item_count ?? 0) === 1 ? '' : 's'}` : 'Add dishes from a restaurant to start an order.'}
        action={
          lines.length > 0 ? (
            <div className="row" style={{ gap: 8 }}>
              {cart?.restaurant_id && (
                <button type="button" className="btn btn-secondary btn-sm" disabled={startingGroup} onClick={() => void startGroupOrder()}>
                  {startingGroup ? 'Starting…' : 'Start Group Order'}
                </button>
              )}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void clearCart()}>
                Clear cart
              </button>
            </div>
          ) : undefined
        }
      />
      {groupLink && (
        <div className="notice group-link-bar" role="status">
          <span style={{ fontWeight: 800 }}>Group order link copied:</span> <Link href={groupLink}>{groupLink}</Link>
        </div>
      )}

      {loading ? (
        <div className="two-col">
          <div className="stack"><Skeleton height={90} /><Skeleton height={90} /></div>
          <Skeleton height={260} />
        </div>
      ) : error && !cart ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : lines.length === 0 ? (
        <EmptyState
          pose="waving"
          title="Your cart is empty"
          description="Tell Genie what you crave, or browse restaurants in your city."
          action={
            <div className="row" style={{ justifyContent: 'center' }}>
              <Link href="/chat" className="btn btn-primary">Ask Genie</Link>
              <Link href="/discover" className="btn btn-secondary">Browse restaurants</Link>
            </div>
          }
        />
      ) : (
        <div className="two-col">
          <div className="stack">
            {cart?.warnings?.map((w, i) => (
              <div key={i} className="notice notice-danger" role="alert">{w.message}</div>
            ))}
            {lines.map((l) => (
              <div key={l.dish_id} className="cart-line">
                <div className="cart-line-art"><DishArt name={l.name} /></div>
                <div className="cart-line-info">
                  <div style={{ fontWeight: 900, fontSize: 'var(--ts-2)' }}>{l.name}</div>
                  <div className="row" style={{ gap: 6, marginTop: 2 }}>
                    <VegMark type={l.veg_type} size={16} />
                    <span className="small">{rupees(l.unit_price_paise)} each · ⏱ {l.prep_minutes} min</span>
                  </div>
                  {l.allergens.length > 0 && <div className="small muted">Allergens: {l.allergens.join(', ').replace(/_/g, ' ')}</div>}
                </div>
                <div className="stack-sm" style={{ alignItems: 'flex-end' }}>
                  <QuantityStepper
                    value={l.quantity}
                    min={0}
                    max={20}
                    onChange={(next) => void setQty(l.dish_id, next, l.name)}
                    disabled={busyId === l.dish_id}
                    label={`Quantity of ${l.name}`}
                  />
                  <span style={{ fontWeight: 900 }}>{rupees(l.line_total_paise)}</span>
                </div>
              </div>
            ))}
            <div className="row">
              <Link href={`/restaurants/${cart?.restaurant_id ?? ''}`} className="btn btn-secondary btn-sm">← Add more from {cart?.restaurant_name}</Link>
              <Link href="/discover" className="btn btn-ghost btn-sm">Other restaurants</Link>
            </div>
          </div>

          <aside className="summary-card card" aria-label="Order summary">
            <div className="row" style={{ gap: 10, alignItems: 'center' }}>
              <Genie pose={preview ? 'happy' : 'thinking'} size={56} />
              <div>
                <h2 style={{ fontSize: 'var(--ts-3)', margin: 0 }}>Order summary</h2>
                <div className="small muted">Preview is held for a few minutes. Price never changes at payment.</div>
              </div>
            </div>
            <div className="row-between"><span>Subtotal</span><strong>{rupees(cart?.subtotal_paise ?? 0)}</strong></div>
            {preview ? (
              <>
                <div className="row-between"><span>Delivery fee</span><strong>{rupees(preview.delivery_fee_paise)}</strong></div>
                <div className="row-between" style={{ fontSize: 'var(--ts-3)' }}><span>Total</span><strong>{rupees(preview.total_paise)}</strong></div>
                <div className="small">ETA: <strong>{preview.eta_minutes} min</strong></div>
                <div className="small">Deliver to: <strong>{preview.delivery_address || 'No address in profile'}</strong></div>
                {preview.warnings.map((w, i) => (
                  <div key={i} className={`notice ${w.code === 'HIGH_VALUE' ? 'notice-warn' : ''}`}>{w.message}</div>
                ))}
                <div className="small muted">Confirmation ID: <code>{preview.confirmation_id.slice(0, 8)}…</code></div>
                {preview.requires_high_value_ack ? (
                  <button type="button" className="btn btn-primary btn-block btn-lg" disabled={placing} onClick={() => setAckOpen(true)}>
                    Total is over ₹2,000 — confirm again
                  </button>
                ) : (
                  <button type="button" className="btn btn-primary btn-block btn-lg" disabled={placing} onClick={() => void place(false)}>
                    {placing ? 'Placing…' : `Place order · ${rupees(preview.total_paise)}`}
                  </button>
                )}
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPreview(null)}>Edit cart</button>
              </>
            ) : (
              <>
                <div className="small">Delivery fee and ETA are calculated in the preview. Prices, safety and open hours are checked again when you place the order.</div>
                <button type="button" className="btn btn-primary btn-block btn-lg" disabled={previewing} onClick={() => void runPreview()}>
                  {previewing ? 'Checking…' : 'Preview order →'}
                </button>
              </>
            )}
            {error && <div className="notice notice-danger" role="alert">{error}</div>}
            {notice && <div className="notice" role="status">{notice}</div>}
          </aside>
        </div>
      )}

      <Modal open={ackOpen} title="This order is above ₹2,000" onClose={() => setAckOpen(false)}>
        <p style={{ marginTop: 0 }}>
          Total is <strong>{rupees(preview?.total_paise ?? 0)}</strong>. This is a second, separate confirmation. Place the order?
        </p>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn btn-ghost" onClick={() => setAckOpen(false)}>No, go back</button>
          <button type="button" className="btn btn-primary" disabled={placing} onClick={() => void place(true)}>
            {placing ? 'Placing…' : 'Yes, place the order'}
          </button>
        </div>
      </Modal>
      <ToastHost toasts={toasts} />
    </div>
  );
}
