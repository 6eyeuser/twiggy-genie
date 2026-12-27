import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, createTestApp, evalToken, type TestApp } from './helpers';

describe('group orders', () => {
  let app: TestApp;
  let token: string;
  let userId: string;
  let restaurantId: string;
  let dishA: { id: string; name: string; price_paise: number };
  let dishB: { id: string; name: string; price_paise: number };
  let otherDishId: string;

  beforeAll(async () => {
    app = await createTestApp();
    token = await evalToken(app.baseUrl, { diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 5000 });
    const s = app.services as any;
    const user = await s.resolveToken(token);
    userId = user.id;
    const found = await s.searchRestaurants(userId, { city: 'Bengaluru', open_now: true, page_size: 10 });
    const r = found.restaurants[0];
    restaurantId = r.id;
    const menu = await s.getMenu(userId, { restaurant_id: restaurantId, include_unsafe: true, page_size: 100 });
    dishA = menu.dishes[0];
    dishB = menu.dishes[1];
    // dish from another restaurant
    const other = found.restaurants.find((x: any) => x.id !== restaurantId) ?? (await s.searchRestaurants(userId, { city: 'Mumbai', open_now: true, page_size: 1 })).restaurants[0];
    const otherMenu = await s.getMenu(userId, { restaurant_id: other.id, include_unsafe: true, page_size: 10 });
    otherDishId = otherMenu.dishes[0].id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates a public group order, collects items, rejects invalid input and checks out into the host cart', async () => {
    const created = await api(app.baseUrl, 'POST', '/api/group-orders', { token, body: { restaurant_id: restaurantId } });
    expect(created.status).toBe(201);
    const code = created.json.code as string;
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    expect(created.json.status).toBe('open');
    expect(created.json.is_host).toBe(true);
    expect(created.json.restaurant_name).toBeTruthy();
    expect(Array.isArray(created.json.menu)).toBe(true);
    expect(created.json.menu.some((d: any) => d.id === dishA.id)).toBe(true);

    // public read without auth
    const pub = await api(app.baseUrl, 'GET', `/api/group-orders/${code}`);
    expect(pub.status).toBe(200);
    expect(pub.json.is_host).toBe(false);
    expect(pub.json.participants).toEqual([]);

    // friends add dishes without logging in
    const added1 = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/items`, {
      body: { participant_name: 'Asha', dish_id: dishA.id, quantity: 2 },
    });
    expect(added1.status).toBe(201);
    const added2 = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/items`, {
      body: { participant_name: 'Ravi', dish_id: dishB.id, quantity: 1 },
    });
    expect(added2.status).toBe(201);
    expect(added2.json.participants).toHaveLength(2);
    const expectedSubtotal = dishA.price_paise * 2 + dishB.price_paise;
    expect(added2.json.subtotal_paise).toBe(expectedSubtotal);
    expect(added2.json.grand_total_paise).toBe(expectedSubtotal);
    expect(added2.json.total_paise).toBe(expectedSubtotal);
    const asha = added2.json.participants.find((p: any) => p.participant_name === 'Asha');
    expect(asha.subtotal_paise).toBe(dishA.price_paise * 2);
    expect(asha.items[0].quantity).toBe(2);

    // invalid participant, quantity, foreign dish
    const badName = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/items`, {
      body: { participant_name: '   ', dish_id: dishA.id, quantity: 1 },
    });
    expect(badName.status).toBe(400);
    const badQty = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/items`, {
      body: { participant_name: 'Asha', dish_id: dishA.id, quantity: 0 },
    });
    expect(badQty.status).toBe(400);
    const foreign = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/items`, {
      body: { participant_name: 'Asha', dish_id: otherDishId, quantity: 1 },
    });
    expect(foreign.status).toBe(409);

    // remove one item
    const itemId = added1.json.item.id as string;
    const removed = await api(app.baseUrl, 'DELETE', `/api/group-orders/${code}/items/${itemId}`);
    expect(removed.status).toBe(200);
    expect(removed.json.items).toHaveLength(1);

    // only the host can check out
    const otherToken = await evalToken(app.baseUrl, { diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 5000 });
    const notHost = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/checkout`, { token: otherToken, body: {} });
    expect(notHost.status).toBe(403);

    const checkout = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/checkout`, { token, body: {} });
    expect(checkout.status).toBe(200);
    expect(checkout.json.status).toBe('placed');
    expect(checkout.json.group?.status ?? checkout.json.status).toBe('placed');
    expect(checkout.json.cart?.restaurant_id).toBe(restaurantId);
    expect(checkout.json.cart?.items).toHaveLength(1);
    expect(checkout.json.cart?.items[0].quantity).toBe(1);

    // closed group rejects new items
    const after = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/items`, {
      body: { participant_name: 'Asha', dish_id: dishA.id, quantity: 1 },
    });
    expect(after.status).toBe(409);

    // unknown code
    const missing = await api(app.baseUrl, 'GET', '/api/group-orders/ZZZZZ9');
    expect(missing.status).toBe(404);
  });
});
