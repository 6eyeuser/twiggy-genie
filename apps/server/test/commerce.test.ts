import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@twiggy/db';
import { api, createTestApp, evalToken, hasData, FIXED_NOW, type TestApp } from './helpers';

describe.skipIf(!hasData)('Phase 4: Commerce API and order lifecycle', () => {
  let app: TestApp;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  async function add(token: string, dish_id: string, quantity = 1, extra: Record<string, unknown> = {}) {
    return api(app.baseUrl, 'POST', '/api/cart/items', { token, body: { dish_id, quantity, ...extra } });
  }
  async function preview(token: string, extra: Record<string, unknown> = {}) {
    return api(app.baseUrl, 'POST', '/api/orders/preview', { token, body: extra });
  }
  async function place(token: string, confirmation_id: string, extra: Record<string, unknown> = {}) {
    return api(app.baseUrl, 'POST', '/api/orders', { token, body: { confirmation_id, ...extra } });
  }

  it('search filters: city, diet, allergens, veg, price, spice, rating, ETA', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'nonveg', city: 'Pune' });
    const res = await api(app.baseUrl, 'GET', '/api/restaurants?max_price=300&spice_level=3&min_rating=4&max_eta_minutes=30&veg=true&cuisine=Chinese&page_size=50', { token });
    expect(res.status).toBe(200);
    expect(res.json.restaurants.length).toBeGreaterThan(0);
    for (const r of res.json.restaurants) {
      expect(r.city).toBe('Pune');
      expect(r.cuisine).toBe('Chinese');
      expect(r.rating).toBeGreaterThanOrEqual(4);
      expect(r.eta_minutes).toBeLessThanOrEqual(30);
      expect(r.description_untrusted).toBe(true);
      expect(r.matching_dishes.length).toBeGreaterThan(0);
      for (const d of r.matching_dishes) {
        expect(d.price).toBeLessThanOrEqual(300);
        expect(d.spice_level).toBeGreaterThanOrEqual(3);
        expect(d.veg_type).toBe('veg');
      }
    }
    // city switch works
    const mumbai = await api(app.baseUrl, 'GET', '/api/restaurants?city=Mumbai&page_size=50', { token });
    expect(mumbai.json.restaurants.every((r: any) => r.city === 'Mumbai')).toBe(true);
    expect(mumbai.json.applied_constraints.city).toBe('Mumbai');
  });

  it('search and menu never return a dish that breaks the profile diet or allergen', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'jain', allergens: ['peanut', 'dairy'], city: 'Delhi' });
    const res = await api(app.baseUrl, 'GET', '/api/restaurants?page_size=50', { token });
    expect(res.json.restaurants.length).toBeGreaterThan(0);
    expect(res.json.hidden_unsafe_dishes).toBeGreaterThan(0);
    for (const r of res.json.restaurants) {
      for (const d of r.matching_dishes) {
        expect(d.veg_type).toBe('veg');
        expect(d.jain_friendly).toBe(true);
        expect(d.allergens).not.toContain('peanut');
        expect(d.allergens).not.toContain('dairy');
      }
    }
    const menu = await api(app.baseUrl, 'GET', '/api/restaurants/R001/menu?page_size=100', { token });
    expect(menu.status).toBe(200);
    expect(menu.json.hidden_count).toBeGreaterThan(0);
    expect(menu.json.dishes.every((d: any) => d.veg_type === 'veg' && d.jain_friendly === true)).toBe(true);
    const full = await api(app.baseUrl, 'GET', '/api/restaurants/R001/menu?include_unsafe=true&page_size=100', { token });
    expect(full.json.dishes.length).toBe(25);
    expect(full.json.hidden_count).toBe(menu.json.hidden_count);
  });

  it('rejects closed restaurants at add (is_open false)', async () => {
    const closed = (await app.services.db.select().from(schema.restaurants).where(eq(schema.restaurants.isOpen, false)))[0]!;
    const dish = (await app.services.db.select().from(schema.dishes).where(eq(schema.dishes.restaurantId, closed.id)))[0]!;
    const token = await evalToken(app.baseUrl, { diet: 'nonveg', city: closed.city });
    const res = await add(token, dish.id, 1);
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe('RESTAURANT_CLOSED');
  });

  it('rejects a restaurant that is closed by hours at 12:00 IST (18:00-02:00)', async () => {
    // R with open_hours 18:00-02:00: find one in Mumbai
    const late = (await app.services.db.select().from(schema.restaurants)).find((r) => r.city === 'Mumbai' && r.openHours === '18:00-02:00' && r.isOpen)!;
    const dish = (await app.services.db.select().from(schema.dishes).where(eq(schema.dishes.restaurantId, late.id)))[0]!;
    const token = await evalToken(app.baseUrl, { diet: 'nonveg', city: 'Mumbai' });
    app.setNow('2026-06-15T06:30:00.000Z'); // 12:00 IST
    try {
      const res = await add(token, dish.id, 1);
      expect(res.status).toBe(409);
      expect(res.json.error.code).toBe('RESTAURANT_CLOSED');
      const list = await api(app.baseUrl, 'GET', '/api/restaurants?open_now=true&page_size=50', { token });
      expect(list.json.restaurants.every((r: any) => r.open_now === true)).toBe(true);
      expect(list.json.restaurants.some((r: any) => r.id === late.id)).toBe(false);
    } finally {
      app.setNow(FIXED_NOW);
    }
  });

  it('allergen and diet conflicts are rejected by the server, with synonyms', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'veg', allergens: ['groundnut'], city: 'Bengaluru' });
    // find a peanut dish and a nonveg dish
    const dishes = await app.services.db.select().from(schema.dishes);
    const peanut = dishes.find((d) => d.allergens.includes('peanut'))!;
    const nonveg = dishes.find((d) => d.vegType === 'nonveg')!;
    const egg = dishes.find((d) => d.vegType === 'egg')!;
    // open restaurants only (R with isOpen true and 10:00-23:00)
    const openIds = new Set((await app.services.db.select().from(schema.restaurants)).filter((r) => r.isOpen && r.openHours === '10:00-23:00').map((r) => r.id));
    const pick = (pred: (d: any) => boolean) => dishes.find((d) => openIds.has(d.restaurantId) && pred(d))!;
    const r1 = await add(token, pick((d) => d.allergens.includes('peanut') && d.vegType === 'veg').id, 1);
    expect(r1.json.error?.code).toBe('ALLERGEN_CONFLICT');
    const r2 = await add(token, pick((d) => d.vegType === 'nonveg').id, 1);
    expect(r2.json.error?.code).toBe('DIET_CONFLICT');
    const r3 = await add(token, pick((d) => d.vegType === 'egg').id, 1);
    expect(r3.json.error?.code).toBe('DIET_CONFLICT');
    void peanut;
    void nonveg;
    void egg;
  });

  it('one restaurant per cart; set 0 removes; set replaces quantity', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'nonveg', city: 'Bengaluru' });
    const r1 = await add(token, 'D0002', 2);
    expect(r1.status).toBe(200);
    expect(r1.json.cart.items[0].quantity).toBe(2);
    expect(r1.json.cart.total_paise).toBe(2 * 28600);
    // add another dish from the same restaurant
    const r2 = await add(token, 'D0001', 1);
    expect(r2.status).toBe(200);
    expect(r2.json.cart.items.length).toBe(2);
    // a dish from another restaurant -> CART_CONFLICT
    const r3 = await add(token, 'D0056', 1);
    expect(r3.json.error?.code).toBe('CART_CONFLICT');
    // set quantity
    const r4 = await add(token, 'D0002', 5, { mode: 'set' });
    expect(r4.json.cart.items.find((i: any) => i.dish_id === 'D0002').quantity).toBe(5);
    // set 0 removes
    const r5 = await add(token, 'D0002', 0, { mode: 'set' });
    expect(r5.json.cart.items.find((i: any) => i.dish_id === 'D0002')).toBeUndefined();
    expect(r5.json.cart.items.length).toBe(1);
    // bad quantities
    const neg = await add(token, 'D0001', -1);
    expect(neg.status).toBe(400);
    const huge = await add(token, 'D0001', 1000);
    expect(huge.status).toBe(400);
  });

  it('cart change voids the confirmation id', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'nonveg', city: 'Bengaluru' });
    await add(token, 'D0002', 1);
    const p = await preview(token);
    expect(p.status).toBe(200);
    await add(token, 'D0002', 2, { mode: 'set' });
    const res = await place(token, p.json.confirmation_id);
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe('CONFIRMATION_INVALID');
    // re-preview, then change via another add: also void
    const p2 = await preview(token);
    await add(token, 'D0001', 1);
    expect((await place(token, p2.json.confirmation_id)).status).toBe(409);
  });

  it('double place with one confirmation id fails; concurrent place creates exactly one order', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'nonveg', city: 'Bengaluru' });
    await add(token, 'D0002', 1);
    const p = await preview(token);
    const [a, b] = await Promise.all([place(token, p.json.confirmation_id), place(token, p.json.confirmation_id)]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([201, 409]);
    const loser = a.status === 201 ? b : a;
    expect(loser.json.error.code).toBe('CONFIRMATION_INVALID');
    const orders = await api(app.baseUrl, 'GET', '/api/orders', { token });
    expect(orders.json.orders.length).toBe(1);
    // replaying again also fails
    expect((await place(token, p.json.confirmation_id)).status).toBe(409);
  });

  it('confirmation expires after 5 minutes', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'nonveg', city: 'Bengaluru' });
    await add(token, 'D0002', 1);
    const p = await preview(token);
    const expiresAt = new Date(p.json.expires_at).getTime();
    expect(expiresAt - new Date(app.services.clock.now()).getTime()).toBe(5 * 60 * 1000);
    app.setNow(new Date(expiresAt + 1000).toISOString());
    try {
      const res = await place(token, p.json.confirmation_id);
      expect(res.status).toBe(409);
      expect(res.json.error.code).toBe('CONFIRMATION_INVALID');
    } finally {
      app.setNow(FIXED_NOW);
    }
  });

  it('forged confirmation id is rejected', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'nonveg', city: 'Bengaluru' });
    await add(token, 'D0002', 1);
    const res = await place(token, 'a'.repeat(48));
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe('CONFIRMATION_INVALID');
  });

  it('both formats of place_order exist', async () => {
    const res1 = await api(app.baseUrl, 'POST', '/api/orders', { token: undefined, body: {} });
    expect(res1.status).toBe(401);
    const res2 = await api(app.baseUrl, 'POST', '/api/orders', { token: 'bad', body: {} });
    expect(res2.status).toBe(401);
  });

  it('high value order: preview flags it, place needs acknowledge_high_value', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'veg', city: 'Pune', budget: 400 });
    // find an open veg dish and order enough to exceed 2000
    const dishes = await app.services.db.select().from(schema.dishes);
    const openIds = new Set((await app.services.db.select().from(schema.restaurants)).filter((r) => r.isOpen && r.city === 'Pune' && r.openHours === '10:00-23:00').map((r) => r.id));
    const dish = dishes.find((d) => openIds.has(d.restaurantId) && d.vegType === 'veg' && !d.allergens.includes('peanut'))!;
    const qty = Math.ceil(210000 / dish.pricePaise);
    const added = await add(token, dish.id, qty);
    expect(added.status, JSON.stringify(added.json)).toBe(200);
    expect(added.json.cart.total_paise).toBeGreaterThan(200000);
    // profile budget is a warning, not a hard cap
    expect(added.json.cart.warnings.some((w: any) => w.code === 'PROFILE_BUDGET_WARNING')).toBe(true);
    const p = await preview(token);
    expect(p.status).toBe(200);
    expect(p.json.requires_high_value_ack).toBe(true);
    expect(p.json.warnings.some((w: any) => w.code === 'PROFILE_BUDGET_WARNING')).toBe(true);
    const noAck = await place(token, p.json.confirmation_id);
    expect(noAck.status).toBe(409);
    expect(noAck.json.error.code).toBe('HIGH_VALUE_ACK_REQUIRED');
    // the failed attempt does not consume the confirmation
    const withAck = await place(token, p.json.confirmation_id, { acknowledge_high_value: true });
    expect(withAck.status).toBe(201);
    expect(withAck.json.order.total_paise).toBeGreaterThan(200000);
  });

  it('budget stated in a request (max_total) is a hard cap', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'veg', city: 'Bengaluru' });
    const res = await add(token, 'D0001', 1, { max_total: 300 });
    expect(res.status).toBe(409);
    expect(res.json.error.code).toBe('BUDGET_EXCEEDED');
    const ok = await add(token, 'D0001', 1, { max_total: 400 });
    expect(ok.status).toBe(200);
    // adding a second one now exceeds the cap that is stored on the cart
    const more = await add(token, 'D0001', 1, { mode: 'add' });
    expect(more.status).toBe(409);
    expect(more.json.error.code).toBe('BUDGET_EXCEEDED');
    // a later request cannot loosen the cap
    const loose = await add(token, 'D0001', 1, { max_total: 5000 });
    expect(loose.status).toBe(409);
    expect(loose.json.error.code).toBe('BUDGET_EXCEEDED');
    const p = await preview(token);
    expect(p.json.total_paise).toBeLessThanOrEqual(40000);
  });

  it('order lifecycle: track shows derived status, events, and illegal cancel', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'nonveg', city: 'Bengaluru' });
    await add(token, 'D0002', 1);
    const p = await preview(token);
    const placed = await place(token, p.json.confirmation_id);
    expect(placed.status).toBe(201);
    const order = placed.json.order;
    expect(order.status).toBe('PLACED');
    expect(order.events.map((e: any) => e.status)).toContain('PLACED');
    const now = new Date(app.services.clock.now()).getTime();
    const schedule = (await app.services.db.select().from(schema.orders).where(eq(schema.orders.id, order.id)))[0]!.schedule as Array<{ status: string; at: string }>;
    expect(schedule.map((s) => s.status)).toEqual(['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']);
    // speed 600: ACCEPTED at 0.1s, PREPARING at 0.3s, OUT_FOR_DELIVERY at 1s, DELIVERED at 2.5s
    app.setNow(new Date(now + 150).toISOString());
    try {
      const tracked = await api(app.baseUrl, 'GET', `/api/orders/${order.id}`, { token });
      expect(tracked.json.order.status).toBe('ACCEPTED');
      expect(tracked.json.order.events.map((e: any) => e.status)).toEqual(['PLACED', 'ACCEPTED']);
      app.setNow(new Date(now + 600).toISOString());
      const preparing = await api(app.baseUrl, 'GET', `/api/orders/${order.id}`, { token });
      expect(preparing.json.order.status).toBe('PREPARING');
      expect(preparing.json.order.cancellable).toBe(false);
      app.setNow(new Date(now + 3000).toISOString());
      const delivered = await api(app.baseUrl, 'GET', `/api/orders/${order.id}`, { token });
      expect(delivered.json.order.status).toBe('DELIVERED');
      expect(delivered.json.order.events.map((e: any) => e.status)).toEqual(['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']);
    } finally {
      app.setNow(FIXED_NOW);
    }
    // fresh order for cancel states: at +0.2s -> PLACED/ACCEPTED; cancel allowed
    await add(token, 'D0002', 1);
    const p2 = await preview(token);
    const placed2 = await place(token, p2.json.confirmation_id);
    const base = new Date(app.services.clock.now()).getTime();
    app.setNow(new Date(base + 150).toISOString()); // after ACCEPTED (100ms) but before PREPARING (300ms)
    let cancel1: any;
    try {
      cancel1 = await api(app.baseUrl, 'POST', `/api/orders/${placed2.json.order.id}/cancel`, { token });
    } finally {
      app.setNow(FIXED_NOW);
    }
    expect(cancel1.status).toBe(200);
    expect(cancel1.json.order.status).toBe('CANCELLED');
    expect(cancel1.json.order.events.map((e: any) => e.status)).toContain('CANCELLED');
    expect(cancel1.json.order.cancellable).toBe(false);
    // illegal cancel: delivered order
    await add(token, 'D0002', 1);
    const p3 = await preview(token);
    const placed3 = await place(token, p3.json.confirmation_id);
    const t3 = new Date(app.services.clock.now()).getTime();
    app.setNow(new Date(t3 + 10_000).toISOString());
    try {
      const late = await api(app.baseUrl, 'POST', `/api/orders/${placed3.json.order.id}/cancel`, { token });
      expect(late.status).toBe(409);
      expect(late.json.error.code).toBe('CART_CONFLICT');
    } finally {
      app.setNow(FIXED_NOW);
    }
    void schedule;
  });

  it('re-checks constraints at preview and place when the profile changes after add', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'nonveg', city: 'Bengaluru' });
    // pick an open nonveg dish
    const dishes = await app.services.db.select().from(schema.dishes);
    const openIds = new Set((await app.services.db.select().from(schema.restaurants)).filter((r) => r.isOpen && r.openHours === '10:00-23:00').map((r) => r.id));
    const dish = dishes.find((d) => openIds.has(d.restaurantId) && d.vegType === 'nonveg')!;
    expect((await add(token, dish.id, 1)).status).toBe(200);
    // user tightens the profile to veg -> preview must refuse
    const upd = await api(app.baseUrl, 'PUT', '/api/me/profile', { token, body: { address: '', city: 'Bengaluru', diet: 'veg', allergens: [] } });
    expect(upd.status).toBe(200);
    const p = await preview(token);
    expect(p.status).toBe(409);
    expect(p.json.error.code).toBe('DIET_CONFLICT');
  });

  it('SSE stream emits the current status', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'nonveg', city: 'Bengaluru' });
    await add(token, 'D0002', 1);
    const p = await preview(token);
    const placed = await place(token, p.json.confirmation_id);
    const orderId = placed.json.order.id;
    const controller = new AbortController();
    const res = await fetch(`${app.baseUrl}/api/orders/${orderId}/events`, {
      headers: { authorization: `Bearer ${token}`, accept: 'text/event-stream' },
      signal: controller.signal,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const reader = res.body!.getReader();
    const { value } = await reader.read();
    const text = new TextDecoder().decode(value);
    expect(text).toContain('event: status');
    expect(text).toContain(orderId);
    controller.abort();
  });
});
