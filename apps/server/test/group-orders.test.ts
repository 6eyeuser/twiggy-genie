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

    // friends join and add dishes without logging in
    const ashaJoin = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/join`, {
      body: { participant_name: 'Asha', diet: 'nonveg', allergens: [] },
    });
    expect(ashaJoin.status).toBe(201);
    const ashaHeaders = { 'x-group-guest-token': ashaJoin.json.token as string };
    const added1 = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/items`, {
      headers: ashaHeaders,
      body: { dish_id: dishA.id, quantity: 2 },
    });
    expect(added1.status).toBe(201);
    const raviJoin = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/join`, {
      body: { participant_name: 'Ravi', diet: 'nonveg', allergens: [] },
    });
    expect(raviJoin.status).toBe(201);
    const added2 = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/items`, {
      headers: { 'x-group-guest-token': raviJoin.json.token as string },
      body: { dish_id: dishB.id, quantity: 1 },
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
    const badJoin = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/join`, {
      body: { participant_name: '   ', diet: 'nonveg', allergens: [] },
    });
    expect(badJoin.status).toBe(400);
    const badQty = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/items`, {
      headers: ashaHeaders,
      body: { dish_id: dishA.id, quantity: 0 },
    });
    expect(badQty.status).toBe(400);
    const foreign = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/items`, {
      headers: ashaHeaders,
      body: { dish_id: otherDishId, quantity: 1 },
    });
    expect(foreign.status).toBe(409);

    // remove one item
    const itemId = added1.json.item.id as string;
    const removed = await api(app.baseUrl, 'DELETE', `/api/group-orders/${code}/items/${itemId}`, {
      headers: ashaHeaders,
    });
    expect(removed.status).toBe(200);
    expect(removed.json.items).toHaveLength(1);

    // only the host can lock, preview and confirm
    const otherToken = await evalToken(app.baseUrl, { diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 5000 });
    const notHost = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/lock`, { token: otherToken, body: {} });
    expect(notHost.status).toBe(403);

    const locked = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/lock`, { token, body: {} });
    expect(locked.status).toBe(200);
    expect(locked.json.status).toBe('locked');
    const previewed = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/preview`, { token, body: {} });
    expect(previewed.status).toBe(200);
    expect(previewed.json.preview.confirmation_id).toBeTruthy();
    expect(previewed.json.preview.restaurant.id).toBe(restaurantId);
    expect(previewed.json.preview.items).toHaveLength(1);
    expect(previewed.json.preview.items[0].quantity).toBe(1);
    const checkout = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/confirm`, {
      token,
      body: { confirmation_id: previewed.json.preview.confirmation_id },
    });
    expect(checkout.status).toBe(200);
    expect(checkout.json.status).toBe('placed');
    expect(checkout.json.group?.status ?? checkout.json.status).toBe('placed');

    // closed group rejects new items
    const after = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/items`, {
      headers: ashaHeaders,
      body: { dish_id: dishA.id, quantity: 1 },
    });
    expect(after.status).toBe(409);

    // unknown code
    const missing = await api(app.baseUrl, 'GET', '/api/group-orders/ZZZZZ9');
    expect(missing.status).toBe(404);
  });

  it('locks and places a real order shared with logged-in participants and hides it from outsiders', async () => {
    const hostToken = await evalToken(app.baseUrl, { diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 5000 });
    const participantToken = await evalToken(app.baseUrl, { diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 5000 });
    const outsiderToken = await evalToken(app.baseUrl, { diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 5000 });
    const s = app.services as any;
    const participant = await s.resolveToken(participantToken);

    const created = await api(app.baseUrl, 'POST', '/api/group-orders', { token: hostToken, body: { restaurant_id: restaurantId } });
    expect(created.status).toBe(201);
    const code = created.json.code as string;

    const joined = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/items`, {
      token: participantToken,
      body: { participant_name: 'Meera', dish_id: dishA.id, quantity: 2 },
    });
    expect(joined.status).toBe(201);
    expect(joined.json.logged_in).toBe(true);
    expect(joined.json.is_host).toBe(false);
    expect(joined.json.my_share_paise).toBe(dishA.price_paise * 2);
    expect(joined.json.my_items).toHaveLength(1);
    expect(joined.json.item.participant_user_id).toBe(participant.id);

    const joinedAnon = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/join`, {
      body: { participant_name: 'Asha', diet: 'nonveg', allergens: [] },
    });
    expect(joinedAnon.status).toBe(201);
    const anon = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/items`, {
      headers: { 'x-group-guest-token': joinedAnon.json.token as string },
      body: { dish_id: dishB.id, quantity: 1 },
    });
    expect(anon.status).toBe(201);

    const asParticipant = await api(app.baseUrl, 'GET', `/api/group-orders/${code}`, { token: participantToken });
    expect(asParticipant.status).toBe(200);
    expect(asParticipant.json.logged_in).toBe(true);
    expect(asParticipant.json.is_host).toBe(false);
    expect(asParticipant.json.participant_count).toBe(2);
    expect(asParticipant.json.my_items).toHaveLength(1);
    expect(asParticipant.json.my_share_paise).toBe(dishA.price_paise * 2);
    expect(asParticipant.json.placed_order_id).toBeNull();

    const asAnon = await api(app.baseUrl, 'GET', `/api/group-orders/${code}`);
    expect(asAnon.json.logged_in).toBe(false);
    expect(asAnon.json.my_items).toHaveLength(0);
    expect(asAnon.json.my_share_paise).toBe(0);

    // Only the host can lock; after locking no more items are accepted.
    const participantLock = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/lock`, { token: participantToken, body: {} });
    expect(participantLock.status).toBe(403);
    const locked = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/lock`, { token: hostToken, body: {} });
    expect(locked.status).toBe(200);
    expect(locked.json.status).toBe('locked');
    const lockedAgain = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/lock`, { token: hostToken, body: {} });
    expect(lockedAgain.status).toBe(200);
    expect(lockedAgain.json.status).toBe('locked');
    const afterLock = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/items`, {
      token: participantToken,
      body: { dish_id: dishA.id, quantity: 1 },
    });
    expect(afterLock.status).toBe(409);

    const hostPreview = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/preview`, { token: hostToken, body: {} });
    expect(hostPreview.status).toBe(200);
    const confirmationId = hostPreview.json.preview.confirmation_id as string;
    expect(confirmationId).toBeTruthy();
    const badConfirm = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/confirm`, {
      token: hostToken,
      body: { confirmation_id: 'not-the-real-id' },
    });
    expect(badConfirm.status).toBe(409);
    const checkout = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/confirm`, {
      token: hostToken,
      body: { confirmation_id: confirmationId },
    });
    expect(checkout.status).toBe(200);
    expect(checkout.json.status).toBe('placed');
    expect(checkout.json.group.status).toBe('placed');
    expect(checkout.json.placed_order_id).toBeTruthy();
    expect(checkout.json.order_id).toBe(checkout.json.placed_order_id);
    expect(checkout.json.order.id).toBe(checkout.json.placed_order_id);
    const orderId = checkout.json.placed_order_id as string;

    const participantTrack = await api(app.baseUrl, 'GET', `/api/orders/${orderId}`, { token: participantToken });
    expect(participantTrack.status).toBe(200);
    expect(participantTrack.json.order.is_group_order).toBe(true);
    expect(participantTrack.json.order.is_host).toBe(false);
    expect(participantTrack.json.order.group.code).toBe(code);
    expect(participantTrack.json.order.group.is_host).toBe(false);
    expect(participantTrack.json.order.my_share_paise).toBe(dishA.price_paise * 2);
    expect(participantTrack.json.order.cancellable).toBe(false);

    const hostTrack = await api(app.baseUrl, 'GET', `/api/orders/${orderId}`, { token: hostToken });
    expect(hostTrack.status).toBe(200);
    expect(hostTrack.json.order.is_group_order).toBe(true);
    expect(hostTrack.json.order.is_host).toBe(true);
    expect(hostTrack.json.order.group.is_host).toBe(true);

    const participantList = await api(app.baseUrl, 'GET', '/api/orders', { token: participantToken });
    expect(participantList.status).toBe(200);
    const participantOrder = participantList.json.orders.find((o: any) => o.id === orderId);
    expect(participantOrder).toBeTruthy();
    expect(participantOrder.is_group_order).toBe(true);
    expect(participantOrder.group.code).toBe(code);
    expect(participantOrder.my_share_paise).toBe(dishA.price_paise * 2);

    const outsiderTrack = await api(app.baseUrl, 'GET', `/api/orders/${orderId}`, { token: outsiderToken });
    expect(outsiderTrack.status).toBe(404);
    const outsiderList = await api(app.baseUrl, 'GET', '/api/orders', { token: outsiderToken });
    expect(outsiderList.status).toBe(200);
    expect(outsiderList.json.orders.some((o: any) => o.id === orderId)).toBe(false);
    const participantCancel = await api(app.baseUrl, 'POST', `/api/orders/${orderId}/cancel`, { token: participantToken, body: {} });
    expect(participantCancel.status).toBe(404);

    // Confirming the same placed group again is idempotent and never places a second order.
    const secondCheckout = await api(app.baseUrl, 'POST', `/api/group-orders/${code}/confirm`, {
      token: hostToken,
      body: { confirmation_id: confirmationId },
    });
    expect(secondCheckout.status).toBe(200);
    expect(secondCheckout.json.placed_order_id).toBe(orderId);
    const allOrders = await api(app.baseUrl, 'GET', '/api/orders', { token: hostToken });
    expect(allOrders.json.orders.filter((o: any) => o.id === orderId)).toHaveLength(1);
  });
});
