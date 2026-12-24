import { describe, expect, it } from 'vitest';
import {
  cartHash,
  checkConfirmation,
  CONFIRMATION_TTL_MS,
  HIGH_VALUE_THRESHOLD_PAISE,
  makeConfirmationId,
  needsHighValueAck,
} from '../src/confirmation';
import { priceCart } from '../src/pricing';
import { estimateEta, haversineKm } from '../src/hours';
import { buildSchedule, canCancelAt, deriveOrderStatus } from '../src/status';

describe('cart hash', () => {
  const base = { restaurantId: 'R001', items: [{ dishId: 'D0001', quantity: 1 }], diet: 'veg', excludeAllergens: ['peanut'], maxTotalPaise: 30000 };
  it('is stable across item order', () => {
    const a = cartHash({ ...base, items: [{ dishId: 'D0002', quantity: 2 }, { dishId: 'D0001', quantity: 1 }] });
    const b = cartHash({ ...base, items: [{ dishId: 'D0001', quantity: 1 }, { dishId: 'D0002', quantity: 2 }] });
    expect(a).toBe(b);
  });
  it('changes when quantity, item, restaurant or constraint changes', () => {
    const h = cartHash(base);
    expect(cartHash({ ...base, items: [{ dishId: 'D0001', quantity: 2 }] })).not.toBe(h);
    expect(cartHash({ ...base, items: [{ dishId: 'D0001', quantity: 1 }, { dishId: 'D0002', quantity: 1 }] })).not.toBe(h);
    expect(cartHash({ ...base, restaurantId: 'R002' })).not.toBe(h);
    expect(cartHash({ ...base, diet: 'jain' })).not.toBe(h);
    expect(cartHash({ ...base, excludeAllergens: ['soy'] })).not.toBe(h);
    expect(cartHash({ ...base, maxTotalPaise: 40000 })).not.toBe(h);
  });
});

describe('confirmation record checks', () => {
  const now = new Date('2026-01-15T10:00:00Z');
  const record = {
    id: 'abc',
    userId: 'u1',
    cartHash: 'hash1',
    totalPaise: 20000,
    expiresAt: new Date(now.getTime() + CONFIRMATION_TTL_MS),
    consumedAt: null,
  };
  const expected = { userId: 'u1', cartHash: 'hash1', totalPaise: 20000, now };

  it('is valid within 5 minutes', () => {
    expect(checkConfirmation(record, expected)).toEqual({ valid: true });
  });

  it('expires at exactly 5 minutes', () => {
    expect(checkConfirmation(record, { ...expected, now: new Date(record.expiresAt.getTime() - 1) })).toEqual({ valid: true });
    expect(checkConfirmation(record, { ...expected, now: record.expiresAt })).toEqual({ valid: false, reason: 'expired' });
  });

  it('is single use', () => {
    expect(checkConfirmation({ ...record, consumedAt: now }, expected)).toEqual({ valid: false, reason: 'consumed' });
  });

  it('rejects another user as not found', () => {
    expect(checkConfirmation(record, { ...expected, userId: 'u2' })).toEqual({ valid: false, reason: 'not_found' });
  });

  it('rejects a changed cart or total', () => {
    expect(checkConfirmation(record, { ...expected, cartHash: 'hash2' })).toEqual({ valid: false, reason: 'cart_changed' });
    expect(checkConfirmation(record, { ...expected, totalPaise: 21000 })).toEqual({ valid: false, reason: 'total_changed' });
  });

  it('makes random ids of at least 32 chars', () => {
    const a = makeConfirmationId();
    const b = makeConfirmationId();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(32);
  });

  it('high value threshold is strictly above 2000 rupees', () => {
    expect(needsHighValueAck(HIGH_VALUE_THRESHOLD_PAISE)).toBe(false);
    expect(needsHighValueAck(HIGH_VALUE_THRESHOLD_PAISE + 1)).toBe(true);
  });
});

describe('pricing', () => {
  it('computes integer paise totals', () => {
    const s = priceCart([{ unitPricePaise: 28600, quantity: 2 }, { unitPricePaise: 9900, quantity: 1 }]);
    expect(s).toEqual({ itemCount: 3, subtotalPaise: 67100, deliveryFeePaise: 0, totalPaise: 67100 });
  });
  it('rejects negative quantities', () => {
    expect(() => priceCart([{ unitPricePaise: 100, quantity: -1 }])).toThrow();
  });
});

