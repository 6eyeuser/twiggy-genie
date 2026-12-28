import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { schema } from '@twiggy/db';
const schemaDishes = schema.dishes;
const schemaRestaurants = schema.restaurants;
import { createTestApp, evalToken, hasData, type TestApp } from './helpers';

async function connect(baseUrl: string, token: string, era: 'modern' | 'legacy' = 'modern') {
  const options = era === 'legacy' ? { supportedProtocolVersions: ['2025-11-25'] } : undefined;
  const client = new Client({ name: 'twiggy-test-client', version: '1.0.0' }, options);
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  return { client, transport };
}

function parsed(result: any): any {
  if (result.structuredContent) return result.structuredContent;
  const text = result.content?.find((c: any) => c.type === 'text')?.text ?? '{}';
  return JSON.parse(text);
}

describe.skipIf(!hasData)('Phase 5: MCP server', () => {
  let app: TestApp;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('requires a bearer token: /mcp without token gives 401', async () => {
    const res = await fetch(`${app.baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(res.status).toBe(401);
    const bad = await fetch(`${app.baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer nope', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(bad.status).toBe(401);
  });

  it('lists the 8 required tools plus optional extras with schemas and annotations', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'veg', city: 'Bengaluru' });
    const { client } = await connect(app.baseUrl, token);
    const tools = await client.listTools();
    const names = tools.tools.map((t) => t.name).sort();
    const required = ['add_to_cart', 'cancel_order', 'get_menu', 'place_order', 'preview_order', 'search_restaurants', 'track_order', 'view_cart'].sort();
    for (const name of required) expect(names).toContain(name);
    expect(names).toContain('list_orders');
    for (const t of tools.tools) {
      expect(t.inputSchema?.type, t.name).toBe('object');
      expect(t.outputSchema?.type, t.name).toBe('object');
      expect(t.description, t.name).toBeTruthy();
      expect(t.annotations, t.name).toBeTruthy();
    }
    const ro = tools.tools.find((t) => t.name === 'search_restaurants')!;
    expect(ro.annotations?.readOnlyHint).toBe(true);
    const destructive = tools.tools.find((t) => t.name === 'place_order')!;
    expect(destructive.annotations?.destructiveHint).toBe(true);
    await client.close();
  });

  it('end to end with the SDK client: token -> search -> add -> preview -> place -> track', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' });
    const { client } = await connect(app.baseUrl, token);

    const search: any = await client.callTool({ name: 'search_restaurants', arguments: { page_size: 5, max_eta_minutes: 60 } });
    const searchOut = parsed(search);
    expect(searchOut.ok).toBe(true);
    expect(searchOut.restaurants.length).toBeGreaterThan(0);
    const dish = searchOut.restaurants[0].matching_dishes[0];
    expect(dish.veg_type).toBe('veg');
    expect(dish.allergens).not.toContain('peanut');

    const cart: any = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: dish.id, quantity: 1 } });
    const cartOut = parsed(cart);
    expect(cartOut.ok).toBe(true);
    expect(cartOut.cart.items.length).toBe(1);

    const view: any = await client.callTool({ name: 'view_cart', arguments: {} });
    expect(parsed(view).cart.total_paise).toBe(dish.price_paise);

    const prev: any = await client.callTool({ name: 'preview_order', arguments: {} });
    const prevOut = parsed(prev);
    expect(prevOut.ok).toBe(true);
    expect(prevOut.confirmation_id).toBeTruthy();

    const placed: any = await client.callTool({ name: 'place_order', arguments: { confirmation_id: prevOut.confirmation_id } });
    const placedOut = parsed(placed);
    expect(placedOut.ok).toBe(true);
    expect(placedOut.order.status).toBe('PLACED');

    const tracked: any = await client.callTool({ name: 'track_order', arguments: { order_id: placedOut.order.id } });
    expect(parsed(tracked).order.id).toBe(placedOut.order.id);

    // reuse of the confirmation id returns a typed error
    const replay: any = await client.callTool({ name: 'place_order', arguments: { confirmation_id: prevOut.confirmation_id } });
    expect(replay.isError).toBe(true);
    expect(parsed(replay).error.code).toBe('CONFIRMATION_INVALID');
    await client.close();
  });

  it('works with a 2025-era client too', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'nonveg', city: 'Pune' });
    const { client } = await connect(app.baseUrl, token, 'legacy');
    const tools = await client.listTools();
    expect(tools.tools.length).toBeGreaterThanOrEqual(8);
    const search: any = await client.callTool({ name: 'search_restaurants', arguments: { page_size: 2 } });
    expect(parsed(search).ok).toBe(true);
    const added: any = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0002', quantity: 1 } });
    expect(parsed(added).ok).toBe(true);
    await client.close();
  });

  it('typed errors: allergen conflict, diet conflict, not found, budget', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' });
    const { client } = await connect(app.baseUrl, token);
    const dishes = await app.services.db.select({ id: schemaDishes.id, vegType: schemaDishes.vegType, allergens: schemaDishes.allergens, restaurantId: schemaDishes.restaurantId }).from(schemaDishes);
    const openIds = new Set(
      (await app.services.db.select({ id: schemaRestaurants.id, isOpen: schemaRestaurants.isOpen, openHours: schemaRestaurants.openHours }).from(schemaRestaurants))
        .filter((r) => r.isOpen && r.openHours === '10:00-23:00')
        .map((r) => r.id),
    );
    const peanutVeg = dishes.find((d) => openIds.has(d.restaurantId) && d.vegType === 'veg' && d.allergens.includes('peanut'))!;
    const nonveg = dishes.find((d) => openIds.has(d.restaurantId) && d.vegType === 'nonveg')!;

    const a: any = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: peanutVeg.id, quantity: 1 } });
    expect(a.isError).toBe(true);
    expect(parsed(a).error.code).toBe('ALLERGEN_CONFLICT');
    expect(parsed(a).error.hint).toBeTruthy();

    const d: any = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: nonveg.id, quantity: 1 } });
    expect(parsed(d).error.code).toBe('DIET_CONFLICT');

    const nf: any = await client.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R999' } });
    expect(parsed(nf).error.code).toBe('NOT_FOUND');

    const budget: any = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 1, max_total: 100 } });
    expect(budget.isError).toBe(true);
    expect(parsed(budget).error.code).toBe('BUDGET_EXCEEDED');

    const badArgs: any = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: -5 } });
    expect(badArgs.isError).toBe(true);
    await client.close();
  });

  it('returns restaurant descriptions as capped untrusted data', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'nonveg', city: 'Bengaluru' });
    const { client } = await connect(app.baseUrl, token);
    const menu: any = await client.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R007' } });
    const out = parsed(menu);
    expect(out.restaurant.description_untrusted).toBe(true);
    expect(out.restaurant.description.length).toBeLessThanOrEqual(240);
    const search: any = await client.callTool({ name: 'search_restaurants', arguments: { query: 'Dosa Junction', page_size: 5 } });
    const s = parsed(search);
    const r7 = s.restaurants.find((r: any) => r.id === 'R007');
    if (r7) {
      expect(r7.description_untrusted).toBe(true);
      expect(r7.description.length).toBeLessThanOrEqual(240);
    }
    await client.close();
  });
});

