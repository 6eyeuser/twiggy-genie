'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { checkDish } from '@twiggy/core';
import { DishArt } from '../../../../../components/DishArt';
import { Genie } from '../../../../../components/Genie';
import { VegMark } from '../../../../../components/VegMark';
import { SpiceMeter } from '../../../../../components/SpiceMeter';
import { PriceText } from '../../../../../components/PriceText';
import type { DishCardData } from '../../../../../components/MealCards';
import { QuantityStepper, ToastHost, useToasts, Modal } from '../../../../../components/Kit';
import { EmptyState, ErrorState } from '../../../../../components/EmptyState';
import { Skeleton } from '../../../../../components/Skeleton';
import { baseDishName, dishConfig, dishSlug, stageColour, variantBadge, type BaseDishConfig } from '../../../../../lib/dishConfig';
import { addToCartApi, replaceCartAndAdd, type CartView } from '../../../../../lib/cart-client';

interface DishRow extends DishCardData {
  id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price_paise: number;
  price: number;
  prep_minutes: number;
  rating: number;
}

const STEPS = ['The dish', 'Where it fits', 'How it is built', 'How to enjoy it', 'Good to know'];

function buildStory(name: string, cfg: BaseDishConfig, d: DishRow, restaurantName: string, city: string): Array<{ title: string; body: string }> {
  const base = baseDishName(name);
  const badge = variantBadge(name);
  const variantLine = badge ? `This is the ${badge.toLowerCase()} version on the menu.` : '';
  const spice = d.spice_level <= 1 ? 'mild' : d.spice_level <= 3 ? 'medium' : 'hot';
  const art: Record<string, string> = {
    'pan-sizzle': 'Batter spreads on a hot pan, the fold lands and the sides slide in.',
    steamer: 'The lid lifts, the pieces settle and the pour rounds it off.',
    'bowl-build': 'The base goes in first, then the toppings, then the steam rises.',
    'handi-build': 'Rice layers in, the filling follows, the lid closes and steam escapes.',
    'wok-toss': 'The wok tosses the base over a burst of flame.',
    'kadai-pour': 'Pieces land in the kadai, the gravy pours over and the garnish tops it.',
    'sizzling-pan': 'The pan sizzles, the pieces cook and steam lifts off.',
    'stacked-plate': 'The plate sets down, then each bowl and bread lands in place.',
    'stacked-roll': 'The layers stack up and the soft wrap closes around them.',
    'chaat-toss': 'The base, toppings and a drizzle go into the bowl for a quick toss.',
    'salad-toss': 'Greens go in, the toppings follow and the bowl gets a final toss.',
    drizzle: 'The dish sits ready and the drizzle finishes it.',
    'snap-stack': 'The pieces snap into place and stack up.',
  };
  return [
    { title: `${base}${badge ? ` (${badge})` : ''}`, body: `${cfg.line} ${variantLine}`.trim() },
    { title: 'Where it fits', body: `${base} is a ${cfg.category.toLowerCase()} dish served by ${restaurantName} in ${city}. It is ${spice} on the spice scale and takes about ${d.prep_minutes} minutes to prepare.` },
    { title: 'How it is built', body: art[cfg.animation] ?? cfg.line },
    { title: 'How to enjoy it', body: `Rated ${d.rating.toFixed(1)} by diners. Eat it while it is hot — the preview shows an ETA for delivery to your address.` },
    { title: 'Good to know', body: `Every dish is checked against your diet and allergies before it can be added to the cart. ${d.jain_friendly ? 'This dish is marked Jain-friendly.' : 'This dish is not marked Jain-friendly.'}` },
  ];
}

