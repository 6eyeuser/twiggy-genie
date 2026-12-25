'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ORDER_STEPS, rupees, stepLabel, type Cart, type ChatMsg, type Order, type PreviewRecord, type ToolTrace } from '../../lib/types';
import { Orb } from '../../components/Orb';
import { VegMark } from '../../components/VegMark';
import { SpiceMeter } from '../../components/SpiceMeter';
import { PriceText } from '../../components/PriceText';
import { Chip } from '../../components/Chip';
import { Card } from '../../components/Card';
import { Sheet } from '../../components/Sheet';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { Icon } from '../../components/Icons';

const SUGGESTIONS = [
  'Something spicy under ₹300',
  'Jain lunch in 30 minutes',
  'A dessert under ₹150',
  'Vegetarian, no peanuts',
];

function traceLine(t: ToolTrace): string {
  const args = Object.keys(t.args ?? {}).length ? JSON.stringify(t.args) : '{}';
  const result = t.blocked ? `BLOCKED${t.errorCode ? ` (${t.errorCode})` : ''}` : t.ok ? t.summary || 'ok' : t.errorCode || 'failed';
  return `${t.name} ${args} → ${result}`;
}

export default function ChatPage() {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [preview, setPreview] = useState<PreviewRecord | null>(null);
  const [cart, setCart] = useState<Cart | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [cartBusy, setCartBusy] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [dishes, setDishes] = useState<Array<{ dish_id: string; name: string; restaurant: string; price_paise: number; veg_type?: string; spice_level?: number; eta_minutes?: number }> | null>(null);
  const [dishesOpen, setDishesOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const busyRef = useRef(false);

  const refreshCart = useCallback(async () => {
    try {
      const res = await fetch('/api/cart');
      if (res.status === 401) {
        window.location.href = '/login';
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setCart(data.cart ?? null);
      }
    } catch {
      /* keep last known cart */
    }
  }, []);

  const refreshOrders = useCallback(async () => {
    try {
      const res = await fetch('/api/orders');
      if (!res.ok) return;
      const data = await res.json();
      setOrders(data.orders ?? []);
    } catch {
      /* ignore */
    }
  }, []);

  // initial load: saved chat history, constraint state, and live server cart/orders
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [stateRes, cartRes, ordersRes] = await Promise.all([
          fetch('/api/agent/state?conversation_id=default'),
          fetch('/api/cart'),
          fetch('/api/orders'),
        ]);
        if (stateRes.status === 401 || cartRes.status === 401) {
          window.location.href = '/login';
          return;
        }
        const st = await stateRes.json().catch(() => ({}));
        const c = await cartRes.json().catch(() => ({}));
        const o = await ordersRes.json().catch(() => ({}));
        if (!alive) return;
        const hist: Array<{ role: string; content: string }> = Array.isArray(st.messages) ? st.messages : [];
        setMessages(
          hist
            .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
            .map((m, i) => ({ id: `hist-${i}`, role: m.role as 'user' | 'assistant', content: m.content })),
        );
        setPreview(st.state?.pending_preview ?? null);
        setCart(c.cart ?? null);
        const list: Order[] = o.orders ?? [];
        setOrders(list);
        const live = list.find((x) => x.status !== 'DELIVERED' && x.status !== 'CANCELLED') ?? list[0] ?? null;
        setActiveOrder(live);
      } catch {
        if (alive) setError('Could not load your chat. Check that the server is running, then refresh.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // live order status: Server-Sent Events from the server, proxied through /api/orders/:id/stream
  useEffect(() => {
    const id = activeOrder?.id;
    if (!id) return;
    if (activeOrder?.status === 'DELIVERED' || activeOrder?.status === 'CANCELLED') return;
    const es = new EventSource(`/api/orders/${encodeURIComponent(id)}/stream`);
    const onStatus = (e: MessageEvent) => {
      try {
        const order = JSON.parse(e.data) as Order;
        setActiveOrder((prev) => (prev && prev.id === order.id ? order : prev));
        setOrders((prev) => prev.map((o) => (o.id === order.id ? order : o)));
        if (order.status === 'DELIVERED' || order.status === 'CANCELLED') es.close();
      } catch {
        /* ignore bad frame */
      }
    };
    es.addEventListener('status', onStatus as EventListener);
    es.onerror = () => {
      /* browser reconnects automatically; polling below is the fallback */
    };
    const poll = setInterval(async () => {
      try {
        const res = await fetch(`/api/orders/${encodeURIComponent(id)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (data.order) {
          setActiveOrder((prev) => (prev && prev.id === data.order.id ? data.order : prev));
          if (data.order.status === 'DELIVERED' || data.order.status === 'CANCELLED') es.close();
        }
      } catch {
        /* ignore */
      }
    }, 6000);
    return () => {
      clearInterval(poll);
      es.close();
    };
  }, [activeOrder?.id, activeOrder?.status]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setError(null);
      setInput('');
      const userId = `u-${Date.now()}`;
      const assistantId = `a-${Date.now()}`;
      setMessages((prev) => [...prev, { id: userId, role: 'user', content: text }, { id: assistantId, role: 'assistant', content: '', traces: [], streaming: true }]);

      const patchAssistant = (fn: (m: ChatMsg) => ChatMsg) => {
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? fn(m) : m)));
      };

      try {
        const res = await fetch('/api/agent', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ message: text, conversation_id: 'default' }),
        });
        if (res.status === 401) {
          window.location.href = '/login';
          return;
        }
        if (!res.ok || !res.body) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data?.error?.message || `The assistant did not answer (HTTP ${res.status}).`);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        let finished = false;
        while (!finished) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let idx: number;
          while ((idx = buf.indexOf('\n\n')) !== -1) {
            const frame = buf.slice(0, idx);
            buf = buf.slice(idx + 2);
            const dataLine = frame
              .split('\n')
              .filter((l) => l.startsWith('data:'))
              .map((l) => l.slice(5).trim())
              .join('\n');
            if (!dataLine) continue;
            let ev: any;
            try {
              ev = JSON.parse(dataLine);
            } catch {
              continue;
            }
            if (ev.type === 'text') {
              patchAssistant((m) => ({ ...m, content: m.content + String(ev.delta ?? '') }));
            } else if (ev.type === 'tool' && ev.trace) {
              patchAssistant((m) => ({ ...m, traces: [...(m.traces ?? []), ev.trace as ToolTrace] }));
            } else if (ev.type === 'preview') {
              setPreview(ev.preview as PreviewRecord);
              setDishes(ev.preview?.dishes ?? null);
              setDishesOpen(true);
            } else if (ev.type === 'cart') {
              if (ev.cart) setCart(ev.cart as Cart);
            } else if (ev.type === 'order') {
              const o = ev.order as Order;
              if (o) {
                setActiveOrder(o);
                setOrders((prev) => [o, ...prev.filter((x) => x.id !== o.id)]);
                setPreview(null);
              }
            } else if (ev.type === 'state') {
              setPreview(ev.state?.pending_preview ?? null);
            } else if (ev.type === 'error') {
              setError(String(ev.message || 'Something went wrong.'));
            } else if (ev.type === 'done') {
              finished = true;
            }
          }
        }
        patchAssistant((m) => ({ ...m, streaming: false, content: m.content || 'Done.' }));
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Something went wrong.';
        setError(msg);
        patchAssistant((m) => ({ ...m, streaming: false, content: m.content || 'Sorry, I could not answer. Please try again.' }));
      } finally {
        busyRef.current = false;
        setBusy(false);
        void refreshCart();
        void refreshOrders();
      }
    },
    [refreshCart, refreshOrders],
  );

  const clearCart = async () => {
    setCartBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/cart', { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error?.message || 'Could not clear the cart.');
        return;
      }
      setCart(data.cart ?? null);
      setPreview(null);
    } catch {
      setError('Cannot reach the server. Try again.');
    } finally {
      setCartBusy(false);
    }
  };

  const onComposerKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void send(input);
    }
  };

  const empty = messages.length === 0 && !loading && !preview && !activeOrder;
  const showOrderStatus = activeOrder != null;

  return (
    <div className="page">
      <div className="chat-layout">
        {/* -------- chat column -------- */}
        <section className="card stack chat-col" aria-label="Chat with Genie">
          <div className="chat-head">
            <h1 className="title" style={{ fontSize: 22, marginBottom: 4 }}>What should we eat?</h1>
            <p className="muted" style={{ margin: 0, maxWidth: 650, lineHeight: 1.5 }}>
              Genie checks your diet and allergies on every dish. It shows a preview first and places the order only after you say yes.
            </p>
          </div>

          {error && (
            <div className="error" role="alert">
              {error}{' '}
              <button type="button" className="btn-quiet btn-icon" style={{ width: 28, height: 28, marginLeft: 8 }} onClick={() => setError(null)} aria-label="Dismiss">
                ×
              </button>
            </div>
          )}

          {/* empty state: orb + greeting + suggestion chips */}
          {empty && (
            <div className="empty-genie">
              <Orb size={160} mood="idle" />
              <p className="greeting" style={{ marginTop: 16, lineHeight: 1.5 }}>
                Hi! Tell me what you feel like eating, your budget, or a restaurant name. I will find safe options for your profile.
              </p>
              <div className="quick" aria-label="Suggestions">
                {SUGGESTIONS.map((s) => (
                  <Chip key={s} label={s} onClick={() => void send(s)} variant="default" />
                ))}
              </div>
            </div>
          )}

          <div className="messages" role="log" aria-live="polite" aria-label="Messages">
            {loading && !messages.length ? (
              <div className="empty">
                <span className="spinner" /> Loading your chat…
              </div>
            ) : messages.length === 0 ? null : (
              messages.map((m) => (
                <div key={m.id} className={`bubble ${m.role} message-enter`}>
                  {m.role === 'assistant' && m.traces && m.traces.length > 0 && (
                    <details className="trace">
                      <summary>
                        {m.traces.length} tool call{m.traces.length > 1 ? 's' : ''}
                      </summary>
                      {m.traces.map((t, i) => (
                        <div key={i} className={`bubble-trace-item ${t.blocked ? 'blocked' : ''}`}>
                          {traceLine(t)}
                          {t.duration_ms != null && <div className="trace-dur">{t.duration_ms}ms</div>}
                        </div>
                      ))}
                    </details>
                  )}
                  {m.role === 'assistant' && m.traces && m.traces.length > 0 ? (
                    <div style={{ marginTop: 6 }}>{m.content || (m.streaming ? '…' : '')}</div>
                  ) : (
                    m.content || (m.streaming ? <span className="spinner" /> : '')
                  )}
                </div>
              ))
            )}
            {preview && messages.length > 0 && (
              <div className="bubble assistant message-enter" aria-label="Genie reply">
                {preview.restaurant_name}
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {busy && (
            <div className="muted" role="status">
              <span className="spinner" /> Genie is checking your request…
            </div>
          )}

          {preview ? (
            <div className="preview-card stack message-enter" aria-label="Order preview">
              <div className="preview-head">
                <h4 style={{ margin: 0 }}>Order preview</h4>
                <span className="badge warn">Needs your yes</span>
              </div>
              <div className="muted" style={{ fontSize: 14, marginBottom: 10 }}>{preview.restaurant_name}</div>
              <div className="preview-lines">
                {preview.items.map((it) => (
                  <div className="line" key={it.dish_id}>
                    <span>
                      {it.quantity} × {it.name}
                    </span>
                    <PriceText paise={it.line_total_paise} />
                  </div>
                ))}
                {preview.warnings.map((w, i) => (
                  <div key={i} className="notice">
                    {w.message}
                  </div>
                ))}
                <div className="line total">
                  <span>Total</span>
                  <PriceText paise={preview.total_paise} weight={700} />
                </div>
                {preview.eta_minutes != null && (
                  <div className="muted" style={{ marginTop: 4 }}>
                    Delivery ETA about {preview.eta_minutes} min{preview.delivery_address ? ` · ${preview.delivery_address}` : ''}
                  </div>
                )}
                {preview.requires_high_value_ack && (
                  <div className="notice warn">
                    This order is above ₹2,000. Genie will ask you a second time before placing it. Confirm again to place.
                  </div>
                )}
              </div>
              <div className="preview-actions">
                <Button type="button" variant="primary" onClick={() => void send('yes')} disabled={busy}>
                  Confirm order
                </Button>
                <Button type="button" variant="quiet" onClick={() => void send('no')} disabled={busy}>
                  Cancel
                </Button>
              </div>
              <p className="muted" style={{ fontSize: 11.5, margin: 0 }}>
                Confirm sends a clear “yes” to Genie. Nothing is placed without it.
              </p>
            </div>
          ) : null}

          {showOrderStatus && (
            <div className="card stack" aria-label="Order status" data-status={activeOrder.status}>
              <div className="panel-title">
                <span>Order status</span>
                {activeOrder.status === 'CANCELLED' ? (
                  <span className="badge danger">Cancelled</span>
                ) : activeOrder.status === 'DELIVERED' ? (
                  <span className="badge ok">Delivered</span>
                ) : (
                  <span className="badge warn">Live</span>
                )}
              </div>
              <div className="order-status-head">
                <div style={{ fontWeight: 600 }}>{activeOrder.restaurant_name}</div>
                <div className="muted" style={{ fontSize: 13 }}>
                  #{activeOrder.id.slice(0, 8)} · <PriceText paise={activeOrder.total_paise} /> · ETA{' '}
                  {new Date(activeOrder.eta_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
              {activeOrder.status === 'CANCELLED' ? (
                <div className="delivery-route" style={{ flexDirection: 'row', position: 'relative' }}>
                  <div className="stop done">
                    <span className="marker-dot" />
                    <span className="stop-text">{stepLabel('PLACED')}</span>
                  </div>
                  <div className="stop current" style={{ marginLeft: 8 }}>
                    <span className="marker-dot" />
                    <span className="stop-text">{stepLabel('CANCELLED')}</span>
                  </div>
                </div>
              ) : (
                <div className="delivery-route" aria-label="Simulated delivery" role="list">
                  {ORDER_STEPS.map((s, i) => {
                    const curIdx = ORDER_STEPS.indexOf(activeOrder.status);
                    const cls = i < curIdx ? 'done' : i === curIdx ? 'current' : '';
                    // marker position based on step index — animate via inline left on the marker
                    const step = ORDER_STEPS[curIdx];
                    return (
                      <div key={s} className={`delivery-stop ${cls}`} role="listitem">
                        <span
                          className="delivery-marker"
                          data-status={s}
                          style={{ left: `calc(${i * 20}% - 8px)` }}
                        >
                          <span className="marker-dot" />
                        </span>
                        <span className="stop-text">{stepLabel(s)}</span>
                      </div>
                    );
                  })}
                  <span className="simulated-tag">Simulated delivery · {activeOrder.id.slice(0, 8)}</span>
                </div>
              )}
              {activeOrder.cancellable && (
                <Button type="button" variant="danger" onClick={() => void send('cancel my order')} disabled={busy}>
                  Cancel order
                </Button>
              )}
              {activeOrder.status === 'DELIVERED' && (
                <p className="muted" style={{ fontSize: 13, marginTop: 8, marginBottom: 0 }}>
                  Your food was delivered. Start a new order, or check your recent orders.
                </p>
              )}
            </div>
          )}

          <div>
            <div className="quick" aria-label="Quick prompts" style={{ marginTop: 16 }}>
              {SUGGESTIONS.map((q) => (
                <Chip key={q} label={q} onClick={() => void send(q)} variant="default" />
              ))}
            </div>
            <form
              className="composer"
              onSubmit={(e) => {
                e.preventDefault();
                void send(input);
              }}
            >
              <textarea
                aria-label="Message to Genie"
                placeholder="e.g. Veg dinner under ₹300, no peanuts"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onComposerKey}
                rows={1}
                maxLength={1000}
                disabled={loading}
                className="composer-input"
              />
              <Button type="submit" variant="primary" disabled={busy || loading || !input.trim()} aria-label="Send">
                {busy ? 'Sending…' : 'Send'}
              </Button>
            </form>
            <p className="muted" style={{ margin: '6px 0 0', fontSize: 12 }}>
              Enter sends · Shift+Enter adds a line. Your profile rules always apply. Genie shows a preview first and places the order only after you say yes. Management is on the <Link href="/profile">profile page</Link>.
            </p>
          </div>
        </section>

        {/* -------- cart + order panel (desktop 340px, sticky) -------- */}
        <aside className="live-stack" aria-label="Cart and order">
          {/* dish results: only from tool output */}
          {dishes && dishesOpen && (
            <Sheet open={dishesOpen} onClose={() => setDishesOpen(false)} className="dishes-sheet">
              <div className="panel-title" style={{ marginBottom: 12 }}>
                <span>Dishes</span>
                <button type="button" className="btn-quiet btn-icon" onClick={() => setDishesOpen(false)} aria-label="Close">
                  ×
                </button>
              </div>
              <div className="dishes-grid">
                {dishes.map((d) => (
                  <button
                    key={d.dish_id}
                    type="button"
                    className="dish-card"
                    style={{ background: 'var(--panel-2)', border: '1px solid var(--line)', borderRadius: 'var(--radius-card)', padding: 12, display: 'flex', flexDirection: 'column', gap: 6, textAlign: 'left', width: '100%', minHeight: 96, cursor: 'pointer' }}
                    onClick={() => {
                      void send(`add ${d.name} to my cart`);
                      setDishesOpen(false);
                    }}
                    disabled={busy}
                  >
                    <div className="dish-name" style={{ fontSize: 15, fontWeight: 600 }}>{d.name}</div>
                    <div className="dish-meta muted" style={{ fontSize: 12, lineHeight: 1.4 }}>
                      {d.restaurant}
                      {d.veg_type && <VegMark type={d.veg_type as any} size={12} />}
                      {d.spice_level != null && <SpiceMeter level={d.spice_level} size={12} />}
                      {d.eta_minutes != null && <span>ETA {d.eta_minutes} min</span>}
                    </div>
                    <PriceText paise={d.price_paise} weight={600} />
                  </button>
                ))}
              </div>
              <p className="muted" style={{ fontSize: 11.5, margin: 0, textAlign: 'center' }}>
                Pick a dish to add it to your cart. Genie will show the preview before placing your order.
              </p>
            </Sheet>
          )}

          {/* preview card lives in the chat column when it appears, per spec.
              Cart panel shows cart + order status + recent orders. */}

          <Card className="cart-card" aria-label="Cart">
            <div className="panel-title">
              <span>Cart</span>
              {cart && cart.items.length > 0 && (
                <button
                  type="button"
                  className="btn-quiet btn-icon"
                  onClick={clearCart}
                  disabled={cartBusy}
                  aria-label="Clear cart"
                  style={{ width: 32, height: 32, marginLeft: 8 }}
                >
                  {cartBusy ? '…' : 'Clear'}
                </button>
              )}
            </div>
            {!cart || cart.items.length === 0 ? (
              <EmptyState
                title="Your cart is empty"
                description="Ask Genie to add something."
              />
            ) : (
              <>
                <div className="muted" style={{ fontSize: 13 }}>{cart.restaurant_name}</div>
                <div className="cart-lines">
                  {cart.items.map((it) => (
                    <div className="line" key={it.dish_id}>
                      <span>
                        {it.quantity} × {it.name}
                      </span>
                      <PriceText paise={it.line_total_paise} />
                    </div>
                  ))}
                </div>
                <div className="line total">
                  <span>Total</span>
                  <PriceText paise={cart.total_paise} weight={700} />
                </div>
                {cart.eta_minutes != null && (
                  <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>Delivery ETA about {cart.eta_minutes} min</div>
                )}
                {cart.warnings?.map((w, i) => (
                  <div key={i} className="notice">{w.message}</div>
                ))}
              </>
            )}
          </Card>

          {showOrderStatus && (
            <Card className="order-status-card" aria-label="Order status" data-status={activeOrder.status}>
              <div className="panel-title">
                <span>Order status</span>
                {activeOrder.status === 'CANCELLED' ? (
                  <span className="badge danger">Cancelled</span>
                ) : activeOrder.status === 'DELIVERED' ? (
                  <span className="badge ok">Delivered</span>
                ) : (
                  <span className="badge warn">Live</span>
                )}
              </div>
              <div className="order-status-head">
                <div style={{ fontWeight: 600 }}>{activeOrder.restaurant_name}</div>
                <div className="muted" style={{ fontSize: 13 }}>
                  #{activeOrder.id.slice(0, 8)} · <PriceText paise={activeOrder.total_paise} /> · ETA{' '}
                  {new Date(activeOrder.eta_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
              {activeOrder.status === 'CANCELLED' ? (
                <div className="delivery-route" style={{ flexDirection: 'row', position: 'relative' }}>
                  <div className="stop done">
                    <span className="marker-dot" />
                    <span className="stop-text">{stepLabel('PLACED')}</span>
                  </div>
                  <div className="stop current" style={{ marginLeft: 8 }}>
                    <span className="marker-dot" />
                    <span className="stop-text">{stepLabel('CANCELLED')}</span>
                  </div>
                </div>
              ) : (
                <div className="delivery-route" aria-label="Simulated delivery" role="list">
                  {ORDER_STEPS.map((s, i) => {
                    const curIdx = ORDER_STEPS.indexOf(activeOrder.status);
                    const cls = i < curIdx ? 'done' : i === curIdx ? 'current' : '';
                    return (
                      <div key={s} className={`delivery-stop ${cls}`} role="listitem">
                        <span
                          className="delivery-marker"
                          data-status={s}
                          style={{ left: `calc(${i * 20}% - 8px)` }}
                        >
                          <span className="marker-dot" />
                        </span>
                        <span className="stop-text">{stepLabel(s)}</span>
                      </div>
                    );
                  })}
                  <span className="simulated-tag">Simulated delivery · {activeOrder.id.slice(0, 8)}</span>
                </div>
              )}
              {activeOrder.cancellable && (
                <Button type="button" variant="danger" onClick={() => void send('cancel my order')} disabled={busy}>
                  Cancel order
                </Button>
              )}
              {activeOrder.status === 'DELIVERED' && (
                <p className="muted" style={{ fontSize: 13, marginTop: 8, marginBottom: 0 }}>
                  Your food was delivered. Start a new order, or check your recent orders.
                </p>
              )}
            </Card>
          )}

          {orders.length > 1 && (
            <Card className="recent-orders-card" aria-label="Recent orders">
              <div className="panel-title">
                <span>Recent orders</span>
                <span className="muted">{orders.length}</span>
              </div>
              {orders.slice(0, 4).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className="ghost"
                  style={{ textAlign: 'left', border: '1px solid var(--line)', background: 'transparent', color: 'var(--text)', borderRadius: 'var(--radius-chip)', padding: '8px 10px', minHeight: 40, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}
                  onClick={() => setActiveOrder(o)}
                >
                  <Icon name="bag" size={14} />
                  <div style={{ fontSize: 13, fontWeight: 600 }}>
                    {o.restaurant_name} · <PriceText paise={o.total_paise} />
                  </div>
                  <div className="muted" style={{ fontSize: 11.5, margin: 0, flex: 1 }}>
                    {new Date(o.placed_at).toLocaleString()} · {stepLabel(o.status)}
                  </div>
                </button>
              ))}
            </Card>
          )}

          <p className="muted" style={{ margin: 0, fontSize: 12 }}>
            Manage your diet and allergies on the <Link href="/profile">profile page</Link>.
          </p>
        </aside>
      </div>
    </div>
  );
}
