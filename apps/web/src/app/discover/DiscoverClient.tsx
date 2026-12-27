'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DishArt } from '../../components/DishArt';
import { Genie } from '../../components/Genie';
import { RestaurantCard, type RestaurantCardData } from '../../components/MealCards';
import { CardSkeleton } from '../../components/Skeleton';
import { EmptyState, ErrorState } from '../../components/EmptyState';
import { ToastHost, useToasts, Ticker } from '../../components/Kit';
import { rupees } from '../../lib/types';

const CUISINES = ['South Indian', 'Chinese', 'Biryani', 'Street Food', 'Healthy', 'Desserts', 'North Indian', 'Seafood'];
const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const PAGE_SIZE = 6;

interface Filters {
  q: string;
  city: string;
  diet: string;
  cuisine: string;
  veg: string;
  max_price: string;
  min_rating: string;
  max_eta: string;
  open_now: string;
}

interface ChipSuggestion {
  label: string;
  query: string;
  reason: string;
  diet?: string;
  max_eta?: string;
  cuisine?: string;
  max_price?: string;
  veg?: string;
}

const HERO_FALLBACK = ['Masala Dosa', 'Paneer Biryani', 'Rasmalai'];

function qs(f: Filters, page: number): string {
  const p = new URLSearchParams();
  p.set('page', String(page));
  p.set('page_size', String(PAGE_SIZE));
  if (f.q) p.set('query', f.q);
  if (f.city) p.set('city', f.city);
  if (f.diet) p.set('diet', f.diet);
  if (f.cuisine) p.set('cuisine', f.cuisine);
  if (f.veg === '1') p.set('veg', 'true');
  if (f.max_price) p.set('max_price', f.max_price);
  if (f.min_rating) p.set('min_rating', f.min_rating);
  if (f.max_eta) p.set('max_eta_minutes', f.max_eta);
  if (f.open_now === '1') p.set('open_now', 'true');
  return p.toString();
}

