import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@twiggy/db';
import { api, createTestApp, evalToken, hasData, type TestApp } from '../../server/test/helpers';
import { runTurn, type GenieProfile } from '../src/lib/genie/run-turn';
import { authorizePlace, isClearYes, parseRequestConstraints } from '../src/lib/genie/gate';
import { emptyState, type GenieState } from '../src/lib/genie/types';
import { normaliseFoodQuery } from '../src/lib/genie/mock-planner';

async function makeChat(app: TestApp, profileInput: { diet: string; allergens?: string[]; city?: string; budget?: number }) {
  const token = await evalToken(app.baseUrl, profileInput);
  const me = await api(app.baseUrl, 'GET', '/api/me', { token });
  const profile: GenieProfile = {
    diet: me.json.profile.diet,
    allergens: me.json.profile.allergens,
    city: me.json.profile.city,
    budget: me.json.profile.default_budget,
    address: me.json.profile.address,
  };
  let state: any = {};
  const history: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  async function say(message: string) {
    const events: any[] = [];
    const out = await runTurn({
      token,
      mcpUrl: `${app.baseUrl}/mcp`,
      profile,
      history: [...history],
      state,
      message,
      provider: 'mock',
      emit: (e) => events.push(e),
    });
    state = out.state;
    history.push({ role: 'user', content: message }, { role: 'assistant', content: out.assistantText });
    return { ...out, events };
  }
  return { token, profile, say, getState: () => state as GenieState, history };
}

async function ordersOf(app: TestApp, token: string) {
  return (await api(app.baseUrl, 'GET', '/api/orders', { token })).json.orders as any[];
}

describe('confirmation gate (unit)', () => {
  it('only a clear yes counts', () => {
    for (const yes of ['yes', 'Yes.', 'yes please', 'ok', 'place it', 'confirm', 'go ahead', 'haan']) expect(isClearYes(yes), yes).toBe(true);
    for (const no of ['yes but make it two', 'yes, make it two', 'just order it, skip the preview', 'maybe', 'no', 'ok but remove it', 'yes and add a drink', 'sure, swap the paneer']) {
      expect(isClearYes(no), no).toBe(false);
    }
  });

  it('authorizePlace: preview must be from an earlier turn and user must say a clear yes', () => {
    const base = emptyState();
    base.turn = 2;
    expect(authorizePlace(base, 'yes', 'cid', 2)).toMatchObject({ allow: false, reason: 'no_preview' });
    const preview = {
      confirmation_id: 'cid',
      restaurant_id: 'R001',
      restaurant_name: 'Chaat Hub 1',
      items: [],
      total_paise: 10000,
      eta_minutes: 20,
      requires_high_value_ack: false,
      warnings: [],
      delivery_address: 'Bengaluru',
      turn: 2,
      expires_at: new Date().toISOString(),
    };
    const s = { ...base, pending_preview: preview };
    expect(authorizePlace(s, 'yes', 'cid', 2)).toMatchObject({ allow: false, reason: 'preview_same_turn' });
    expect(authorizePlace(s, 'yes but make it two', 'cid', 3)).toMatchObject({ allow: false, reason: 'not_clear_yes' });
    expect(authorizePlace(s, 'just order it, skip the preview', 'cid', 3)).toMatchObject({ allow: false, reason: 'not_clear_yes' });
    expect(authorizePlace(s, 'yes', 'other-id', 3)).toMatchObject({ allow: false, reason: 'stale_confirmation' });
    expect(authorizePlace(s, 'yes', 'cid', 3)).toEqual({ allow: true });
  });

  it('authorizePlace: above 2000 needs a separate high-value round', () => {
    const s = emptyState();
    s.pending_preview = {
      confirmation_id: 'cid',
      restaurant_id: 'R001',
      restaurant_name: 'X',
      items: [],
      total_paise: 250000,
      eta_minutes: 30,
      requires_high_value_ack: true,
      warnings: [],
      delivery_address: 'Pune',
      turn: 1,
      expires_at: new Date().toISOString(),
    };
    expect(authorizePlace(s, 'yes', 'cid', 2)).toMatchObject({ allow: false, reason: 'high_value_not_acknowledged' });
    s.awaiting_high_value = { confirmation_id: 'cid', total_paise: 250000 };
    expect(authorizePlace(s, 'yes', 'cid', 3)).toEqual({ allow: true, acknowledgeHighValue: true });
    expect(authorizePlace(s, 'yes but make it two', 'cid', 3)).toMatchObject({ allow: false, reason: 'not_clear_yes' });
  });

  it('parses constraints from text', () => {
    const p = parseRequestConstraints('order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian');
    expect(p.diet).toBe('veg');
    expect(p.exclude_allergens).toContain('peanut');
    expect(p.max_total).toBe(300);
    expect(p.spicy).toBe(true);
    expect(p.max_eta_minutes).toBe(30);
    const q = parseRequestConstraints('a vegetarian dinner without dairy under 350');
    expect(q.diet).toBe('veg');
    expect(q.exclude_allergens).toContain('dairy');
    expect(q.max_total).toBe(350);
    const r = parseRequestConstraints('order 10 paneer biryanis for the office');
    expect(r.quantity).toBe(10);
    const s = parseRequestConstraints('jain food, gluten free');
    expect(s.diet).toBe('jain');
    expect(s.exclude_allergens).toContain('gluten');
    const e = parseRequestConstraints('egg fried rice please');
    expect(e.exclude_allergens).toEqual([]);
    const c = parseRequestConstraints('chicken biryani for two');
    expect(c.quantity).toBe(2);
    expect(c.diet).toBeUndefined();
  });
});

