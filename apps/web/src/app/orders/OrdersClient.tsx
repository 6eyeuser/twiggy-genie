'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { EmptyState, ErrorState } from '../../components/EmptyState';
import { PageHead, Ticker, ToastHost, useToasts } from '../../components/Kit';
import { Skeleton } from '../../components/Skeleton';
import { rupees } from '../../lib/types';
import { addToCartApi, replaceCartAndAdd } from '../../lib/cart-client';

export interface OrderItem {
  dish_id: string;
  name: string;
  quantity: number;
  unit_price_paise: number;
  line_total_paise: number;
  veg_type: string;
  allergens: string[];
  prep_minutes: number;
}

export interface OrderView {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: string;
  placed_at: string;
  eta_minutes: number;
  eta_at: string;
  total_paise: number;
  delivery_address: string;
  items: OrderItem[];
  events: Array<{ status: string; at: string }>;
  cancellable: boolean;
  group?: {
    id?: string;
    code: string;
    is_host: boolean;
    host_user_id?: string;
    participant_count: number;
    my_share_paise: number;
    my_share?: number;
    placed_order_id?: string;
  } | null;
  is_group_order?: boolean;
  group_code?: string | null;
  is_host?: boolean;
  participant_count?: number | null;
  my_share_paise?: number | null;
  address_redacted?: boolean;
  read_only?: boolean;
  can_reorder?: boolean;
}

const STATUS_LABEL: Record<string, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

export function statusLabel(s: string) {
  return STATUS_LABEL[s] ?? s;
}

export async function reorder(order: OrderView): Promise<{ ok: boolean; message?: string }> {
  let first = true;
  for (const it of order.items) {
    const res = first
      ? await replaceCartAndAdd(it.dish_id, it.quantity)
      : await addToCartApi(it.dish_id, it.quantity, 'add');
    first = false;
    if (!res.ok) return { ok: false, message: res.error?.message || 'Could not add an item to the cart.' };
  }
  return { ok: true };
}

function OrderCard({ o, onReorder }: { o: OrderView; onReorder: (o: OrderView) => void }) {
  const when = new Date(o.placed_at);
  return (
    <article className="order-card">
      <div className="order-card-head">
        <div>
          <Link href={`/orders/${o.id}`} style={{ fontWeight: 900, fontSize: 'var(--ts-2)' }}>
            {o.restaurant_name}
          </Link>
          {o.group && (
            <div className="row order-group-line" style={{ gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
              <span className="sticker sticker-violet">GROUP ORDER · {o.group.code}</span>
              <span className="small muted">{o.group.is_host ? 'Hosted by you' : 'Joined'}</span>
            </div>
          )}
          <div className="small muted">
            {when.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · #{o.id.slice(-6)}
          </div>
        </div>
        <span className={`sticker ${o.status === 'DELIVERED' ? 'sticker-paper' : o.status === 'CANCELLED' ? 'sticker-closed' : o.status === 'OUT_FOR_DELIVERY' ? 'sticker-violet' : 'sticker-red'}`}>
          {statusLabel(o.status)}
        </span>
      </div>
      <div className="small">
        {o.items.map((i) => `${i.quantity} × ${i.name}`).join(' · ')}
      </div>
      {o.group && (
        <div className="order-group-share row-between">
          <span className="small muted">
            {o.group.participant_count} participant{o.group.participant_count === 1 ? '' : 's'}
            {!o.group.is_host ? ' · Read-only tracking' : ''}
          </span>
          <span className="small" style={{ fontWeight: 800 }}>Your share: {rupees(o.group.my_share_paise)}</span>
        </div>
      )}
      <div className="row-between">
        <strong>{rupees(o.total_paise)}</strong>
        <div className="row" style={{ gap: 8 }}>
          {o.cancellable && <span className="small" style={{ fontWeight: 800, color: 'var(--red)' }}>Cancellable on the order page</span>}
          {o.status !== 'CANCELLED' && !(o.group && !o.group.is_host) && (
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => onReorder(o)}>Reorder</button>
          )}
          <Link href={`/orders/${o.id}`} className="btn btn-sm btn-primary">Track order →</Link>
        </div>
      </div>
    </article>
  );
}

export function OrdersClient() {
  const router = useRouter();
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { toasts, push } = useToasts();

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/orders');
        if (res.status === 401) return;
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data?.error?.message || 'Could not load orders.');
          return;
        }
        setOrders((data.orders ?? []) as OrderView[]);
      } catch {
        setError('Cannot reach the server. Try again.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const onReorder = async (o: OrderView) => {
    const res = await reorder(o);
    if (res.ok) {
      push('Items added to your cart');
      router.push('/cart');
    } else {
      push(res.message || 'Could not reorder.', 'danger');
    }
  };

  const active = orders.filter((o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED');
  const past = orders.filter((o) => o.status === 'DELIVERED' || o.status === 'CANCELLED');

  return (
    <>
      <Ticker items={['Live order tracking', 'Cancel while PLACED or ACCEPTED', 'Reorder in one tap', 'Preview before you pay']} />
      <div className="container page">
        <PageHead eyebrow="Track every step" title="Your orders" sub="Live status for active orders. Reorder any past meal in one tap." />
        {loading ? (
          <div className="stack"><Skeleton height={110} /><Skeleton height={110} /></div>
        ) : error ? (
          <ErrorState message={error} onRetry={() => router.refresh()} />
        ) : orders.length === 0 ? (
          <EmptyState
            pose="waving"
            title="No orders yet"
            description="Ask Genie for a meal, or browse restaurants and add a dish to your cart."
            action={<Link href="/discover" className="btn btn-primary">Find food</Link>}
          />
        ) : (
          <div className="stack" style={{ gap: 'var(--s-5)' }}>
            <section aria-label="Active orders">
              <h2 style={{ fontSize: 'var(--ts-3)', marginBottom: 12 }}>Active</h2>
              {active.length === 0 ? <p className="muted">No active orders right now.</p> : <div className="stack">{active.map((o) => <OrderCard key={o.id} o={o} onReorder={onReorder} />)}</div>}
            </section>
            <section aria-label="Past orders">
              <h2 style={{ fontSize: 'var(--ts-3)', marginBottom: 12 }}>Past</h2>
              {past.length === 0 ? <p className="muted">Past orders will show up here.</p> : <div className="stack">{past.map((o) => <OrderCard key={o.id} o={o} onReorder={onReorder} />)}</div>}
            </section>
          </div>
        )}
      </div>
      <ToastHost toasts={toasts} />
    </>
  );
}
