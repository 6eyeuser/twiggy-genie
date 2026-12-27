'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { checkDish } from '@twiggy/core';
import { Genie } from '../../../components/Genie';
import { DishArt } from '../../../components/DishArt';
import { PriceText } from '../../../components/PriceText';
import { VegMark } from '../../../components/VegMark';
import { SpiceMeter } from '../../../components/SpiceMeter';
import { MenuBook, safeOnlyLabel, type MenuDish } from '../../../components/MenuBook';
import { MenuScroll } from '../../../components/MenuScroll';
import { Modal, ToastHost, useToasts } from '../../../components/Kit';
import { EmptyState, ErrorState } from '../../../components/EmptyState';
import { Skeleton } from '../../../components/Skeleton';
import { rupees } from '../../../lib/types';
import { addToCartApi, replaceCartAndAdd, type CartView } from '../../../lib/cart-client';
import { createGroupOrder } from '../../../lib/group-client';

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

type View = 'grid' | 'book' | 'scroll';

export function RestaurantClient({ id }: { id: string }) {
  const router = useRouter();
  const [restaurant, setRestaurant] = useState<RestaurantInfo | null>(null);
  const [dishes, setDishes] = useState<MenuDish[]>([]);
  const [hiddenCount, setHiddenCount] = useState(0);
  const [profile, setProfile] = useState<{ diet: string; allergens: string[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [safeOnly, setSafeOnly] = useState(true);
  const [view, setView] = useState<View>('grid');
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());
  const [cart, setCart] = useState<CartView | null>(null);
  const [pendingReplace, setPendingReplace] = useState<{ dish: MenuDish } | null>(null);
  const [startingGroup, setStartingGroup] = useState(false);
  const [groupLink, setGroupLink] = useState<string | null>(null);
  const { toasts, push } = useToasts();
  const storageKey = `tg_book_${id}`;
  // Always open in the grid; ignore any remembered view (Part 4).
  const [viewReady] = useState(true);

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

  const startGroupOrder = async () => {
    setStartingGroup(true);
    const result = await createGroupOrder(id);
    setStartingGroup(false);
    if (!result.ok) {
      push(result.error || 'Could not start a group order.', 'danger');
      return;
    }
    setGroupLink(result.link ?? `/group/${result.code}`);
    push(`Group order ${result.code} started — link copied`);
  };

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
          <div className="row" style={{ gap: 8 }}>
            {view !== 'book' && (
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => setView('book')}>Try book view</button>
            )}
            {view !== 'scroll' && (
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => setView('scroll')}>Try scroll view</button>
            )}
            {view !== 'grid' && (
              <button type="button" className="btn btn-sm btn-primary" onClick={() => setView('grid')}>Back to grid</button>
            )}
            <button type="button" className="btn btn-sm btn-secondary" disabled={startingGroup} onClick={() => void startGroupOrder()}>
              {startingGroup ? 'Starting…' : 'Start Group Order'}
            </button>
          </div>
        </div>
        {groupLink && (
          <div className="container group-link-bar" role="status">
            <span className="small" style={{ fontWeight: 800 }}>Group order link copied:</span>{' '}
            <Link href={groupLink} className="small">{groupLink}</Link>
          </div>
        )}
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
      ) : view === 'grid' ? (
        <div className="container page">
          <div className="grid-3">
            {visibleDishes.map((d) => {
              const locked = Boolean(d.lockedReason);
              return (
                <article key={d.id} className={`dish-card ${locked ? 'locked' : ''}`}>
                  <Link href={`/restaurants/${id}/dishes/${d.id}`} className="dish-card-art" aria-label={locked ? `${d.name} locked` : `View ${d.name}`}> 
                    <DishArt name={d.name} />
                  </Link>
                  <div className="dish-card-body">
                    <div className="dish-card-name">{d.name}</div>
                    <div className="dish-card-meta">
                      <VegMark type={d.veg_type} size={16} />
                      <SpiceMeter level={d.spice_level} showLabel />
                      <span>★ {d.rating.toFixed(1)}</span>
                      <span>⏱ {d.prep_minutes} min</span>
                    </div>
                    <div className="small muted">Allergens: {d.allergens.length ? d.allergens.join(', ').replace(/_/g, ' ') : 'none'}</div>
                    {locked ? (
                      <div className="dish-lock-reason">🔒 {d.lockedReason}</div>
                    ) : null}
                  </div>
                  <div className="dish-card-actions">
                    <PriceText paise={d.price_paise} />
                    {!locked && (
                      <button type="button" className={`btn btn-sm ${addedIds.has(d.id) ? 'btn-secondary' : 'btn-primary'}`} onClick={() => void add(d)}>
                        {addedIds.has(d.id) ? 'Added ✓' : 'Add'}
                      </button>
                    )}
                    <Link href={`/restaurants/${id}/dishes/${d.id}`} className="btn btn-ghost btn-sm">View</Link>
                  </div>
                </article>
              );
            })}
          </div>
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
