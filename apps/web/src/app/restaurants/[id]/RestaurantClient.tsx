'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { checkDish } from '@twiggy/core';
import { Genie } from '../../../components/Genie';
import { MenuBook, safeOnlyLabel, type MenuDish } from '../../../components/MenuBook';
import { MenuScroll } from '../../../components/MenuScroll';
import { Modal, ToastHost, useToasts } from '../../../components/Kit';
import { EmptyState, ErrorState } from '../../../components/EmptyState';
import { Skeleton } from '../../../components/Skeleton';
import { rupees } from '../../../lib/types';
import { addToCartApi, replaceCartAndAdd, type CartView } from '../../../lib/cart-client';

interface RestaurantInfo {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  rating: number;
  eta_minutes: number;
  open_now: boolean;
  open_hours: string;
  price_band: number;
}

type View = 'book' | 'scroll';

export function RestaurantClient({ id }: { id: string }) {
  const router = useRouter();
  const [restaurant, setRestaurant] = useState<RestaurantInfo | null>(null);
  const [dishes, setDishes] = useState<MenuDish[]>([]);
  const [hiddenCount, setHiddenCount] = useState(0);
  const [profile, setProfile] = useState<{ diet: string; allergens: string[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [safeOnly, setSafeOnly] = useState(true);
  const [view, setView] = useState<View>('book');
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());
  const [cart, setCart] = useState<CartView | null>(null);
  const [pendingReplace, setPendingReplace] = useState<{ dish: MenuDish } | null>(null);
  const [viewReady, setViewReady] = useState(false);
  const { toasts, push } = useToasts();
  const storageKey = `tg_book_${id}`;

  // view preference persists
  useEffect(() => {
    try {
      const v = localStorage.getItem('tg_menu_view');
      if (v === 'book' || v === 'scroll') setView(v);
    } catch { /* ignore */ }
    setViewReady(true);
  }, []);

  useEffect(() => {
    if (viewReady) {
      try {
        localStorage.setItem('tg_menu_view', view);
      } catch { /* ignore */ }
    }
  }, [view, viewReady]);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [menuRes, meRes, cartRes] = await Promise.all([
          fetch(`/api/restaurants/${encodeURIComponent(id)}/menu?include_unsafe=true&page_size=100`),
          fetch('/api/me'),
          fetch('/api/cart').catch(() => null),
        ]);
        if (menuRes.status === 401) {
          router.push('/login');
          return;
        }
        const menu = await menuRes.json().catch(() => ({}));
        if (!alive) return;
        if (!menuRes.ok) {
          setError(menu?.error?.message || 'Could not load the menu.');
          return;
        }
        const me = meRes.ok ? await meRes.json() : null;
        if (cartRes?.ok) {
          const c = await cartRes.json();
          if (alive) setCart(c?.cart ?? null);
        }
        if (!alive) return;
        setProfile(me ? { diet: me.profile.diet, allergens: me.profile.allergens ?? [] } : null);
        setRestaurant(menu.restaurant ?? null);
        setHiddenCount(menu.hidden_count ?? 0);
        // recompute safety client-side with the same core check as the server
        const prof = me ? { diet: me.profile.diet, excludeAllergens: me.profile.allergens ?? [] } : { diet: 'nonveg', excludeAllergens: [] };
        const marked: MenuDish[] = (menu.dishes ?? []).map((d: any) => {
          const res = checkDish({ vegType: d.veg_type, jainFriendly: d.jain_friendly, allergens: d.allergens }, prof);
          return {
            ...d,
            lockedReason: res.allowed ? undefined : res.reasons[0]?.message ?? 'Does not fit your diet or allergies.',
          };
        });
        setDishes(marked);
      } catch {
        if (alive) setError('Cannot reach the server. Try again.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, router]);

  const visibleDishes = useMemo(() => (safeOnly ? dishes.filter((d) => !d.lockedReason) : dishes), [dishes, safeOnly]);
  const hiddenSafe = dishes.length - visibleDishes.length;

  const markAdded = (ids: string[]) => {
    setAddedIds((prev) => {
      const next = new Set(prev);
      ids.forEach((x) => next.add(x));
      return next;
    });
  };

  const add = useCallback(
    async (d: MenuDish, qty = 1) => {
      if (d.lockedReason) {
        push(`🔒 ${d.lockedReason}`, 'danger');
        return;
      }
      const res = await addToCartApi(d.id, qty, 'add');
      if (res.ok && res.cart) {
        setCart(res.cart);
        markAdded([d.id]);
        push(`Added ${qty > 1 ? `${qty} × ` : ''}${d.name} to cart`);
        router.refresh();
        return;
      }
      if (res.error?.code === 'CART_CONFLICT') {
        setPendingReplace({ dish: d });
        return;
      }
      push(res.error?.message || 'Could not add that dish.', 'danger');
    },
    [push, router],
  );

  const confirmReplace = async () => {
    if (!pendingReplace) return;
    const d = pendingReplace.dish;
    setPendingReplace(null);
    const res = await replaceCartAndAdd(d.id, 1);
    if (res.ok && res.cart) {
      setCart(res.cart);
      setAddedIds(new Set([d.id]));
      push(`Cart replaced. Added ${d.name}.`);
      router.refresh();
    } else {
      push(res.error?.message || 'Could not replace the cart.', 'danger');
    }
  };

  if (loading) {
    return (
      <div className="container page">
        <Skeleton width="55%" height={48} />
        <div style={{ height: 16 }} />
        <Skeleton width="80%" height={20} />
        <div style={{ height: 32 }} />
        <div className="grid-2">
          <Skeleton height={320} />
          <Skeleton height={320} />
        </div>
      </div>
    );
  }

  if (error || !restaurant) {
    return (
      <div className="container page">
        <ErrorState message={error ?? 'Restaurant not found.'} onRetry={() => router.refresh()} />
        <div style={{ textAlign: 'center', marginTop: 16 }}>
          <Link href="/discover" className="btn btn-secondary">Back to Discover</Link>
        </div>
      </div>
    );
  }

  const safeTotal = dishes.length - hiddenCount;
  const count = cart?.item_count ?? 0;

  return (
    <>
      <section className="rest-banner">
        <div className="container rest-banner-inner">
          <div>
            <div className="row" style={{ gap: 8, marginBottom: 8 }}>
              <Link href="/discover" className="small" style={{ fontWeight: 800 }}>← Discover</Link>
              <span className="small muted">/ {restaurant.city}</span>
            </div>
            <h1 className="rest-title">{restaurant.name}</h1>
            <div className="facts-row">
              <span className="fact-pill">{restaurant.open_now ? '🟢 Open now' : '🔴 Closed now'}</span>
              <span className="fact-pill">★ {restaurant.rating.toFixed(1)}</span>
              <span className="fact-pill">⏱ {restaurant.eta_minutes} min</span>
              <span className="fact-pill">{restaurant.price_band <= 1 ? '₹' : restaurant.price_band === 2 ? '₹₹' : '₹₹₹'}</span>
              <span className="fact-pill">{restaurant.open_hours.replace('-', '–')} IST</span>
              <span className="fact-pill">{restaurant.cuisine}</span>
            </div>
            <p className="rest-desc">{restaurant.description}</p>
          </div>
          <div style={{ border: 'var(--bw)', borderRadius: 'var(--radius-card)', background: 'var(--yellow)', padding: 24, boxShadow: 'var(--shadow-card)', display: 'flex', gap: 16, alignItems: 'center' }}>
            <Genie pose={restaurant.open_now ? 'happy' : 'sorry'} size={96} />
            <div>
              <div style={{ fontWeight: 900, fontSize: 'var(--ts-2)' }}>
                {profile ? `${safeTotal} of ${dishes.length} dishes fit ${profile.diet}${profile.allergens.length ? ` and your ${profile.allergens.length} allergen${profile.allergens.length === 1 ? '' : 's'}` : ''}.` : 'Log in to check dishes against your diet.'}
              </div>
              <div className="small" style={{ marginTop: 6 }}>
                {restaurant.open_now ? 'Order now — we check every dish again before payment.' : `Closed. Opens at ${restaurant.open_hours.split('-')[0]} IST.`}
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="rest-toolbar">
        <div className="container rest-toolbar-inner">
          <div className="row" style={{ gap: 10 }}>
            <button
              type="button"
              role="switch"
              aria-checked={safeOnly}
              className={`chip ${safeOnly ? 'chip-on chip-yellow' : ''}`}
              onClick={() => setSafeOnly((v) => !v)}
            >
              {safeOnly ? '🛡 Safe only: ON' : 'Safe only: OFF'}
            </button>
            <span className="small" style={{ fontWeight: 800 }} aria-live="polite">
              {safeOnly && hiddenSafe > 0 ? safeOnlyLabel(hiddenSafe) : safeOnly ? 'No dishes hidden' : `${hiddenCount} unsafe dish${hiddenCount === 1 ? '' : 'es'} visible and locked`}
            </span>
          </div>
          <div className="view-switch" role="group" aria-label="Menu view">
            <button type="button" aria-pressed={view === 'book'} onClick={() => setView('book')}>📖 Book</button>
            <button type="button" aria-pressed={view === 'scroll'} onClick={() => setView('scroll')}>📜 Scroll</button>
          </div>
        </div>
      </div>

      {visibleDishes.length === 0 ? (
        <div className="container page">
          <EmptyState
            pose="sorry"
            title={safeOnly ? 'Nothing safe to show' : 'No dishes on this menu'}
            description={safeOnly ? 'Every dish here conflicts with your diet or allergies. Turn off Safe only to see why each dish is locked.' : 'This restaurant has no dishes right now.'}
            action={
              safeOnly ? (
                <button type="button" className="btn btn-primary" onClick={() => setSafeOnly(false)}>Show locked dishes</button>
              ) : (
                <Link href="/discover" className="btn btn-primary">Find another restaurant</Link>
              )
            }
          />
        </div>
      ) : view === 'book' ? (
        <div className="container">
          <MenuBook
            restaurantId={id}
            restaurantName={restaurant.name}
            dishes={visibleDishes}
            onAdd={add}
            addedIds={addedIds}
            storageKey={storageKey}
          />
        </div>
      ) : (
        <MenuScroll restaurantId={id} dishes={visibleDishes} onAdd={add} addedIds={addedIds} categoryJump={new Map()} />
      )}

      {count > 0 && (
        <div className="floating-cart" role="region" aria-label="Cart summary">
          <span>🛒 {count} item{count === 1 ? '' : 's'} · {rupees(cart?.total_paise ?? 0)}</span>
          <Link href="/cart" className="btn btn-sm btn-primary">View cart →</Link>
        </div>
      )}

      <Modal open={Boolean(pendingReplace)} title="Replace cart?" onClose={() => setPendingReplace(null)}>
        <p style={{ marginTop: 0 }}>
          Your cart has items from <strong>{cart?.restaurant_name ?? 'another restaurant'}</strong>. One restaurant per cart.
          <br />
          Replace the cart and add <strong>{pendingReplace?.dish.name}</strong>?
        </p>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn btn-ghost" onClick={() => setPendingReplace(null)}>Keep old cart</button>
          <button type="button" className="btn btn-primary" onClick={() => void confirmReplace()}>Replace cart</button>
        </div>
      </Modal>
      <ToastHost toasts={toasts} />
    </>
  );
}
