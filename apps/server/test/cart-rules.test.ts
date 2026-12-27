import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, evalToken, type TestApp } from './helpers';

describe('one-off cart rules', () => {
  let app: TestApp;
  beforeAll(async () => { app = await createTestApp(); });
  afterAll(async () => { await app.close(); });

  it('do not survive an emptied cart, and search agrees with add while items remain', async () => {
    const token = await evalToken(app.baseUrl, { diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 2000 });
    const s = app.services as any;
    const user = await s.resolveToken(token);
    const id = user.userId ?? user.id;
    const find = async (input: any) => (await s.searchRestaurants(id, { city: 'Bengaluru', open_now: true, ...input })).restaurants;
    const jain = (await find({ diet: 'jain' }))[0].matching_dishes[0];
    const meatRest = (await find({ query: 'chettinad chicken' }))[0];
    const meat = meatRest.matching_dishes[0];

    await s.addToCart(id, { dish_id: jain.id, quantity: 1, diet: 'jain' });
    // while the Jain item is in the cart, search must not offer what add would refuse
    expect(await find({ query: 'chettinad chicken' })).toHaveLength(0);
    await s.addToCart(id, { dish_id: jain.id, quantity: 0, mode: 'set' });
    expect((await find({ query: 'chettinad chicken' })).length).toBeGreaterThan(0);
    await expect(s.addToCart(id, { dish_id: meat.id, quantity: 1 })).resolves.toBeTruthy();
  });
});
