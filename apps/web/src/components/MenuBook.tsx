'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { DishArt } from './DishArt';
import { PriceText } from './PriceText';
import { VegMark } from './VegMark';
import { SpiceMeter } from './SpiceMeter';
import { dishConfig, variantBadge } from '../lib/dishConfig';

export interface MenuDish {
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
  lockedReason?: string;
}

interface BookProps {
  restaurantId: string;
  restaurantName: string;
  dishes: MenuDish[];
  onAdd: (dish: MenuDish) => void;
  addedIds: Set<string>;
  storageKey: string;
}

interface Spread {
  kind: 'cover' | 'contents' | 'category';
  category?: string;
  pages: MenuDish[][];
}

const PAGE_SIZE = 4;

function groupByCategory(dishes: MenuDish[]) {
  const map = new Map<string, MenuDish[]>();
  const order: string[] = [];
  for (const d of dishes) {
    const cat = dishConfig(d.name).category;
    if (!map.has(cat)) {
      map.set(cat, []);
      order.push(cat);
    }
    map.get(cat)!.push(d);
  }
  return { map, order };
}

export function MenuBook({ restaurantId, restaurantName, dishes, onAdd, addedIds, storageKey }: BookProps) {
  const { map, order } = useMemo(() => groupByCategory(dishes), [dishes]);
  const spreads = useMemo<Spread[]>(() => {
    const out: Spread[] = [{ kind: 'cover', pages: [] }, { kind: 'contents', pages: [] }];
    for (const cat of order) {
      const list = map.get(cat) ?? [];
      for (let i = 0; i < list.length; i += PAGE_SIZE * 2) {
        out.push({ kind: 'category', category: cat, pages: [list.slice(i, i + PAGE_SIZE), list.slice(i + PAGE_SIZE, i + PAGE_SIZE * 2)] });
      }
    }
    return out;
  }, [map, order]);

  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [fan, setFan] = useState(false);
  const [turning, setTurning] = useState<'next' | 'prev' | null>(null);
  const [dragX, setDragX] = useState(0);
  const [mobile, setMobile] = useState(false);
  const [mobileSide, setMobileSide] = useState(0);
  const drag = useRef<{ x: number; active: boolean }>({ x: 0, active: false });
  const bookRef = useRef<HTMLDivElement>(null);

  // remember the spread for this restaurant (returning from a dish page reopens it)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const s = JSON.parse(saved) as { open?: boolean; index?: number };
        if (typeof s.index === 'number' && s.index >= 0 && s.index < spreads.length) setIndex(s.index);
        setOpen(Boolean(s.open));
      }
    } catch { /* ignore */ }
    setHydrated(true);
  }, [storageKey]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify({ open, index }));
    } catch { /* ignore */ }
  }, [hydrated, open, index, storageKey]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 760px)');
    const on = () => setMobile(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  const turn = useCallback(
    (dir: 'next' | 'prev') => {
      if (dir === 'next' && index >= spreads.length - 1) return;
      if (dir === 'prev' && index <= 0) return;
      setTurning(dir);
      window.setTimeout(() => {
        setIndex((i) => i + (dir === 'next' ? 1 : -1));
        setMobileSide(0);
        setTurning(null);
      }, 420);
    },
    [index, spreads.length],
  );

  const jumpTo = (i: number) => {
    if (i === index) return;
    setTurning(i > index ? 'next' : 'prev');
    window.setTimeout(() => {
      setIndex(i);
      setMobileSide(0);
      setTurning(null);
    }, 420);
  };

  // keyboard: left/right turn, +/- zoom, Escape closes
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        bookRef.current?.querySelector<HTMLElement>('button, [tabindex]')?.focus();
      } else if (e.key === 'ArrowRight') turn('next');
      else if (e.key === 'ArrowLeft') turn('prev');
      else if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(2)));
      else if (e.key === '-' || e.key === '_') setZoom((z) => Math.max(0.8, +(z - 0.1).toFixed(2)));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, turn]);

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    drag.current = { x: e.clientX, active: true };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current.active) return;
    const dx = e.clientX - drag.current.x;
    setDragX(dx);
    if (Math.abs(dx) > 6) setTurning(dx < 0 ? 'next' : 'prev');
  };
  const onPointerUp = () => {
    if (!drag.current.active) return;
    const dx = dragX;
    drag.current.active = false;
    setDragX(0);
    setTurning(null);
    if (Math.abs(dx) > 60 || Math.abs(dx) > (bookRef.current?.clientWidth ?? 600) * 0.3) {
      turn(dx < 0 ? 'next' : 'prev');
    }
  };

  const spread = spreads[Math.min(index, spreads.length - 1)]!;
  const spreadLabel =
    spread.kind === 'cover' ? 'Cover' : spread.kind === 'contents' ? 'Contents' : spread.category ?? 'Menu';

  /* ---------- closed cover ---------- */
  if (!open) {
    return (
      <div className="book-wrap">
        <button
          type="button"
          className="book-cover"
          onClick={() => setOpen(true)}
          onPointerDown={(e) => { drag.current = { x: e.clientX, active: true }; }}
          onPointerUp={(e) => {
            drag.current.active = false;
            if (Math.abs(e.clientX - drag.current.x) > 20) setOpen(true);
          }}
          aria-label={`Open the menu book of ${restaurantName}`}
        >
          <span className="book-rings" aria-hidden="true"><i /><i /><i /></span>
          <span className="book-cover-kicker">The Menu</span>
          <span className="book-cover-name">{restaurantName}</span>
          <span className="book-cover-hint">Tap or drag to open</span>
        </button>
      </div>
    );
  }

  const renderDish = (d: MenuDish) => {
    const slug = dishConfig(d.name).slug;
    const badge = variantBadge(d.name);
    const locked = Boolean(d.lockedReason);
    return (
      <div key={d.id} className={`book-dish ${locked ? 'locked' : ''}`}>
        <Link
          href={`/restaurants/${restaurantId}/dishes/${slug}?dish=${d.id}`}
          className="book-dish-art"
          aria-label={locked ? `${d.name} locked` : `View ${d.name}`}
          tabIndex={locked ? -1 : 0}
        >
          <DishArt name={d.name} />
          {badge && <span className="book-badge">{badge}</span>}
        </Link>
        <div className="book-dish-info">
          <Link href={`/restaurants/${restaurantId}/dishes/${slug}?dish=${d.id}`} className="book-dish-name">{d.name}</Link>
          <div className="dish-card-meta">
            <VegMark type={d.veg_type} size={14} />
            <SpiceMeter level={d.spice_level} />
            <span>★ {d.rating.toFixed(1)}</span>
          </div>
          {locked ? (
            <div className="dish-lock-reason">🔒 {d.lockedReason}</div>
          ) : (
            <div className="row" style={{ gap: 6, marginTop: 2 }}>
              <PriceText paise={d.price_paise} />
              <button type="button" className={`btn btn-sm ${addedIds.has(d.id) ? 'btn-secondary' : 'btn-primary'}`} onClick={() => onAdd(d)}>
                {addedIds.has(d.id) ? 'Added ✓' : 'Add to cart'}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const pages = [spread.pages[0] ?? [], spread.pages[1] ?? []];
  const visiblePages = mobile ? [pages[mobileSide] ?? []] : pages;

  return (
    <div className="book-wrap" ref={bookRef}>
      <div className="book-toolbar">
        <span className="book-label" aria-live="polite">{spreadLabel} · {index + 1} / {spreads.length}</span>
        <div className="row" style={{ gap: 6 }}>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => setZoom((z) => Math.max(0.8, +(z - 0.1).toFixed(2)))} aria-label="Zoom out">−</button>
          <span className="small" style={{ fontWeight: 800 }}>{Math.round(zoom * 100)}%</span>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => setZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(2)))} aria-label="Zoom in">+</button>
          <button type="button" className={`btn btn-sm ${fan ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setFan((v) => !v)} aria-pressed={fan}>Fan</button>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => setOpen(false)} aria-label="Close menu book">Close</button>
        </div>
      </div>

      {fan ? (
        <div className="book-fan" role="list" aria-label="Spreads">
          {spreads.map((s, i) => (
            <button
              key={i}
              type="button"
              role="listitem"
              className={`book-fan-card book-fan-${s.kind}`}
              style={{ '--fan-i': i - (spreads.length - 1) / 2 } as React.CSSProperties}
              onClick={() => {
                setFan(false);
                jumpTo(i);
              }}
            >
              <span>{s.kind === 'cover' ? restaurantName : s.kind === 'contents' ? 'Contents' : s.category}</span>
            </button>
          ))}
        </div>
      ) : (
        <div
          className={`book-stage ${turning ? `turning-${turning}` : ''}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          style={{ '--zoom': zoom } as React.CSSProperties}
          role="group"
          aria-label={`Menu book spread: ${spreadLabel}`}
        >
          <span className="book-rings book-rings-open" aria-hidden="true"><i /><i /><i /></span>
          {spread.kind === 'cover' && (
            <div className="book-spread book-spread-single">
              <div className="book-page book-cover-page">
                <span className="book-cover-kicker">The Menu</span>
                <span className="book-cover-name">{restaurantName}</span>
                <span className="book-cover-hint">Turn the page →</span>
              </div>
            </div>
          )}
          {spread.kind === 'contents' && (
            <div className="book-spread">
              <div className="book-page">
                <h3>Contents</h3>
                <ol className="book-contents">
                  {order.map((cat) => {
                    const target = spreads.findIndex((s) => s.kind === 'category' && s.category === cat);
                    return (
                      <li key={cat}>
                        <button type="button" className="link" onClick={() => jumpTo(target)}>
                          {cat} <span className="muted">({map.get(cat)?.length ?? 0})</span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </div>
              <div className="book-page book-page-right">
                <h3>How to read</h3>
                <p className="small">Use the colour tabs on the right edge, drag a page, or press ← → on the keyboard.</p>
                <p className="small">Dishes that do not fit your diet or allergies stay locked and cannot be added.</p>
                <p className="small">Returning from a dish page reopens the same spread.</p>
              </div>
            </div>
          )}
          {spread.kind === 'category' && (
            <div className={`book-spread ${mobile ? 'book-spread-mobile' : ''}`}>
              {visiblePages.map((pageDishes, side) => (
                <div key={side} className="book-page" data-side={side}>
                  {side === 0 && <h3 className="book-cat-title">{spread.category}</h3>}
                  {pageDishes.length === 0 ? (
                    <p className="muted small">End of this section.</p>
                  ) : (
                    pageDishes.map(renderDish)
                  )}
                </div>
              ))}
            </div>
          )}
          {/* category tabs stick out on the right edge */}
          <div className="book-tabs" role="tablist" aria-label="Menu categories">
            {spreads.slice(2).map((s, i) => (
              <button
                key={i}
                type="button"
                role="tab"
                aria-selected={index === i + 2}
                tabIndex={index === i + 2 ? 0 : -1}
                className={`book-tab book-tab-cat-${(DISH_COLOUR[s.category ?? ''] ?? 'yellow')}`}
                style={{ top: `${18 + i * 34}px` }}
                onClick={() => jumpTo(i + 2)}
                title={s.category}
              >
                {(s.category ?? '').split(' ')[0]}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="book-nav">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => turn('prev')} disabled={index <= 0}>← Previous</button>
        {mobile && spread.kind === 'category' && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMobileSide((s) => (s === 0 ? 1 : 0))}>
            Next page →
          </button>
        )}
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => turn('next')} disabled={index >= spreads.length - 1}>Next →</button>
      </div>
    </div>
  );
}

const DISH_COLOUR: Record<string, string> = {
  'Breakfast & South Indian': 'yellow',
  'Biryani & Rice': 'red',
  Chinese: 'red',
  'Curries & Mains': 'violet',
  Seafood: 'violet',
  'Plates & Thali': 'yellow',
  'Street Food': 'red',
  Healthy: 'paper',
  Desserts: 'violet',
};

export function safeOnlyLabel(n: number) {
  return n === 1 ? '1 dish hidden for your diet or allergies' : `${n} dishes hidden for your diet or allergies`;
}
