'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { DishArt } from './DishArt';
import { PriceText } from './PriceText';
import { VegMark } from './VegMark';
import { SpiceMeter } from './SpiceMeter';
import { dishConfig, variantBadge } from '../lib/dishConfig';
import type { MenuDish } from './MenuBook';

interface ScrollProps {
  restaurantId: string;
  dishes: MenuDish[];
  onAdd: (dish: MenuDish) => void;
  addedIds: Set<string>;
  categoryJump: Map<string, string>;
}

export function MenuScroll({ restaurantId, dishes, onAdd, addedIds }: ScrollProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);
  const [index, setIndex] = useState(0);
  const [width, setWidth] = useState(0);
  const [mobile, setMobile] = useState(false);
  const [reduced, setReduced] = useState(false);
  const raf = useRef(0);

  useEffect(() => {
    const mqM = window.matchMedia('(max-width: 760px)');
    const mqR = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      setMobile(mqM.matches);
      setReduced(mqR.matches);
      setWidth(stageRef.current?.clientWidth ?? window.innerWidth);
    };
    update();
    mqM.addEventListener('change', update);
    mqR.addEventListener('change', update);
    window.addEventListener('resize', update);
    return () => {
      mqM.removeEventListener('change', update);
      mqR.removeEventListener('change', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  // vertical scroll drives horizontal position; never overrides native wheel/touch scrolling
  useEffect(() => {
    if (mobile || reduced) return;
    const onScroll = () => {
      if (raf.current) return;
      raf.current = window.requestAnimationFrame(() => {
        raf.current = 0;
        const wrap = wrapRef.current;
        if (!wrap) return;
        const rect = wrap.getBoundingClientRect();
        const total = wrap.offsetHeight - window.innerHeight;
        if (total <= 0) return;
        const p = Math.min(1, Math.max(0, -rect.top / total));
        setProgress(p);
        setIndex(Math.min(dishes.length - 1, Math.round(p * (dishes.length - 1))));
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf.current) window.cancelAnimationFrame(raf.current);
    };
  }, [mobile, reduced, dishes.length]);

  const categories = useMemo(() => {
    const out: Array<{ cat: string; firstIndex: number }> = [];
    dishes.forEach((d, i) => {
      const cat = dishConfig(d.name).category;
      if (!out.some((c) => c.cat === cat)) out.push({ cat, firstIndex: i });
    });
    return out;
  }, [dishes]);

  const backToTop = () => {
    wrapRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  };

  const jumpToDish = (i: number) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const total = wrap.offsetHeight - window.innerHeight;
    const top = wrap.offsetTop + (total * i) / Math.max(1, dishes.length - 1);
    window.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
  };

  const card = (d: MenuDish, i: number) => {
    const locked = Boolean(d.lockedReason);
    const badge = variantBadge(d.name);
    const slug = dishConfig(d.name).slug;
    return (
      <article key={d.id} className={`scroll-dish ${locked ? 'locked' : ''}`}>
        <Link
          href={`/restaurants/${restaurantId}/dishes/${slug}?dish=${d.id}`}
          className="scroll-dish-art"
          style={{ background: locked ? '#e5dccb' : 'var(--yellow)' }}
          aria-label={locked ? `${d.name} locked` : `View ${d.name}`}
          tabIndex={locked ? 0 : 0}
        >
          <DishArt name={d.name} />
          {badge && <span className="sticker">{badge}</span>}
        </Link>
        <div className="scroll-dish-info">
          <div className="scroll-anim-name">
            <Link href={`/restaurants/${restaurantId}/dishes/${slug}?dish=${d.id}`} className="scroll-dish-name">{d.name}</Link>
          </div>
          <div className="scroll-anim-details">
            <div className="row" style={{ gap: 10 }}>
              <VegMark type={d.veg_type} size={18} />
              <SpiceMeter level={d.spice_level} showLabel />
              <span className="small" style={{ fontWeight: 800 }}>★ {d.rating.toFixed(1)}</span>
              <span className="small" style={{ fontWeight: 800 }}>⏱ {d.prep_minutes} min</span>
            </div>
            <div className="small" style={{ color: '#4a4038' }}>
              Allergens: {d.allergens.length ? d.allergens.join(', ').replace(/_/g, ' ') : 'none declared'}
            </div>
            {locked ? (
              <div className="dish-lock-reason" role="note">🔒 {d.lockedReason}</div>
            ) : (
              <div className="row" style={{ gap: 10, marginTop: 4 }}>
                <PriceText paise={d.price_paise} />
                <button type="button" className={`btn ${addedIds.has(d.id) ? 'btn-secondary' : 'btn-primary'}`} onClick={() => onAdd(d)}>
                  {addedIds.has(d.id) ? 'Added ✓' : 'Add to cart'}
                </button>
                <Link href={`/restaurants/${restaurantId}/dishes/${slug}?dish=${d.id}`} className="btn btn-ghost btn-sm">View dish</Link>
              </div>
            )}
          </div>
        </div>
        <span className="sr-only">Dish {i + 1} of {dishes.length}</span>
      </article>
    );
  };

  if (reduced) {
    return (
      <div className="scroll-plain">
        <div className="scroll-progress-static" role="note">Reduced motion: plain list</div>
        <div className="stack">{dishes.map((d, i) => card(d, i))}</div>
        <BackTop onClick={backToTop} />
      </div>
    );
  }

  if (mobile) {
    return (
      <div className="scroll-mobile">
        <div className="row" style={{ gap: 6, overflowX: 'auto', paddingBottom: 8 }} aria-label="Jump to category">
          {categories.map((c) => (
            <button key={c.cat} type="button" className="chip chip-sm" onClick={() => document.getElementById(`m-cat-${c.firstIndex}`)?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' })}>
              {c.cat}
            </button>
          ))}
        </div>
        <div className="scroll-mobile-track">
          {dishes.map((d, i) => (
            <div key={d.id} id={`m-cat-${i}`} className="scroll-mobile-slide">
              <div className="scroll-mobile-count">{i + 1} / {dishes.length}</div>
              {card(d, i)}
            </div>
          ))}
        </div>
        <BackTop onClick={backToTop} />
      </div>
    );
  }

  const trackX = -progress * (dishes.length - 1) * width;

  return (
    <div ref={wrapRef} className="scroll-wrap" style={{ height: `${dishes.length * 60 + 100}vh` }}>
      <div ref={stageRef} className="scroll-stage">
        <div className="scroll-topbar">
          <div className="row" style={{ gap: 6, overflowX: 'auto', maxWidth: '70%' }} aria-label="Jump to category">
            {categories.map((c) => (
              <button key={c.cat} type="button" className="chip chip-sm" onClick={() => jumpToDish(c.firstIndex)}>
                {c.cat}
              </button>
            ))}
          </div>
          <BackTop onClick={backToTop} inline />
        </div>
        <div className="scroll-viewport">
          <div className="scroll-track" style={{ width: width * dishes.length, transform: `translate3d(${trackX}px,0,0)` }}>
            {dishes.map((d, i) => (
              <div key={d.id} className={`scroll-slide ${i === index ? 'in-focus' : ''}`} style={{ width }} aria-hidden={i !== index}>
                {card(d, i)}
              </div>
            ))}
          </div>
        </div>
        <div className="scroll-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} aria-label="Menu scroll position">
          <span style={{ width: `${Math.max(4, progress * 100)}%` }} />
        </div>
      </div>
    </div>
  );
}

function BackTop({ onClick, inline }: { onClick: () => void; inline?: boolean }) {
  return (
    <button type="button" className={`btn btn-sm btn-secondary ${inline ? '' : 'scroll-backtop'}`} onClick={onClick}>
      ↑ Back to top
    </button>
  );
}
