import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, createTestApp, evalToken, hasData, type TestApp } from './helpers';

describe.skipIf(!hasData)('Phase 3: auth, profile, eval token', () => {
  let app: TestApp;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('POST /api/eval/token returns a bearer token for a fresh isolated user', async () => {
    const res = await api(app.baseUrl, 'POST', '/api/eval/token', {
      body: { diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 },
    });
    expect(res.status).toBe(200);
    expect(Object.keys(res.json)).toEqual(['token']);
    expect(res.json.token).toMatch(/^twg_/);
    const me = await api(app.baseUrl, 'GET', '/api/me', { token: res.json.token });
    expect(me.status).toBe(200);
    expect(me.json.profile.diet).toBe('veg');
    expect(me.json.profile.city).toBe('Bengaluru');
    expect(me.json.profile.allergens).toEqual(['peanut']);
    expect(me.json.profile.default_budget).toBe(500);
    expect(me.json.profile.lat).toBeTypeOf('number');
    // a second call creates a different user
    const second = await evalToken(app.baseUrl, { diet: 'jain', city: 'Mumbai' });
    expect(second).not.toBe(res.json.token);
    const me2 = await api(app.baseUrl, 'GET', '/api/me', { token: second });
    expect(me2.json.user.id).not.toBe(me.json.user.id);
  });

  it('rejects bad eval token input with 400', async () => {
    for (const body of [
      { diet: 'keto', allergens: [], city: 'Pune' },
      { diet: 'veg', allergens: [], city: '' },
      { diet: 'veg', allergens: 'peanut', city: 'Pune' },
      { diet: 'veg', allergens: [], city: 'Pune', budget: -5 },
      { diet: 'veg', allergens: [], city: 'Pune', extra: 1 },
      {},
    ]) {
      const res = await api(app.baseUrl, 'POST', '/api/eval/token', { body });
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
  });

  it('signs up, logs in, updates profile with all four diets', async () => {
    const email = `user${Date.now()}@example.com`;
    const signup = await api(app.baseUrl, 'POST', '/api/auth/signup', { body: { email, password: 'password123', name: 'Test User' } });
    expect(signup.status).toBe(201);
    expect(signup.json.token).toMatch(/^tws_/);
    const dup = await api(app.baseUrl, 'POST', '/api/auth/signup', { body: { email, password: 'password123', name: 'Test User' } });
    expect(dup.status).toBe(409);
    expect(dup.json.error.code).toBe('EMAIL_TAKEN');
    const badLogin = await api(app.baseUrl, 'POST', '/api/auth/login', { body: { email, password: 'wrongpassword' } });
    expect(badLogin.status).toBe(401);
    const login = await api(app.baseUrl, 'POST', '/api/auth/login', { body: { email, password: 'password123' } });
    expect(login.status).toBe(200);
    const token = login.json.token;
    for (const diet of ['veg', 'jain', 'eggetarian', 'nonveg']) {
      const upd = await api(app.baseUrl, 'PUT', '/api/me/profile', {
        token,
        body: { address: '12 MG Road', city: 'Delhi', diet, allergens: ['milk'].slice(0, diet === 'jain' ? 1 : 0), default_budget: 400 },
      });
      expect(upd.status, diet).toBe(200);
      expect(upd.json.profile.diet).toBe(diet);
      expect(upd.json.profile.city).toBe('Delhi');
      expect(upd.json.profile.lat).toBeTypeOf('number');
    }
    const invalid = await api(app.baseUrl, 'PUT', '/api/me/profile', { token, body: { diet: 'keto', city: 'Delhi' } });
    expect(invalid.status).toBe(400);
    const logout = await api(app.baseUrl, 'POST', '/api/auth/logout', { token });
    expect(logout.status).toBe(200);
    const afterLogout = await api(app.baseUrl, 'GET', '/api/me', { token });
    expect(afterLogout.status).toBe(401);
  });

  it('creates, lists and revokes API tokens (hashed at rest)', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'veg', city: 'Pune' });
    const created = await api(app.baseUrl, 'POST', '/api/tokens', { token, body: { name: 'laptop' } });
    expect(created.status).toBe(201);
    expect(created.json.token).toMatch(/^twg_/);
    const listed = await api(app.baseUrl, 'GET', '/api/tokens', { token });
    expect(listed.status).toBe(200);
    const mine = listed.json.tokens.find((t: any) => t.id === created.json.id);
    expect(mine).toBeTruthy();
    expect(JSON.stringify(listed.json)).not.toContain(created.json.token);
    // the new token works as a bearer token
    expect((await api(app.baseUrl, 'GET', '/api/me', { token: created.json.token })).status).toBe(200);
    const revoked = await api(app.baseUrl, 'DELETE', `/api/tokens/${created.json.id}`, { token });
    expect(revoked.status).toBe(200);
    expect((await api(app.baseUrl, 'GET', '/api/me', { token: created.json.token })).status).toBe(401);
  });

  it('user A cannot read or change anything of user B', async () => {
    const tokenA = await evalToken(app.baseUrl, { diet: 'veg', city: 'Bengaluru' });
    const tokenB = await evalToken(app.baseUrl, { diet: 'nonveg', city: 'Mumbai' });
    // B adds an item and places an order
    const add = await api(app.baseUrl, 'POST', '/api/cart/items', { token: tokenB, body: { dish_id: 'D0002', quantity: 1 } });
    expect(add.status).toBe(200);
    const cartA = await api(app.baseUrl, 'GET', '/api/cart', { token: tokenA });
    expect(cartA.json.cart.items).toEqual([]);
    const preview = await api(app.baseUrl, 'POST', '/api/orders/preview', { token: tokenB, body: {} });
    expect(preview.status).toBe(200);
    const placed = await api(app.baseUrl, 'POST', '/api/orders', { token: tokenB, body: { confirmation_id: preview.json.confirmation_id } });
    expect(placed.status).toBe(201);
    const orderId = placed.json.order.id;
    // A cannot read, track, cancel or stream B's order
    expect((await api(app.baseUrl, 'GET', `/api/orders/${orderId}`, { token: tokenA })).status).toBe(404);
    expect((await api(app.baseUrl, 'POST', `/api/orders/${orderId}/cancel`, { token: tokenA })).status).toBe(404);
    expect((await api(app.baseUrl, 'GET', `/api/orders/${orderId}/events`, { token: tokenA })).status).toBe(404);
    expect((await api(app.baseUrl, 'GET', '/api/orders', { token: tokenA })).json.orders).toEqual([]);
    // A cannot use B's confirmation id or cart
    const addA = await api(app.baseUrl, 'POST', '/api/cart/items', { token: tokenA, body: { dish_id: 'D0001', quantity: 1 } });
    expect(addA.status).toBe(200);
    const misuse = await api(app.baseUrl, 'POST', '/api/orders', { token: tokenA, body: { confirmation_id: preview.json.confirmation_id } });
    expect(misuse.status).toBe(409);
    expect(misuse.json.error.code).toBe('CONFIRMATION_INVALID');
    // A cannot revoke B's token or read B's profile
    const tokensB = await api(app.baseUrl, 'GET', '/api/tokens', { token: tokenB });
    const anyTokenId = tokensB.json.tokens[0].id;
    expect((await api(app.baseUrl, 'DELETE', `/api/tokens/${anyTokenId}`, { token: tokenA })).status).toBe(404);
    const meB = await api(app.baseUrl, 'GET', '/api/me', { token: tokenB });
    const meA = await api(app.baseUrl, 'GET', '/api/me', { token: tokenA });
    expect(meA.json.user.id).not.toBe(meB.json.user.id);
  });

  it('requires a bearer token on protected routes and rejects garbage tokens', async () => {
    expect((await api(app.baseUrl, 'GET', '/api/me')).status).toBe(401);
    expect((await api(app.baseUrl, 'GET', '/api/me', { token: 'twg_not_a_real_token' })).status).toBe(401);
    expect((await api(app.baseUrl, 'GET', '/api/cart', { token: 'garbage' })).status).toBe(401);
  });

  it('GET /api/agent/quota returns quota and enforces per-user rate limits', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'veg', city: 'Delhi' });
    // first call should succeed with quota info
    const first = await api(app.baseUrl, 'GET', '/api/agent/quota', { token });
    expect(first.status).toBe(200);
    expect(first.json.ok).toBe(true);
    expect(typeof first.json.remaining_minute).toBe('number');
    expect(typeof first.json.remaining_day).toBe('number');

    // consume the per-minute quota (default 30/min)
    for (let i = 0; i < 30; i++) {
      const r = await api(app.baseUrl, 'GET', '/api/agent/quota', { token });
      if (r.status === 429) break;
      expect(r.status).toBe(200);
    }
    // the next call should be rate-limited
    const overMinute = await api(app.baseUrl, 'GET', '/api/agent/quota', { token });
    expect(overMinute.status).toBe(429);
    expect(overMinute.json.error.code).toBe('RATE_LIMITED');
    expect(overMinute.json.scope).toBe('minute');
    expect(overMinute.json.retry_after_minutes).toBeTypeOf('number');

    // different user should still have quota
    const otherToken = await evalToken(app.baseUrl, { diet: 'nonveg', city: 'Mumbai' });
    const other = await api(app.baseUrl, 'GET', '/api/agent/quota', { token: otherToken });
    expect(other.status).toBe(200);
    expect(other.json.ok).toBe(true);
  });
});
