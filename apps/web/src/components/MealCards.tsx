import Link from 'next/link';
import { DishArt } from './DishArt';
import { VegMark } from './VegMark';
import { PriceText } from './PriceText';
import { SpiceMeter } from './SpiceMeter';
import { Sticker } from './Kit';
import { dishSlug } from '../lib/dishConfig';

export interface RestaurantCardData {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  eta_minutes: number;
  open_now: boolean;
  open_hours: string;
  price_band: number;
  description?: string;
  matching_dishes?: Array<{ id: string; name: string; price_paise: number; veg_type: string; spice_level: number }>;
}

export function RestaurantCard({ r }: { r: RestaurantCardData }) {
  const top = r.matching_dishes?.[0];
  const band = r.price_band <= 1 ? '₹' : r.price_band === 2 ? '₹₹' : '₹₹₹';
  return (
    <Link href={`/restaurants/${r.id}`} className="restaurant-card" aria-label={`${r.name}, ${r.cuisine}, ${r.open_now ? 'open' : 'closed'}`}>
      <div className="restaurant-art" style={{ background: r.open_now ? 'var(--yellow)' : '#E5DCCB' }}>
        {top ? <DishArt name={top.name} /> : <DishArt name="Veg Thali (Coastal)" />}
        <Sticker tone={r.open_now ? 'yellow' : 'closed'}>{r.open_now ? 'OPEN' : 'CLOSED'}</Sticker>
      </div>
      <div className="restaurant-body">
        <div className="restaurant-name">{r.name}</div>
        <div className="restaurant-meta">
          <span>★ {r.rating.toFixed(1)}</span>
          <span>{r.cuisine}</span>
          <span>{band}</span>
        </div>
        <div className="restaurant-meta">
          <span>⏱ {r.eta_minutes} min</span>
          <span>{r.open_hours.replace('-', '–')}</span>
        </div>
        <div className="restaurant-foot">
          <span className="small" style={{ fontWeight: 700 }}>{r.city}</span>
          {r.matching_dishes?.length ? <span className="small muted">{r.matching_dishes.length} dish{r.matching_dishes.length === 1 ? '' : 'es'}</span> : null}
        </div>
      </div>
    </Link>
  );
}

export interface DishCardData {
  id: string;
  name: string;
  price_paise: number;
  price?: number;
  veg_type: string;
  spice_level: number;
  rating?: number;
  prep_minutes?: number;
  allergens?: string[];
  jain_friendly?: boolean;
  restaurant_id?: string;
  restaurant_name?: string;
}

export function DishCard({
  d,
  restaurantId,
  onAdd,
  added,
  lockedReason,
  compact,
}: {
  d: DishCardData;
  restaurantId?: string;
  onAdd?: () => void;
  added?: boolean;
  lockedReason?: string;
  compact?: boolean;
}) {
  const rid = restaurantId ?? d.restaurant_id ?? '';
  const slug = dishSlug(d.name);
  const locked = Boolean(lockedReason);
  return (
    <div className={`dish-card ${locked ? 'locked' : ''}`}>
      <Link
        href={rid ? `/restaurants/${rid}/dishes/${slug}` : '#'}
        className="dish-card-art"
        style={{ background: locked ? '#e5dccb' : 'var(--yellow)' }}
        aria-label={locked ? `${d.name} (locked)` : `View ${d.name}`}
        tabIndex={locked ? -1 : 0}
      >
        <DishArt name={d.name} />
      </Link>
      <div className="dish-card-body">
        <Link href={rid ? `/restaurants/${rid}/dishes/${slug}` : '#'} className="dish-card-name">
          {d.name}
        </Link>
        <div className="dish-card-meta">
          <VegMark type={d.veg_type} size={16} />
          <SpiceMeter level={d.spice_level} />
          {d.rating != null && <span>★ {d.rating.toFixed(1)}</span>}
          {d.prep_minutes != null && <span>{d.prep_minutes} min</span>}
        </div>
        {locked ? (
          <div className="dish-lock-reason" role="note">🔒 {lockedReason}</div>
        ) : (
          <div className="row" style={{ gap: 8, marginTop: 2 }}>
            <PriceText paise={d.price_paise} />
            {!compact && onAdd && (
              <button type="button" className={`btn btn-sm ${added ? 'btn-secondary' : 'btn-primary'}`} onClick={onAdd}>
                {added ? 'Added ✓' : 'Add to cart'}
              </button>
            )}
          </div>
        )}
        {locked && (
          <div className="row" style={{ gap: 8, marginTop: 2 }}>
            <PriceText paise={d.price_paise} />
            <span className="small muted">Cannot be added</span>
          </div>
        )}
      </div>
    </div>
  );
}