export function DiscoverClient({ initial }: { initial: Partial<Filters> }) {
  const router = useRouter();
  const [filters, setFilters] = useState<Filters>({
    q: initial.q ?? '',
    city: initial.city ?? 'Delhi',
    diet: initial.diet ?? '',
    cuisine: initial.cuisine ?? '',
    veg: initial.veg ?? '',
    max_price: initial.max_price ?? '',
    min_rating: initial.min_rating ?? '',
    max_eta: initial.max_eta ?? '',
    open_now: initial.open_now ?? '',
  });
  const [ready, setReady] = useState(false);
  const [searchText, setSearchText] = useState(filters.q);
  const [items, setItems] = useState<RestaurantCardData[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState(0);
  const [suggested, setSuggested] = useState<string | null>(null);
  const [hero, setHero] = useState<string[]>(HERO_FALLBACK);
  const [heroIdx, setHeroIdx] = useState(0);
  const [profile, setProfile] = useState<{ city: string; diet: string; allergens: string[] } | null>(null);
  const [usual, setUsual] = useState<{ dish_id: string; name: string; restaurant_id: string; count: number; price_paise: number } | null>(null);
  const [suggestions, setSuggestions] = useState<ChipSuggestion[]>([]);
  const [contextMeta, setContextMeta] = useState<{ slot: string; timeLabel: string; tempC: number | null; weatherLabel: string | null; weatherText: string | null } | null>(null);
  const [activeChip, setActiveChip] = useState<string | null>(null);
  const { toasts, push } = useToasts();
  const reqId = useRef(0);

  // load profile + usual once; the two requests run in parallel (no waterfall)
  useEffect(() => {
    (async () => {
      const [meRes, ordRes] = await Promise.all([fetch('/api/me').catch(() => null), fetch('/api/orders').catch(() => null)]);
      try {
        if (meRes?.ok) {
          const me = await meRes.json();
          setProfile({ city: me.profile.city, diet: me.profile.diet, allergens: me.profile.allergens ?? [] });
          if (!initial.city) setFilters((f) => (f.city === 'Delhi' ? { ...f, city: me.profile.city } : f));
        }
      } catch { /* ignore */ }
      try {
        if (ordRes?.ok) {
          const data = await ordRes.json();
          const counts = new Map<string, { dish_id: string; name: string; restaurant_id: string; count: number; price_paise: number }>();
          for (const o of data.orders ?? []) {
            if (o.status !== 'DELIVERED') continue;
            for (const it of o.items ?? []) {
              const cur = counts.get(it.dish_id);
              if (cur) cur.count += it.quantity;
              else counts.set(it.dish_id, { dish_id: it.dish_id, name: it.name, restaurant_id: o.restaurant_id, count: it.quantity, price_paise: it.unit_price_paise });
            }
          }
          const best = [...counts.values()].sort((a, b) => b.count - a.count)[0] ?? null;
          setUsual(best);
        }
      } catch { /* ignore */ }
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (!ready || !filters.city) return;
    fetch(`/api/suggestions?city=${encodeURIComponent(filters.city)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const chips = Array.isArray(d?.chips) ? d.chips : d?.suggestions;
        if (Array.isArray(chips)) setSuggestions(chips);
        if (d?.weather?.rainy) push(`☔ ${d.weather.temp_c}°C and rainy in ${filters.city}`, 'default');
        if (d) {
          const slotRaw = String(d.timeSlot ?? d.time_bucket ?? '');
          const slotLabel =
            slotRaw === 'late_night' || slotRaw === 'late'
              ? 'Late night'
              : slotRaw
                ? slotRaw.charAt(0).toUpperCase() + slotRaw.slice(1)
                : '';
          const tempC = typeof d.weather?.tempC === 'number' ? d.weather.tempC : typeof d.weather?.temp_c === 'number' ? d.weather.temp_c : null;
          const wLabel = d.weather?.label ?? (d.weather?.rainy ? 'Rainy' : d.weather?.hot ? 'Hot' : d.weather?.cold ? 'Cool' : null);
          const wText = d.weather?.condition
            ? `${String(wLabel ?? d.weather.condition)}${tempC != null ? ` ${Math.round(tempC)}°C` : ''}`
            : d.weather
              ? `Rainy ${d.weather.temp_c}°C`
              : null;
          setContextMeta({
            slot: slotLabel,
            timeLabel: String(d.time_label ?? ''),
            tempC,
            weatherLabel: wLabel ? String(wLabel) : null,
            weatherText: d.weather ? wText : null,
          });
        }
      })
      .catch(() => {});
  }, [ready, filters.city]);

  const load = useCallback(
    async (f: Filters, nextPage: number, append: boolean) => {
      const id = ++reqId.current;
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/restaurants?${qs(f, nextPage)}`);
        if (res.status === 401) return;
        const data = await res.json();
        if (id !== reqId.current) return;
        if (!res.ok) {
          setError(data?.error?.message || 'Could not load restaurants.');
          return;
        }
        const list: RestaurantCardData[] = data.restaurants ?? [];
        // sort closed last (the server already does; keep the client defensive)
        list.sort((a, b) => Number(b.open_now) - Number(a.open_now));
        setItems((prev) => (append ? [...prev, ...list] : list));
        setTotal(data.matches_before_pagination ?? list.length);
        setHidden(data.hidden_unsafe_dishes ?? 0);
        setSuggested(data.suggested_query ?? null);
        setPage(nextPage);
        if (!append && nextPage === 1) {
          // hero slider: 3 real dishes from the result dishes (fallback: three dataset dishes)
          const names = list.flatMap((r) => (r.matching_dishes ?? []).map((d) => d.name));
          const picked: string[] = [];
          for (const n of names) {
            if (picked.length < 3 && !picked.includes(n)) picked.push(n);
          }
          if (picked.length < 3) for (const n of HERO_FALLBACK) if (picked.length < 3 && !picked.includes(n)) picked.push(n);
          setHero(picked);
          setHeroIdx(0);
        }
      } catch {
        if (id === reqId.current) setError('Cannot reach the server. Try again.');
      } finally {
        if (id === reqId.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [],
  );

  // reload whenever the applied filters change (filters live in the URL)
  useEffect(() => {
    if (!ready) return;
    const p = new URLSearchParams(qs(filters, 1));
    p.delete('page');
    p.delete('page_size');
    const target = `/discover${p.toString() ? `?${p.toString()}` : ''}`;
    const current = `${window.location.pathname}${window.location.search}`;
    // only write the URL when it differs, so a link click made right after load is never cancelled
    if (current !== target) router.replace(target, { scroll: false });
    void load(filters, 1, false);
  }, [filters, ready, load, router]);

  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.q === searchText ? f : { ...f, q: searchText })), 350);
    return () => clearTimeout(t);
  }, [searchText]);

  const set = (key: keyof Filters, value: string) => {
    setActiveChip(null);
    setFilters((f) => ({ ...f, [key]: value }));
  };

  // Apply a "Right now" chip as real filters (not as a free-text phrase).
  // Clicking the active chip again turns it off.
  const applyChip = (s: ChipSuggestion) => {
    if (activeChip === s.label) {
      setActiveChip(null);
      setSearchText('');
      setFilters((f) => ({ ...f, q: '', diet: '', cuisine: '', max_price: '', max_eta: '', veg: '' }));
      return;
    }
    setActiveChip(s.label);
    setSearchText(s.query ?? '');
    setFilters((f) => ({
      ...f,
      q: s.query ?? '',
      diet: s.diet ?? '',
      cuisine: s.cuisine ?? '',
      max_price: s.max_price ?? '',
      max_eta: s.max_eta ?? '',
      veg: s.veg ?? '',
    }));
  };
  const heroDish = hero[heroIdx] ?? HERO_FALLBACK[0]!;
  const hasMore = items.length < total;

  const addUsual = async () => {
    if (!usual) return;
    try {
      const res = await fetch('/api/cart/items', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ dish_id: usual.dish_id, quantity: 1 }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && data?.error?.code === 'CART_CONFLICT') {
        push('Cart has another restaurant — open Cart to replace it.', 'danger');
        return;
      }
      if (!res.ok) {
        push(data?.error?.message || 'Could not add that.', 'danger');
        return;
      }
      push(`Added ${usual.name} to your cart`);
      router.refresh();
    } catch {
      push('Cannot reach the server.', 'danger');
    }
  };

  const activeCount = [filters.diet, filters.cuisine, filters.veg, filters.max_price, filters.min_rating, filters.max_eta, filters.open_now, filters.q].filter(Boolean).length;

  return (
    <>
      <Ticker items={['Tell me the craving', 'Jain friendly dishes', 'Allergy-safe by code', '120 restaurants', '3,000 dishes', 'Preview before you pay']} />
      <section className="hero">
        <div className="container hero-inner">
          <div>
            <h1 className="hero-title">
              Tell me<span className="ln-2">the craving.</span>
              <span className="ln-3">I&apos;ll find the meal.</span>
            </h1>
            <p className="hero-sub">Genie checks your diet and allergies on every dish. Preview first. Say yes to order.</p>
            <div className="row">
              <Link href="/chat" className="btn btn-primary btn-lg">
                <Genie pose="waving" size={28} /> Ask Genie
              </Link>
              <Link href="/orders" className="btn btn-secondary">Your orders</Link>
            </div>
          </div>
          <div className="hero-art">
            <div className="hero-slide" key={heroDish}>
              <DishArt name={heroDish} className="hero-slide-art" />
              <span className="hero-slide-name">{heroDish.replace(/\s*\([^)]*\)\s*$/, '')}</span>
            </div>
          </div>
        </div>
        <div className="container" style={{ paddingBottom: 16 }}>
          <div className="hero-arrows">
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => setHeroIdx((i) => (i - 1 + hero.length) % hero.length)} aria-label="Previous dish">←</button>
            <div className="hero-dots" role="tablist" aria-label="Featured dishes">
              {hero.map((h, i) => (
                <button key={h + i} type="button" aria-label={`Show ${h}`} aria-current={i === heroIdx} onClick={() => setHeroIdx(i)} />
              ))}
            </div>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => setHeroIdx((i) => (i + 1) % hero.length)} aria-label="Next dish">→</button>
          </div>
        </div>
      </section>

      <div className="filter-bar">
        <div className="container">
          <div className="filter-row" role="search">
            <div className="search-wrap">
              <label htmlFor="f-q" className="sr-only">Search dishes or restaurants</label>
              <input id="f-q" className="input" type="search" placeholder="Search dish, cuisine or restaurant" value={searchText} onChange={(e) => { setActiveChip(null); setSearchText(e.target.value); }} />
            </div>
            <label htmlFor="f-city" className="sr-only">City</label>
            <select id="f-city" value={filters.city} onChange={(e) => set('city', e.target.value)}>
              {CITIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <label htmlFor="f-cuisine" className="sr-only">Cuisine</label>
            <select id="f-cuisine" value={filters.cuisine} onChange={(e) => set('cuisine', e.target.value)}>
              <option value="">All cuisines</option>
              {CUISINES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <button type="button" className={`chip ${filters.veg === '1' ? 'chip-on' : ''}`} aria-pressed={filters.veg === '1'} onClick={() => set('veg', filters.veg === '1' ? '' : '1')}>
              Pure veg
            </button>
            <label htmlFor="f-price" className="sr-only">Max price</label>
            <select id="f-price" value={filters.max_price} onChange={(e) => set('max_price', e.target.value)}>
              <option value="">Any price</option>
              <option value="150">Under ₹150</option>
              <option value="250">Under ₹250</option>
              <option value="350">Under ₹350</option>
              <option value="500">Under ₹500</option>
            </select>
            <label htmlFor="f-rating" className="sr-only">Minimum rating</label>
            <select id="f-rating" value={filters.min_rating} onChange={(e) => set('min_rating', e.target.value)}>
              <option value="">Any rating</option>
              <option value="4">4.0+</option>
              <option value="4.5">4.5+</option>
            </select>
            <label htmlFor="f-eta" className="sr-only">Max ETA</label>
            <select id="f-eta" value={filters.max_eta} onChange={(e) => set('max_eta', e.target.value)}>
              <option value="">Any ETA</option>
              <option value="30">≤ 30 min</option>
              <option value="45">≤ 45 min</option>
              <option value="60">≤ 60 min</option>
            </select>
            <button type="button" className={`chip ${filters.open_now === '1' ? 'chip-on chip-yellow' : ''}`} aria-pressed={filters.open_now === '1'} onClick={() => set('open_now', filters.open_now === '1' ? '' : '1')}>
              Open now
            </button>
            <Link href="/chat" className="btn btn-sm btn-secondary" style={{ marginLeft: 'auto' }}>Ask Genie</Link>
          </div>
          {contextMeta && (contextMeta.slot || contextMeta.weatherText) && (
            <div className="row context-strip" style={{ marginTop: 8, gap: 8 }} aria-label="Time and weather context">
              <span className="small" style={{ fontWeight: 800, textTransform: 'uppercase' }}>
                {[contextMeta.slot, contextMeta.timeLabel].filter(Boolean).join(' · ')}
              </span>
              {contextMeta.weatherText && <span className="small context-weather">{contextMeta.weatherText}</span>}
            </div>
          )}
          {suggestions.length > 0 && (
            <div className="row" style={{ marginTop: 10, gap: 8 }} aria-label="Suggestions for now">
              <span className="small" style={{ fontWeight: 800, textTransform: 'uppercase' }}>Right now:</span>
              {suggestions.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  className={`chip chip-sm chip-yellow ${activeChip === s.label ? 'chip-on' : ''}`}
                  aria-pressed={activeChip === s.label}
                  onClick={() => applyChip(s)}
                  title={s.reason}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="container page">
        {usual && (
          <section className="section" style={{ paddingTop: 0 }} aria-label="Your usual">
            <div className="row-between" style={{ marginBottom: 12 }}>
              <h2 style={{ fontSize: 'var(--ts-4)', margin: 0 }}>Your usual</h2>
              <span className="small muted">Most ordered safe dish from delivered orders</span>
            </div>
            <div className="card card-yellow row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <div className="row" style={{ gap: 12 }}>
                <div style={{ width: 64, height: 64 }}><DishArt name={usual.name} /></div>
                <div>
                  <div style={{ fontWeight: 900, fontSize: 'var(--ts-3)' }}>{usual.name}</div>
                  <div className="small">{rupees(usual.price_paise)} · ordered {usual.count}×</div>
                </div>
              </div>
              <div className="row">
                <button type="button" className="btn btn-primary btn-sm" onClick={addUsual}>Add to cart</button>
                <Link href={`/restaurants/${usual.restaurant_id}`} className="btn btn-secondary btn-sm">View restaurant</Link>
              </div>
            </div>
          </section>
        )}

        <div className="row-between" style={{ marginBottom: 16 }}>
          <div>
            <h2 style={{ fontSize: 'var(--ts-4)', margin: 0 }}>Restaurants in {filters.city}</h2>
            <span className="small muted" aria-live="polite">
              {loading ? 'Loading…' : `${total} found${hidden > 0 ? ` · ${hidden} dishes hidden for your diet or allergies` : ''}`}
            </span>
          </div>
          {activeCount > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setActiveChip(null);
                setSearchText('');
                setFilters({ q: '', city: filters.city, diet: '', cuisine: '', veg: '', max_price: '', min_rating: '', max_eta: '', open_now: '' });
              }}
            >
              Clear filters ({activeCount})
            </button>
          )}
        </div>

        {error ? (
          <ErrorState message={error} onRetry={() => void load(filters, 1, false)} />
        ) : loading ? (
          <div className="grid-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            pose="sorry"
            title={suggested ? `Did you mean ${suggested}?` : 'Nothing matches those filters'}
            description={
              suggested
                ? 'Try the suggested dish name.'
                : hidden > 0
                  ? 'Some dishes are hidden by your diet or allergies. Relax a filter like cuisine, price or ETA — never your diet or allergies.'
                  : 'Try another dish, cuisine or city.'
            }
            action={
              suggested ? (
                <button type="button" className="btn btn-primary" onClick={() => setSearchText(suggested)}>
                  Search {suggested}
                </button>
              ) : (
                <Link href="/chat" className="btn btn-primary">Ask Genie</Link>
              )
            }
          />
        ) : (
          <>
            <div className="grid-3">
              {items.map((r) => (
                <RestaurantCard key={r.id} r={r} />
              ))}
            </div>
            {hasMore && (
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: 'var(--s-6)' }}>
                <button type="button" className="btn btn-secondary" disabled={loadingMore} onClick={() => void load(filters, page + 1, true)}>
                  {loadingMore ? 'Loading…' : `Show more (${items.length} of ${total})`}
                </button>
              </div>
            )}
          </>
        )}
      </div>
      <ToastHost toasts={toasts} />
      {profile ? null : null}
    </>
  );
}