describe('ETA', () => {
  it('uses haversine distance and speed', () => {
    const km = haversineKm({ lat: 12.97, lng: 77.59 }, { lat: 13.07, lng: 77.59 });
    expect(km).toBeGreaterThan(10);
    expect(km).toBeLessThan(12);
    const r = estimateEta({ prepMinutes: 10, restaurant: { lat: 12.97, lng: 77.59 }, userLocation: { lat: 13.07, lng: 77.59 }, speedKmh: 20 });
    expect(r.etaMinutes).toBe(10 + Math.ceil((km / 20) * 60));
  });
  it('uses the city centroid when the user has no coordinates', () => {
    const r = estimateEta({ prepMinutes: 10, restaurant: { lat: 12.97, lng: 77.59 }, userLocation: null, cityCentroid: { lat: 12.968, lng: 77.5871 }, speedKmh: 20 });
    expect(r.usedCentroid).toBe(true);
    expect(r.etaMinutes).toBeGreaterThanOrEqual(10);
  });
  it('speed changes ETA', () => {
    const slow = estimateEta({ prepMinutes: 10, restaurant: { lat: 12.97, lng: 77.59 }, userLocation: { lat: 13.07, lng: 77.59 }, speedKmh: 10 });
    const fast = estimateEta({ prepMinutes: 10, restaurant: { lat: 12.97, lng: 77.59 }, userLocation: { lat: 13.07, lng: 77.59 }, speedKmh: 40 });
    expect(slow.etaMinutes).toBeGreaterThan(fast.etaMinutes);
  });
});

describe('order status schedule', () => {
  const placed = new Date('2026-01-15T10:00:00Z');
  it('derives each stage from the stored schedule', () => {
    const schedule = buildSchedule(placed, 1);
    const order = { placedAt: placed, schedule, cancelledAt: null };
    expect(deriveOrderStatus(order, new Date(placed.getTime() + 0))).toBe('PLACED');
    expect(deriveOrderStatus(order, new Date(placed.getTime() + 59_000))).toBe('PLACED');
    expect(deriveOrderStatus(order, new Date(placed.getTime() + 60_000))).toBe('ACCEPTED');
    expect(deriveOrderStatus(order, new Date(placed.getTime() + 180_000))).toBe('PREPARING');
    expect(deriveOrderStatus(order, new Date(placed.getTime() + 600_000))).toBe('OUT_FOR_DELIVERY');
    expect(deriveOrderStatus(order, new Date(placed.getTime() + 1500_000))).toBe('DELIVERED');
    expect(deriveOrderStatus(order, new Date(placed.getTime() + 99_000_000))).toBe('DELIVERED');
  });
  it('cancelled wins over the schedule', () => {
    const schedule = buildSchedule(placed, 1);
    expect(deriveOrderStatus({ placedAt: placed, schedule, cancelledAt: new Date() }, placed)).toBe('CANCELLED');
  });
  it('simulator speed compresses the timeline', () => {
    const schedule = buildSchedule(placed, 60);
    expect(new Date(schedule[1]!.at).getTime() - placed.getTime()).toBe(1000);
  });
  it('cancel is allowed only in PLACED or ACCEPTED', () => {
    expect(canCancelAt('PLACED')).toBe(true);
    expect(canCancelAt('ACCEPTED')).toBe(true);
    expect(canCancelAt('PREPARING')).toBe(false);
    expect(canCancelAt('OUT_FOR_DELIVERY')).toBe(false);
    expect(canCancelAt('DELIVERED')).toBe(false);
    expect(canCancelAt('CANCELLED')).toBe(false);
  });
  it('a sleeping host does not freeze status: derivation depends only on placed_at + schedule', () => {
    const schedule = buildSchedule(placed, 1);
    const later = new Date(placed.getTime() + 10 * 60 * 60 * 1000);
    expect(deriveOrderStatus({ placedAt: placed, schedule, cancelledAt: null }, later)).toBe('DELIVERED');
  });
});