export function DishClient({ restaurantId, dishSlugParam }: { restaurantId: string; dishSlugParam: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const dishId = search.get('dish');
  const [restaurantName, setRestaurantName] = useState('');
  const [city, setCity] = useState('');
  const [dishes, setDishes] = useState<DishRow[]>([]);
  const [profile, setProfile] = useState<{ diet: string; allergens: string[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [step, setStep] = useState(0);
  const [skip, setSkip] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [cart, setCart] = useState<CartView | null>(null);
  const [pendingReplace, setPendingReplace] = useState(false);
  const [added, setAdded] = useState(false);
  const [busy, setBusy] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const spacerRef = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  const { toasts, push } = useToasts();

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [menuRes, meRes, cartRes] = await Promise.all([
          fetch(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu?include_unsafe=true&page_size=100`),
          fetch('/api/me'),
          fetch('/api/cart').catch(() => null),
        ]);
        if (menuRes.status === 401) {
          router.push('/login');
          return;
        }
        const menu = await menuRes.json().catch(() => ({}));
        const me = meRes.ok ? await meRes.json() : null;
        if (!alive) return;
        if (!menuRes.ok) {
          setError(menu?.error?.message || 'Could not load the dish.');
          return;
        }
        setRestaurantName(menu.restaurant?.name ?? '');
        setCity(menu.restaurant?.city ?? '');
        setProfile(me ? { diet: me.profile.diet, allergens: me.profile.allergens ?? [] } : null);
        if (cartRes?.ok) {
          const c = await cartRes.json().catch(() => null);
          if (alive) setCart(c?.cart ?? null);
        }
        setDishes((menu.dishes ?? []) as DishRow[]);
      } catch {
        if (alive) setError('Cannot reach the server. Try again.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [restaurantId, router]);

  const dish = useMemo(() => {
    // URLs use the dish id (/dishes/D0004); older links use the dish slug or ?dish=id.
    if (dishId) return dishes.find((d) => d.id === dishId) ?? null;
    return (
      dishes.find((d) => d.id === dishSlugParam) ??
      dishes.find((d) => dishSlug(d.name) === dishSlugParam) ??
      null
    );
  }, [dishes, dishId, dishSlugParam]);

  // variants: same base name in this restaurant
  const variants = useMemo(() => {
    if (!dish) return [];
    const base = baseDishName(dish.name);
    return dishes.filter((d) => baseDishName(d.name) === base);
  }, [dishes, dish]);

  const safety = useMemo(() => {
    if (!dish) return null;
    return checkDish(
      { vegType: dish.veg_type, jainFriendly: dish.jain_friendly, allergens: dish.allergens },
      profile ?? { diet: 'nonveg', excludeAllergens: [] },
    );
  }, [dish, profile]);

  const locked = safety ? !safety.allowed : false;
  const cfg = dish ? dishConfig(dish.name) : null;
  const story = dish && cfg ? buildStory(dish.name, cfg, dish, restaurantName, city) : [];
  const shown = skip || reduced ? STEPS.length : step + 1;

  // scroll progress builds the dish stage: parts appear one by one per step
  useEffect(() => {
    if (reduced || skip || !dish) return;
    const onScroll = () => {
      if (raf.current) return;
      raf.current = requestAnimationFrame(() => {
        raf.current = 0;
        const sp = spacerRef.current;
        if (!sp) return;
        const rect = sp.getBoundingClientRect();
        const total = rect.height - window.innerHeight;
        if (total <= 0) return;
        const p = Math.min(1, Math.max(0, -rect.top / total));
        setStep(Math.min(STEPS.length - 1, Math.floor(p * STEPS.length)));
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf.current) cancelAnimationFrame(raf.current);
    };
  }, [reduced, skip, dish]);

  const skipStory = () => {
    setSkip(true);
    setStep(STEPS.length - 1);
  };

  const add = async (thenGo: boolean) => {
    if (!dish || !cfg) return;
    if (locked) {
      push(`🔒 ${safety?.reasons[0]?.message ?? 'This dish does not fit your diet or allergies.'}`, 'danger');
      return;
    }
    setBusy(true);
    const res = await addToCartApi(dish.id, qty, 'add');
    setBusy(false);
    if (res.ok && res.cart) {
      setCart(res.cart);
      setAdded(true);
      router.refresh();
      if (thenGo) {
        router.push('/cart');
        return;
      }
      push(`Added ${qty} × ${dish.name}`);
      setTimeout(() => setAdded(false), 1800);
      return;
    }
    if (res.error?.code === 'CART_CONFLICT') {
      setPendingReplace(true);
      return;
    }
    push(res.error?.message || 'Could not add the dish.', 'danger');
  };

  const confirmReplace = async () => {
    if (!dish) return;
    setPendingReplace(false);
    setBusy(true);
    const res = await replaceCartAndAdd(dish.id, qty);
    setBusy(false);
    if (res.ok && res.cart) {
      setCart(res.cart);
      setAdded(true);
      push('Cart replaced.');
      router.refresh();
    } else {
      push(res.error?.message || 'Could not replace the cart.', 'danger');
    }
  };

  if (loading) {
    return (
      <div className="container page">
        <div className="dish-page">
          <Skeleton height={480} />
          <Skeleton height={360} />
        </div>
      </div>
    );
  }
  if (error) {
    return (
      <div className="container page">
        <ErrorState message={error} onRetry={() => router.refresh()} />
      </div>
    );
  }
  if (!dish || !cfg) {
    return (
      <div className="container page">
        <EmptyState
          pose="sorry"
          title="Dish not found"
          description="This dish is not on the menu of this restaurant right now."
          action={<Link href={`/restaurants/${restaurantId}`} className="btn btn-primary">Back to the menu</Link>}
        />
      </div>
    );
  }

  const related = dishes
    .filter((d) => d.id !== dish.id && dishConfig(d.name).category === cfg.category)
    .slice(0, 4);
  const relatedSafe = related.map((d) => ({
    ...d,
    lockedReason: checkDish({ vegType: d.veg_type, jainFriendly: d.jain_friendly, allergens: d.allergens }, profile ?? { diet: 'nonveg', excludeAllergens: [] }).allowed
      ? undefined
      : 'Does not fit your diet or allergies.',
  }));
  const cartCount = cart?.item_count ?? 0;

  return (
    <>
      <div className="container">
        <div className="row" style={{ gap: 8, padding: '14px 0 0' }}>
          <Link href={`/restaurants/${restaurantId}`} className="small" style={{ fontWeight: 800 }}>← {restaurantName || 'Menu'}</Link>
          <span className="small muted">/ {dish.name}</span>
        </div>
        <div className="dish-page">
          {/* LEFT 60%: story, sticky and scroll-built */}
          <section className="story-col" aria-label={`Story of ${dish.name}`}>
            <div className="story-inner">
              <div className="story-stage" style={{ background: stageColour(cfg.stage), color: cfg.stage === 'red' || cfg.stage === 'violet' ? 'var(--white)' : 'var(--ink)' }} ref={stageRef}>
                {!skip && !reduced && (
                  <button type="button" className="btn btn-sm btn-secondary story-skip" onClick={skipStory}>
                    Skip story →
                  </button>
                )}
                <div className="story-label">{STEPS[Math.min(step, STEPS.length - 1)]}</div>
                <div className="story-scene">
                  <DishArt name={dish.name} />
                  <div className="story-parts" aria-hidden="true">
                    {cfg.parts.map((p, i) => (
                      <span
                        key={p}
                        className={`story-part ${shown > i ? 'shown' : ''}`}
                        style={{
                          left: `${18 + (i * 64) % 60}%`,
                          top: `${14 + ((i * 37) % 60)}%`,
                          transform: `rotate(${i * 12 - 12}deg) scale(${shown > i ? 1 : 0.6})`,
                        }}
                      >
                        <svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true">
                          <circle cx="23" cy="23" r="16" fill={cfg.accent} stroke="#080808" strokeWidth="3" />
                          <circle cx="18" cy="19" r="4" fill="#FFF6E5" opacity="0.8" />
                        </svg>
                      </span>
                    ))}
                    <span className={`story-steam ${shown >= 3 ? 'shown' : ''}`}>~ ~ ~</span>
                  </div>
                </div>
                <div className="story-step-note">
                  Step {Math.min(step + 1, STEPS.length)} / {STEPS.length}
                </div>
                <div className="story-progress" aria-hidden="true">
                  <span style={{ width: `${(shown / STEPS.length) * 100}%` }} />
                </div>
              </div>
              <div className="stack" style={{ padding: '20px 24px 24px' }}>
                <div>
                  <div className="eyebrow">Representative illustration</div>
                  <h1 className="buy-title" style={{ fontSize: 'var(--ts-4)', marginTop: 4 }}>{story[0]?.title ?? dish.name}</h1>
                  <p style={{ margin: '8px 0 0' }}>{story[0]?.body}</p>
                </div>
                <div className="stack-sm">
                  {story.slice(1).map((s, i) => (
                    <div key={s.title} className={`story-beat ${shown >= i + 1 ? 'shown' : ''}`}>
                      <h2 style={{ fontSize: 'var(--ts-2)', margin: '10px 0 4px' }}>{s.title}</h2>
                      <p className="small" style={{ margin: 0, color: '#3a322b' }}>{s.body}</p>
                    </div>
                  ))}
                </div>
                {!skip && !reduced && shown < STEPS.length && (
                  <div className="row">
                    <span className="small muted">Scroll to build the dish</span>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={skipStory}>Show the full story</button>
                  </div>
                )}
              </div>
            </div>
            <div ref={spacerRef} className="story-spacer" aria-hidden="true" />
          </section>

          {/* RIGHT 40%: sticky buy panel */}
          <aside className="buy-panel" aria-label="Buy this dish">
            <div className="buy-card">
              <div className="row" style={{ gap: 10 }}>
                <VegMark type={dish.veg_type} size={20} />
                <SpiceMeter level={dish.spice_level} showLabel />
                <span className="small" style={{ fontWeight: 800 }}>★ {dish.rating.toFixed(1)}</span>
              </div>
              <div>
                <h2 className="buy-title" style={{ margin: 0 }}>{dish.name}</h2>
                <div className="small muted" style={{ marginTop: 4 }}>
                  {restaurantName} · {city} · ⏱ {dish.prep_minutes} min
                </div>
              </div>
              <div className="buy-price"><PriceText paise={dish.price_paise} /></div>

              {variants.length > 1 && (
                <div className="field" style={{ margin: 0 }}>
                  <label>Variant</label>
                  <div className="variant-row" role="group" aria-label="Variant">
                    {variants.map((v) => {
                      const label = variantBadge(v.name) ?? 'Regular';
                      const active = v.id === dish.id;
                      const vSafety = checkDish({ vegType: v.veg_type, jainFriendly: v.jain_friendly, allergens: v.allergens }, profile ?? { diet: 'nonveg', excludeAllergens: [] });
                      return (
                        <button
                          key={v.id}
                          type="button"
                          className={`chip ${active ? 'chip-on' : ''}`}
                          aria-pressed={active}
                          disabled={!vSafety.allowed}
                          title={vSafety.allowed ? `${label} — ₹${v.price}` : vSafety.reasons[0]?.message ?? 'Not safe for you'}
                          onClick={() => router.replace(`/restaurants/${restaurantId}/dishes/${v.id}?dish=${v.id}`, { scroll: false })}
                        >
                          {label} · ₹{v.price}{!vSafety.allowed ? ' 🔒' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {locked ? (
                <div className="dish-lock-reason" role="note" style={{ fontSize: 'var(--ts-1)' }}>
                  🔒 {safety?.reasons[0]?.message ?? 'This dish does not fit your diet or allergies.'}
                  <div className="small" style={{ marginTop: 4, fontWeight: 600 }}>It cannot be added to your cart.</div>
                </div>
              ) : (
                <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
                  <QuantityStepper value={qty} onChange={setQty} min={1} max={20} label="Quantity" />
                  <span className="small" style={{ fontWeight: 800 }}>Total ₹{(dish.price * qty).toFixed(0)}</span>
                </div>
              )}

              {!locked && (
                <div className="stack-sm desktop-add">
                  <button type="button" className={`btn btn-primary btn-block btn-lg ${added ? 'btn-secondary' : ''}`} disabled={busy} onClick={() => void add(false)}>
                    {busy ? 'Adding…' : added ? 'Added to cart ✓' : 'Add to cart'}
                  </button>
                  <button type="button" className="btn btn-secondary btn-block" disabled={busy} onClick={() => void add(true)}>
                    Order now →
                  </button>
                </div>
              )}

              <div className="small" style={{ color: '#4a4038' }}>
                Allergens declared: {dish.allergens.length ? dish.allergens.join(', ').replace(/_/g, ' ') : 'none'}.
                {dish.jain_friendly ? ' Jain-friendly.' : ''}
              </div>
              {cartCount > 0 && (
                <Link href="/cart" className="small" style={{ fontWeight: 800 }}>
                  🛒 {cartCount} item{cartCount === 1 ? '' : 's'} in cart · {cart?.restaurant_name ?? 'view cart'} →
                </Link>
              )}
            </div>

            {relatedSafe.length > 0 && (
              <div className="buy-card" style={{ position: 'static' }}>
                <div className="row-between">
                  <h3 style={{ fontSize: 'var(--ts-2)', margin: 0 }}>More {cfg.category}</h3>
                  <Genie pose="thinking" size={36} />
                </div>
                <div className="related-grid">
                  {relatedSafe.map((d) => (
                    <div key={d.id} className="row" style={{ gap: 10, alignItems: 'center' }}>
                      <div style={{ width: 44, height: 44, flex: '0 0 44px', display: 'grid', placeItems: 'center', background: 'var(--yellow)', border: '2px solid var(--ink)', borderRadius: 10, padding: 3 }}>
                        <DishArt name={d.name} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <Link href={`/restaurants/${restaurantId}/dishes/${dishSlug(d.name)}?dish=${d.id}`} className="small" style={{ fontWeight: 900, display: 'block' }}>
                          {d.name}
                        </Link>
                        <span className="small">{d.lockedReason ? '🔒 Locked for you' : `₹${d.price}`}</span>
                      </div>
                      {!d.lockedReason ? (
                        <VegMark type={d.veg_type} size={16} />
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>

      {!locked && (
        <div className="mobile-add-bar">
          <div>
            <div style={{ fontWeight: 900, fontSize: 'var(--ts-2)' }}>₹{dish.price * qty}</div>
            <div className="small">{qty} × {dish.name.length > 18 ? `${dish.name.slice(0, 17)}…` : dish.name}</div>
          </div>
          <button type="button" className={`btn btn-primary ${added ? 'btn-secondary' : ''}`} disabled={busy} onClick={() => void add(false)}>
            {busy ? 'Adding…' : added ? 'Added ✓' : 'Add to cart'}
          </button>
        </div>
      )}

      <Modal open={pendingReplace} title="Replace cart?" onClose={() => setPendingReplace(false)}>
        <p style={{ marginTop: 0 }}>
          Your cart has items from <strong>{cart?.restaurant_name ?? 'another restaurant'}</strong>. One restaurant per cart. Replace it and add <strong>{qty} × {dish.name}</strong>?
        </p>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn btn-ghost" onClick={() => setPendingReplace(false)}>Keep old cart</button>
          <button type="button" className="btn btn-primary" onClick={() => void confirmReplace()}>Replace cart</button>
        </div>
      </Modal>
      <ToastHost toasts={toasts} />
    </>
  );
}