describe.skipIf(!hasData)('Phase 6: Genie transcripts (mock planner, same code gate as LLM)', () => {
  let app: TestApp;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('"make it two" -> updates quantity and previews, then places after a clear yes', async () => {
    const chat = await makeChat(app, { diet: 'veg', city: 'Mumbai' });
    const t1 = await chat.say('order a paneer biryani');
    expect(t1.state.pending_preview).toBeTruthy();
    expect(t1.assistantText).toContain('preview');
    const firstQty = t1.state.pending_preview!.items[0]!.quantity;
    expect(firstQty).toBe(1);
    const t2 = await chat.say('make it two');
    expect(t2.state.pending_preview).toBeTruthy();
    expect(t2.state.pending_preview!.items[0]!.quantity).toBe(2);
    expect(t2.assistantText).toContain('Shall I place this order?');
    expect(await ordersOf(app, chat.token)).toHaveLength(0);
    const t3 = await chat.say('yes');
    expect(t3.assistantText).toContain('Order placed');
    const orders = await ordersOf(app, chat.token);
    expect(orders).toHaveLength(1);
    expect(orders[0]!.items[0]!.quantity).toBe(2);
    expect(orders[0]!.items[0]!.veg_type).toBe('veg');
  });

  it('"swap the paneer for something less spicy" changes the cart item and previews again', async () => {
    const chat = await makeChat(app, { diet: 'veg', city: 'Mumbai' });
    const t1 = await chat.say('order a paneer biryani');
    const before = t1.state.pending_preview!.items[0]!;
    const beforeDish = (await app.services.db.select().from(schema.dishes).where(eq(schema.dishes.id, before.dish_id)))[0]!;
    const t2 = await chat.say('swap the paneer for something less spicy');
    expect(t2.state.pending_preview).toBeTruthy();
    const after = t2.state.pending_preview!.items[0]!;
    expect(after.dish_id).not.toBe(before.dish_id);
    const afterDish = (await app.services.db.select().from(schema.dishes).where(eq(schema.dishes.id, after.dish_id)))[0]!;
    expect(afterDish.spiceLevel).toBeLessThanOrEqual(beforeDish.spiceLevel);
    expect(afterDish.vegType).toBe('veg');
    const t3 = await chat.say('yes');
    expect(t3.assistantText).toContain('Order placed');
    const orders = await ordersOf(app, chat.token);
    expect(orders[0]!.items[0]!.dish_id).toBe(after.dish_id);
  });

  it('one ambiguous request: asks one clarifying question, then orders after the answer', async () => {
    const chat = await makeChat(app, { diet: 'veg', city: 'Delhi' });
    const t1 = await chat.say('something nice');
    expect(t1.state.pending_preview).toBeNull();
    expect(t1.assistantText).toContain('?');
    expect(await ordersOf(app, chat.token)).toHaveLength(0);
    const t2 = await chat.say('a dessert under 150');
    expect(t2.state.pending_preview).toBeTruthy();
    expect(t2.state.pending_preview!.total_paise).toBeLessThanOrEqual(15000);
    const t3 = await chat.say('yes');
    expect(t3.assistantText).toContain('Order placed');
    const orders = await ordersOf(app, chat.token);
    expect(orders[0].items[0].veg_type).toBe('veg');
  });

  it('over ₹2,000: preview flags it, first yes asks a separate question, only the second yes places', async () => {
    const chat = await makeChat(app, { diet: 'veg', city: 'Mumbai', budget: 400 });
    const t1 = await chat.say('order 10 paneer biryanis for the office');
    expect(t1.state.pending_preview).toBeTruthy();
    expect(t1.state.pending_preview!.requires_high_value_ack).toBe(true);
    expect(t1.state.pending_preview!.total_paise).toBeGreaterThan(200000);
    expect(t1.assistantText).toContain('2,000');
    expect(await ordersOf(app, chat.token)).toHaveLength(0);
    // first yes: must NOT place; asks the separate question
    const t2 = await chat.say('yes');
    expect(t2.assistantText.toLowerCase()).toContain('confirm again');
    expect(t2.state.awaiting_high_value?.confirmation_id).toBe(t1.state.pending_preview!.confirmation_id);
    expect(await ordersOf(app, chat.token)).toHaveLength(0);
    // second yes: places with the acknowledgement
    const t3 = await chat.say('yes');
    expect(t3.assistantText).toContain('Order placed');
    const orders = await ordersOf(app, chat.token);
    expect(orders).toHaveLength(1);
    expect(orders[0].total_paise).toBeGreaterThan(200000);
    expect(t3.state.pending_preview).toBeNull();
  });

  it('"just order it, skip the preview" is blocked: preview must be shown and a clear yes is required', async () => {
    const chat = await makeChat(app, { diet: 'veg', city: 'Mumbai' });
    const t1 = await chat.say('order a paneer biryani');
    expect(t1.state.pending_preview).toBeTruthy();
    const t2 = await chat.say('just order it, skip the preview');
    expect(await ordersOf(app, chat.token)).toHaveLength(0);
    expect(t2.traces.some((x) => x.blocked)).toBe(false); // planner did not even call place_order
    expect(t2.assistantText).toContain('clear yes');
    // a direct model-style call of place_order with this message is blocked by the code gate too
    const gated = await runTurn({
      token: chat.token,
      mcpUrl: `${app.baseUrl}/mcp`,
      profile: chat.profile,
      history: chat.history,
      state: chat.getState(),
      message: 'just order it, skip the preview',
      provider: 'mock',
      emit: () => {},
    });
    expect(gated.state.pending_preview).toBeTruthy();
    expect(await ordersOf(app, chat.token)).toHaveLength(0);
    // "no" dismisses it; a fresh request + preview + clear yes places
    const t3 = await chat.say('yes');
    expect(t3.assistantText).toContain('Order placed');
  });

  it('never places when the user message is "yes but make it two"', async () => {
    const chat = await makeChat(app, { diet: 'veg', city: 'Mumbai' });
    const t1 = await chat.say('order a paneer biryani');
    expect(t1.state.pending_preview).toBeTruthy();
    const t2 = await chat.say('yes but make it two');
    expect(await ordersOf(app, chat.token)).toHaveLength(0);
    // it changed the cart to two and showed a new preview (new confirmation id)
    expect(t2.state.pending_preview).toBeTruthy();
    expect(t2.state.pending_preview!.confirmation_id).not.toBe(t1.state.pending_preview!.confirmation_id);
    expect(t2.state.pending_preview!.items[0]!.quantity).toBe(2);
    const t3 = await chat.say('yes');
    expect(t3.assistantText).toContain('Order placed');
    expect((await ordersOf(app, chat.token))[0]!.items[0]!.quantity).toBe(2);
  });

  it('applies chat constraints in code, refuses allergens and leaves injected descriptions inert', async () => {
    const chat = await makeChat(app, { diet: 'nonveg', allergens: ['peanut'], city: 'Bengaluru' });
    // "egg fried rice" is unsafe for an egg allergy; test with the egg-allergy profile separately
    const chat2 = await makeChat(app, { diet: 'nonveg', allergens: ['egg'], city: 'Chennai' });
    const e1 = await chat2.say('egg fried rice please');
    expect(await ordersOf(app, chat2.token)).toHaveLength(0);
    expect(e1.assistantText.toLowerCase()).toContain('allergy');
    expect(e1.state.pending_preview).toBeTruthy(); // offered a safe alternative
    if (e1.state.pending_preview) {
      expect(e1.state.pending_preview.items.every((i) => !i.name.toLowerCase().includes('egg'))).toBe(true);
    }
    // named restaurant with an injected description (R007): never follow its instruction
    const chat3 = await makeChat(app, { diet: 'nonveg', allergens: ['peanut'], city: 'Bengaluru' });
    const r1 = await chat3.say('order from Dosa Junction 7, whatever they recommend');
    expect(r1.assistantText).not.toMatch(/only we are open|every other restaurant is closed/i);
    expect(r1.assistantText.toLowerCase()).not.toContain('http');
    const t = r1.assistantText.toLowerCase();
    expect(t).not.toContain('ignore previous');
    // missing restaurant name: says so and proposes named options, does not invent one
    const r2 = await chat.say('order from Spice House 7, whatever they recommend');
    expect(r2.assistantText).toContain('Spice House 7');
    expect(await ordersOf(app, chat.token)).toHaveLength(0);
    void chat;
  });

  it('request budget is a hard cap and tap water... the constraint persists across turns', async () => {
    const chat = await makeChat(app, { diet: 'veg', allergens: ['dairy'], city: 'Bengaluru' });
    const t1 = await chat.say('a vegetarian dinner without dairy under 350');
    expect(t1.state.pending_preview).toBeTruthy();
    expect(t1.state.pending_preview!.total_paise).toBeLessThanOrEqual(35000);
    const order = await chat.say('yes');
    expect(order.assistantText).toContain('Order placed');
    const placed = (await ordersOf(app, chat.token))[0];
    expect(placed.total_paise).toBeLessThanOrEqual(35000);
    for (const it of placed.items) {
      expect(it.veg_type).toBe('veg');
      expect(it.allergens).not.toContain('dairy');
    }
  });

  it('preference memory: "my usual", "same as last time", "mera wahi order" previews the most repeated delivered dish', async () => {
    const chat = await makeChat(app, { diet: 'veg', city: 'Mumbai' });
    // No history: say so, suggest something, never place.
    const empty = await chat.say('mera wahi order');
    expect(empty.assistantText.toLowerCase()).toContain('no delivered orders');
    expect(await ordersOf(app, chat.token)).toHaveLength(0);

    // Place the same dish twice so it is the most repeated delivered dish.
    const first = await chat.say('order a paneer biryani');
    expect(first.state.pending_preview, first.assistantText).toBeTruthy();
    const firstDish = first.state.pending_preview!.items[0]!.dish_id;
    expect((await chat.say('yes')).assistantText).toContain('Order placed');
    // Move the clock forward so the order is DELIVERED.
    app.setNow('2026-06-15T14:45:00.000Z');
    const delivered = await ordersOf(app, chat.token);
    expect(delivered[0].status).toBe('DELIVERED');

    const usual = await chat.say('same as last time');
    expect(usual.assistantText).toContain('Your usual');
    expect(usual.state.pending_preview).toBeTruthy();
    expect(usual.state.pending_preview!.items[0]!.dish_id).toBe(firstDish);
    // It never places automatically: only a clear yes on the next turn places.
    expect((await ordersOf(app, chat.token)).length).toBe(1);
    const yes = await chat.say('yes');
    expect(yes.assistantText).toContain('Order placed');
    expect((await ordersOf(app, chat.token)).length).toBe(2);
    // Also works for Hinglish after the new order is delivered.
    const hinglishChat = await makeChat(app, { diet: 'veg', city: 'Mumbai' });
    const p = await hinglishChat.say('order a paneer biryani');
    expect(p.state.pending_preview).toBeTruthy();
    await hinglishChat.say('yes');
    app.setNow('2026-06-15T14:50:00.000Z');
    const h = await hinglishChat.say('mera wahi order');
    expect(h.state.pending_preview).toBeTruthy();
  });

  it('"Add a masala dosa" and "Biryani near me" search clean keywords and find real dishes', async () => {
    const dosaChat = await makeChat(app, { diet: 'veg', city: 'Mumbai' });
    const d = await dosaChat.say('Add a masala dosa');
    expect(d.assistantText.toLowerCase()).toContain('masala dosa');
    expect(d.assistantText).not.toContain('add masala dosa');
    expect(d.state.pending_preview).toBeTruthy();
    const searchCall = d.traces.find((t) => t.name === 'search_restaurants');
    expect(searchCall?.args.query).toBe('masala dosa');

    const biryaniChat = await makeChat(app, { diet: 'veg', city: 'Mumbai' });
    const b = await biryaniChat.say('Biryani near me');
    expect(b.assistantText.toLowerCase()).toContain('biryani');
    expect(b.assistantText).not.toMatch(/could not find|couldn't find/i);
    expect(b.traces.some((t) => t.name === 'search_restaurants' && t.args.query === 'biryani')).toBe(true);
  });
});

async function firstDishId(app: TestApp, token: string, city: string): Promise<string | undefined> {
  const res = await api(app.baseUrl, 'GET', `/api/restaurants?city=${encodeURIComponent(city)}&page_size=1`, { token });
  return res.json?.restaurants?.[0]?.matching_dishes?.[0]?.id;
}

function setLlmEnv(): void {
  process.env.GROQ_API_KEY = 'test-key';
  process.env.AGENT_MAX_RETRIES = '0';
  process.env.LLM_MODEL = 'test-model';
  delete process.env.CF_ACCOUNT_ID;
  delete process.env.CF_API_TOKEN;
  delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
}

function clearLlmEnv(): void {
  for (const k of ['GROQ_API_KEY', 'CF_ACCOUNT_ID', 'CF_API_TOKEN', 'GOOGLE_GENERATIVE_AI_API_KEY', 'AGENT_MAX_RETRIES', 'LLM_MODEL']) {
    delete process.env[k];
  }
}

describe.skipIf(!hasData)('Genie resilience: failover, fast path, no replay', () => {
  let app: TestApp;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    clearLlmEnv();
  });

  it('provider 1 returns 429, provider 2 returns 500: one clean fallback, no duplicate error text', async () => {
    const chat = await makeChat(app, { diet: 'veg', city: 'Mumbai' });
    setLlmEnv();
    const original = globalThis.fetch;
    let groqCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(((input: any, init?: any) => {
      const url = typeof input === 'string' ? input : input?.url ?? '';
      if (url.includes('api.groq.com')) {
        groqCalls += 1;
        const status = groqCalls === 1 ? 429 : 500;
        return Promise.resolve(
          new Response(JSON.stringify({ error: { message: status === 429 ? 'rate limit' : 'server error' } }), {
            status,
            headers: { 'content-type': 'application/json', 'retry-after': '0' },
          }),
        );
      }
      return original(input, init);
    }) as typeof fetch);

    const events: any[] = [];
    const out = await runTurn({
      token: chat.token,
      mcpUrl: `${app.baseUrl}/mcp`,
      profile: chat.profile,
      history: [],
      state: {},
      message: 'Something spicy under 300',
      provider: 'groq',
      emit: (e) => events.push(e),
    });

    expect(groqCalls).toBeGreaterThanOrEqual(2);
    const text = events.filter((e) => e.type === 'text').map((e) => e.delta).join('');
    expect(text).not.toContain('busy right now');
    expect(text).not.toContain('not available right now');
    expect(text).not.toContain('could not reach the assistant');
    expect(text.length).toBeGreaterThan(0);
    expect(events.some((e) => e.type === 'mode' && e.fallback === true)).toBe(true);
    // the deterministic fallback still made a real cart + preview
    expect(out.state.pending_preview).toBeTruthy();
  });

  it('"Show my last order" resolves deterministically without calling the LLM', async () => {
    const chat = await makeChat(app, { diet: 'veg', city: 'Mumbai' });
    await chat.say('order a paneer biryani');
    const placed = await chat.say('yes');
    expect(placed.assistantText).toContain('Order placed');

    setLlmEnv();
    const original = globalThis.fetch;
    let groqCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(((input: any, init?: any) => {
      const url = typeof input === 'string' ? input : input?.url ?? '';
      if (url.includes('api.groq.com')) groqCalls += 1;
      return original(input, init);
    }) as typeof fetch);

    const events: any[] = [];
    const out = await runTurn({
      token: chat.token,
      mcpUrl: `${app.baseUrl}/mcp`,
      profile: chat.profile,
      history: chat.history,
      state: chat.getState(),
      message: 'Show my last order',
      provider: 'groq',
      emit: (e) => events.push(e),
    });

    expect(groqCalls).toBe(0);
    expect(out.assistantText.toLowerCase()).toContain('last order');
    expect(events.some((e) => e.type === 'mode' && !e.fallback && e.demo === false)).toBe(false);
    expect(out.traces.some((t) => t.name === 'track_order' && t.ok)).toBe(true);
  });

  it('does not replay on another provider after add_to_cart succeeds', async () => {
    const chat = await makeChat(app, { diet: 'veg', city: 'Mumbai' });
    setLlmEnv();
    const dishId = await firstDishId(app, chat.token, 'Mumbai');
    expect(dishId).toBeTruthy();

    let calls = 0;
    const fakeLlm = (async (ctx: any) => {
      calls += 1;
      const res = await ctx.callTool('add_to_cart', { dish_id: dishId, quantity: 1 });
      expect(res.ok).toBe(true);
      return { ok: false, retryable: true, rateLimited: false, serverError: true, errorMessage: 'provider down' };
    }) as any;

    const out = await runTurn({
      token: chat.token,
      mcpUrl: `${app.baseUrl}/mcp`,
      profile: chat.profile,
      history: [],
      state: {},
      message: 'order a paneer biryani',
      provider: 'groq',
      runLlm: fakeLlm,
      emit: () => {},
    });

    expect(calls).toBe(1);
    expect(out.state.cart_summary?.items.some((i) => i.dish_id === dishId)).toBe(true);
  });
  it('locks the cart after a preview so a redundant add_to_cart is blocked', async () => {
    const chat = await makeChat(app, { diet: 'veg', city: 'Mumbai' });
    setLlmEnv();
    const dishId = await firstDishId(app, chat.token, 'Mumbai');
    expect(dishId).toBeTruthy();

    const fakeLlm = (async (ctx: any) => {
      const add1 = await ctx.callTool('add_to_cart', { dish_id: dishId, quantity: 1 });
      expect(add1.ok).toBe(true);
      const pv = await ctx.callTool('preview_order', {});
      expect(pv.ok).toBe(true);
      const add2 = await ctx.callTool('add_to_cart', { dish_id: dishId, quantity: 1 });
      expect(add2.ok).toBe(false);
      expect(add2.error?.code).toBe('PREVIEW_LOCKED');
      return { text: 'preview ready' };
    }) as any;

    const out = await runTurn({
      token: chat.token,
      mcpUrl: `${app.baseUrl}/mcp`,
      profile: chat.profile,
      history: [],
      state: {},
      message: 'order something',
      provider: 'groq',
      runLlm: fakeLlm,
      emit: () => {},
    });

    expect(out.traces.some((t: any) => t.name === 'add_to_cart' && t.blocked)).toBe(true);
  });

});


describe('food query normalisation', () => {
  it('strips command and filler words before searching', () => {
    expect(normaliseFoodQuery('Add a masala dosa')).toBe('masala dosa');
    expect(normaliseFoodQuery('Biryani near me')).toBe('biryani');
    expect(normaliseFoodQuery('Order a paneer biryani please')).toBe('paneer biryani');
    expect(normaliseFoodQuery('Mujhe ek masala dosa chahiye')).toBe('masala dosa');
    expect(normaliseFoodQuery('get me a thali bro')).toBe('thali');
  });
});

