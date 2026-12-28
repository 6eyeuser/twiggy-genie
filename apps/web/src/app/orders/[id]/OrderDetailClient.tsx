'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DishArt } from '../../../components/DishArt';
import { Genie } from '../../../components/Genie';
import { EmptyState, ErrorState } from '../../../components/EmptyState';
import { Modal, OrderStepper, PageHead, ToastHost, useToasts } from '../../../components/Kit';
import { Skeleton } from '../../../components/Skeleton';
import { VegMark } from '../../../components/VegMark';
import { rupees } from '../../../lib/types';
import { reorder, statusLabel, type OrderView } from '../OrdersClient';

export function OrderDetailClient({ id }: { id: string }) {
  const router = useRouter();
  const [order, setOrder] = useState<OrderView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [askCancel, setAskCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const { toasts, push } = useToasts();
  const esRef = useRef<EventSource | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(id)}`);
      if (res.status === 401) return;
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error?.message || 'Could not load this order.');
        return;
      }
      setOrder((data.order ?? data) as OrderView);
    } catch {
      setError('Cannot reach the server. Try again.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
    // live updates through SSE; falls back to a slow poll if the stream fails
    let poll: ReturnType<typeof setInterval> | null = null;
    if (typeof window !== 'undefined' && 'EventSource' in window) {
      const es = new EventSource(`/api/orders/${encodeURIComponent(id)}/stream`);
      esRef.current = es;
      es.addEventListener('status', (ev) => {
        try {
          const o = JSON.parse((ev as MessageEvent).data) as OrderView;
          setOrder(o);
          setLive(true);
        } catch { /* ignore */ }
      });
      es.onopen = () => setLive(true);
      es.onerror = () => {
        setLive(false);
        es.close();
        if (!poll) poll = setInterval(() => void load(), 10000);
      };
    } else {
      poll = setInterval(() => void load(), 10000);
    }
    return () => {
      esRef.current?.close();
      if (poll) clearInterval(poll);
    };
  }, [id, load]);

  const cancel = async () => {
    setCancelling(true);
    const res = await fetch(`/api/orders/${encodeURIComponent(id)}/cancel`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    setCancelling(false);
    setAskCancel(false);
    if (!res.ok) {
      push(data?.error?.message || 'Could not cancel the order.', 'danger');
      // refresh status: it may have moved past ACCEPTED
      void load();
      return;
    }
    setOrder((data.order ?? data) as OrderView);
    push('Order cancelled.');
    router.refresh();
  };

  const onReorder = async () => {
    if (!order) return;
    const res = await reorder(order);
    if (res.ok) {
      push('Items added to your cart');
      router.push('/cart');
    } else {
      push(res.message || 'Could not reorder.', 'danger');
    }
  };

  if (loading) {
    return (
      <div className="container page">
        <Skeleton height={40} width="50%" />
        <div style={{ height: 20 }} />
        <Skeleton height={220} />
      </div>
    );
  }
  if (error || !order) {
    return (
      <div className="container page">
        <ErrorState message={error ?? 'Order not found.'} onRetry={() => void load()} />
        <div style={{ textAlign: 'center', marginTop: 16 }}>
          <Link href="/orders" className="btn btn-secondary">Back to orders</Link>
        </div>
      </div>
    );
  }

  const eta = new Date(order.eta_at);
  return (
    <div className="container page">
      <PageHead
        eyebrow={
          <span>
            Order #{order.id.slice(-6)} · {live ? '● Live' : 'Updated on load'}
            {order.group ? ` · Group ${order.group.code}` : ''}
          </span>
        }
        title={order.restaurant_name}
        sub={`Placed ${new Date(order.placed_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ETA ${order.eta_minutes} min (${eta.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })})`}
        action={<Link href="/orders" className="btn btn-secondary btn-sm">All orders</Link>}
      />

      {order.group && (
        <div className="order-group-banner card card-yellow">
          <div className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
            <div>
              <span className="sticker sticker-violet">GROUP ORDER · {order.group.code}</span>
              <div className="small muted" style={{ marginTop: 4 }}>
                {order.group.is_host ? 'You hosted this group order.' : 'You joined this group order — tracking is read-only.'}
                {' '}· {order.group.participant_count} participant{order.group.participant_count === 1 ? '' : 's'}
              </div>
            </div>
            <strong>Your share: {rupees(order.group.my_share_paise)}</strong>
          </div>
        </div>
      )}

      <div className="two-col">
        <div className="stack">
          <div className="order-card">
            <div className="row-between">
              <h2 style={{ fontSize: 'var(--ts-3)', margin: 0 }}>Status</h2>
              <span className={`sticker ${order.status === 'DELIVERED' ? 'sticker-paper' : order.status === 'CANCELLED' ? 'sticker-closed' : 'sticker-red'}`}>{statusLabel(order.status)}</span>
            </div>
            <OrderStepper status={order.status} />
            {order.events.length > 0 && (
              <div className="stack-sm">
                {order.events.map((e, i) => (
                  <div key={i} className="row-between small">
                    <span style={{ fontWeight: 800 }}>{statusLabel(e.status)}</span>
                    <span className="muted">{new Date(e.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                  </div>
                ))}
              </div>
            )}
            {order.cancellable && (
              <div className="row" style={{ marginTop: 8 }}>
                <button type="button" className="btn btn-danger" onClick={() => setAskCancel(true)}>Cancel order</button>
                <span className="small muted">You can cancel only while the order is Placed or Accepted.</span>
              </div>
            )}
          </div>

          <div className="order-card">
            <h2 style={{ fontSize: 'var(--ts-3)', margin: 0 }}>Items</h2>
            {order.items.map((it) => (
              <div key={it.dish_id} className="cart-line">
                <div className="cart-line-art"><DishArt name={it.name} /></div>
                <div className="cart-line-info">
                  <div style={{ fontWeight: 900 }}>{it.quantity} × {it.name}</div>
                  <div className="row" style={{ gap: 6 }}>
                    <VegMark type={it.veg_type} size={14} />
                    <span className="small">{rupees(it.unit_price_paise)} each</span>
                  </div>
                </div>
                <strong>{rupees(it.line_total_paise)}</strong>
              </div>
            ))}
            <div className="row-between" style={{ fontSize: 'var(--ts-3)', marginTop: 8 }}>
              <span>Total</span>
              <strong>{rupees(order.total_paise)}</strong>
            </div>
          </div>
        </div>

        <aside className="summary-card card">
          <div className="row" style={{ gap: 10, alignItems: 'center' }}>
            <Genie pose={order.status === 'CANCELLED' ? 'sorry' : order.status === 'DELIVERED' ? 'happy' : 'thinking'} size={64} />
            <div>
              <h2 style={{ fontSize: 'var(--ts-3)', margin: 0 }}>
                {order.status === 'CANCELLED' ? 'Order cancelled' : order.status === 'DELIVERED' ? 'Delivered. Enjoy!' : statusLabel(order.status)}
              </h2>
              <div className="small muted">
                {order.address_redacted || (order.group && !order.group.is_host)
                  ? 'Address hidden for group participants'
                  : `Deliver to: ${order.delivery_address || 'No address in profile'}`}
              </div>
            </div>
          </div>
          {order.status !== 'CANCELLED' && order.can_reorder !== false && !(order.group && !order.group.is_host) && (
            <button type="button" className="btn btn-secondary btn-block" onClick={() => void onReorder()}>
              Reorder this meal
            </button>
          )}
          <Link href={`/restaurants/${order.restaurant_id}`} className="btn btn-ghost btn-block">View restaurant menu</Link>
          <Link href="/chat" className="btn btn-primary btn-block">Ask Genie for something else</Link>
        </aside>
      </div>

      <Modal open={askCancel} title="Cancel this order?" onClose={() => setAskCancel(false)}>
        <p style={{ marginTop: 0 }}>
          Order <strong>#{order.id.slice(-6)}</strong> from <strong>{order.restaurant_name}</strong> ({rupees(order.total_paise)}) will be cancelled.
          This is only possible while it is Placed or Accepted. Cancel now?
        </p>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn btn-ghost" onClick={() => setAskCancel(false)}>Keep the order</button>
          <button type="button" className="btn btn-danger" disabled={cancelling} onClick={() => void cancel()}>
            {cancelling ? 'Cancelling…' : 'Yes, cancel it'}
          </button>
        </div>
      </Modal>
      <ToastHost toasts={toasts} />
    </div>
  );
}

export function OrderDetailFallback() {
  return <EmptyState title="Order not found" />;
}
