'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ORDER_STEPS, rupees, stepLabel, type Cart, type ChatMsg, type Order, type PreviewRecord, type ToolTrace } from '../../lib/types';

const QUICK = ['Order a paneer biryani', 'Show me veg Chinese under ₹300', 'What is in my cart?'];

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

  return (
    <div className="page">
      <div className="chat-layout">
        {/* -------- chat column -------- */}
        <section className="card stack" aria-label="Chat with Genie">
          <div>
            <h1 className="title" style={{ fontSize: 19 }}>
              What should we eat?
            </h1>
            <p className="muted" style={{ margin: 0 }}>
              Genie checks your diet and allergies on every dish. It shows a preview first and places the order only after you say yes.
            </p>
          </div>

          {error && (
            <div className="error" role="alert">
              {error}{' '}
              <button type="button" className="ghost" style={{ minHeight: 28, padding: '2px 8px', fontSize: 12 }} onClick={() => setError(null)}>
                Dismiss
              </button>
            </div>
          )}

          <div className="messages" role="log" aria-live="polite" aria-label="Messages">
            {loading ? (
              <div className="empty">
                <span className="spinner" /> Loading your chat…
              </div>
            ) : messages.length === 0 ? (
              <div className="empty">
                <div style={{ fontSize: 32, marginBottom: 6 }}>🍽️</div>
                Hi! Tell me what you feel like eating, your budget, or a restaurant name. I will find safe options for your profile.
              </div>
            ) : (
              messages.map((m) => (
                <div key={m.id} className={`bubble ${m.role} fade-in`}>
                  {m.role === 'assistant' && m.traces && m.traces.length > 0 && (
                    <details className="trace">
                      <summary>
                        {m.traces.length} tool call{m.traces.length > 1 ? 's' : ''}
                      </summary>
                      {m.traces.map((t, i) => (
                        <div key={i} className={`trace-item ${t.blocked ? 'blocked' : ''}`}>
                          {traceLine(t)}
                        </div>
                      ))}
                    </details>
                  )}
                  {m.role === 'assistant' && m.traces && m.traces.length > 0 ? <div style={{ marginTop: 6 }}>{m.content || (m.streaming ? '…' : '')}</div> : m.content || (m.streaming ? <span className="spinner" /> : '')}
                </div>
              ))
            )}
            <div ref={bottomRef} />
          </div>

          {busy && (
            <div className="muted" role="status">
              <span className="spinner" /> Genie is checking your request…
            </div>
          )}

          <div>
            <div className="quick" aria-label="Quick prompts">
              {QUICK.map((q) => (
                <button key={q} type="button" onClick={() => void send(q)} disabled={busy || loading}>
                  {q}
                </button>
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
              />
              <button className="primary" type="submit" disabled={busy || loading || !input.trim()} style={{ minWidth: 84 }}>
                {busy ? <span className="spinner" /> : 'Send'}
              </button>
            </form>
            <p className="muted" style={{ margin: '6px 0 0', fontSize: 12 }}>
              Enter sends · Shift+Enter adds a line. Your profile rules always apply.
            </p>
          </div>
        </section>

        {/* -------- live state column -------- */}
        <aside className="stack" aria-label="Cart and order">
          {preview && (
            <div className="preview-card stack fade-in" aria-label="Order preview">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <h4 style={{ margin: 0 }}>Confirm your order</h4>
                <span className="badge warn">Needs your yes</span>
              </div>
              <div className="muted">{preview.restaurant_name}</div>
              <div>
                {preview.items.map((it) => (
                  <div className="line" key={it.dish_id}>
                    <span>
                      {it.quantity} × {it.name}
                    </span>
                    <span>{rupees(it.line_total_paise)}</span>
                  </div>
                ))}
                <div className="line total">
                  <span>Total</span>
                  <span>{rupees(preview.total_paise)}</span>
                </div>
                <div className="muted" style={{ marginTop: 6 }}>
                  Delivery ETA about {preview.eta_minutes} min{preview.delivery_address ? ` · ${preview.delivery_address}` : ''}
                </div>
              </div>
              {preview.warnings.map((w, i) => (
                <div key={i} className="notice">
                  {w.message}
                </div>
              ))}
              {preview.requires_high_value_ack && <div className="notice">This order is above ₹2,000. Genie will ask you a second time before placing it.</div>}
              <div className="row">
                <button type="button" className="primary" style={{ flex: 1 }} onClick={() => void send('yes')} disabled={busy}>
                  Confirm order
                </button>
                <button type="button" style={{ flex: 1 }} onClick={() => void send('no')} disabled={busy}>
                  Cancel
                </button>
              </div>
              <div className="muted" style={{ fontSize: 11.5 }}>
                Confirm sends a clear “yes” to Genie. Nothing is placed without it.
              </div>
            </div>
          )}

          <div className="card stack" aria-label="Cart">
            <div className="panel-title">
              <span>Your cart</span>
              {cart && cart.items.length > 0 && (
                <button type="button" className="ghost" onClick={clearCart} disabled={cartBusy} style={{ minHeight: 30, padding: '4px 8px', fontSize: 12 }}>
                  {cartBusy ? 'Clearing…' : 'Clear'}
                </button>
              )}
            </div>
            {!cart || cart.items.length === 0 ? (
              <div className="empty">Your cart is empty. Ask Genie to add something.</div>
            ) : (
              <>
                <div className="muted">{cart.restaurant_name}</div>
                {cart.items.map((it) => (
                  <div className="line" key={it.dish_id}>
                    <span>
                      {it.quantity} × {it.name}
                    </span>
                    <span>{rupees(it.line_total_paise)}</span>
                  </div>
                ))}
                <div className="line total">
                  <span>Total</span>
                  <span>{rupees(cart.total_paise)}</span>
                </div>
                {cart.eta_minutes != null && <div className="muted">Delivery ETA about {cart.eta_minutes} min</div>}
                {cart.warnings?.map((w, i) => (
                  <div key={i} className="notice">
                    {w.message}
                  </div>
                ))}
              </>
            )}
          </div>

          {activeOrder && (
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
              <div>
                <div style={{ fontWeight: 600 }}>{activeOrder.restaurant_name}</div>
                <div className="muted">
                  #{activeOrder.id.slice(0, 8)} · {rupees(activeOrder.total_paise)} · ETA {new Date(activeOrder.eta_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
              {activeOrder.status === 'CANCELLED' ? (
                <div className="status-steps">
                  <div className="status-step done">
                    <span className="pill-dot" /> {stepLabel('PLACED')}
                  </div>
                  <div className="status-step current">
                    <span className="pill-dot" /> {stepLabel('CANCELLED')}
                  </div>
                </div>
              ) : (
                <div className="status-steps" role="list">
                  {ORDER_STEPS.map((s, i) => {
                    const curIdx = ORDER_STEPS.indexOf(activeOrder.status);
                    return (
                      <div key={s} role="listitem" className={`status-step ${i < curIdx ? 'done' : i === curIdx ? 'current' : ''}`}>
                        <span className="pill-dot" /> {stepLabel(s)}
                      </div>
                    );
                  })}
                </div>
              )}
              {activeOrder.cancellable && (
                <button type="button" className="danger" onClick={() => void send('cancel my order')} disabled={busy}>
                  Cancel order
                </button>
              )}
            </div>
          )}

          {orders.length > 1 && (
            <div className="card stack" aria-label="Recent orders">
              <div className="panel-title">
                <span>Recent orders</span>
                <span className="muted">{orders.length}</span>
              </div>
              {orders.slice(0, 4).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className="ghost"
                  style={{ textAlign: 'left', border: '1px solid var(--border)', minHeight: 40 }}
                  onClick={() => setActiveOrder(o)}
                >
                  <div style={{ fontSize: 13, fontWeight: 600 }}>
                    {o.restaurant_name} · {rupees(o.total_paise)}
                  </div>
                  <div className="muted" style={{ fontSize: 11.5 }}>
                    {new Date(o.placed_at).toLocaleString()} · {stepLabel(o.status)}
                  </div>
                </button>
              ))}
            </div>
          )}

          <p className="muted" style={{ margin: 0, fontSize: 12 }}>
            Manage your diet and allergies on the <Link href="/profile">profile page</Link>.
          </p>
        </aside>
      </div>
    </div>
  );
}
