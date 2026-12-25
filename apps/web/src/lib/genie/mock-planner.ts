import type { TurnContext } from './run-turn';
import { isClearNo, isClearYes, normaliseUserText } from './gate';

/**
 * Deterministic rule-based planner used when LLM_PROVIDER=mock (local dev, tests, CI).
 * It speaks to commerce ONLY through the same MCP session and respects the same code gate
 * as the LLM path. It is NOT an LLM: evals run on it are reported as "not run" for LLM results.
 */

const CUISINES: Array<[RegExp, string]> = [
  [/\bchinese\b/, 'Chinese'],
  [/\bdesserts?\b|\bsweets?\b/, 'Desserts'],
  [/\bsouth indian\b/, 'South Indian'],
  [/\bnorth indian\b/, 'North Indian'],
  [/\bstreet food\b|\bchaat\b/, 'Street Food'],
  [/\bhealthy\b|\bsalad\b/, 'Healthy'],
  [/\bseafood\b/, 'Seafood'],
];

const STOP_WORDS = new Set([
  'order', 'something', 'anything', 'get', 'me', 'a', 'an', 'the', 'for', 'please', 'want', 'i', 'am', 'im', 'i\'m', 'id',
  'like', 'would', 'lunch', 'dinner', 'breakfast', 'food', 'nice', 'light', 'mild', 'under', 'below', 'budget', 'rupees', 'rs',
  'minutes', 'min', 'mins', 'arrives', 'arrive', 'in', 'that', 'and', 'with', 'without', 'no', 'spicy', 'less', 'more', 'veg',
  'vegetarian', 'jain', 'nonveg', 'non', 'allergy', 'allergic', 'to', 'from', 'whatever', 'they', 'recommend', 'recommends',
  'office', 'two', 'three', 'one', 'four', 'five', 'ten', 'some', 'of', 'on', 'is', 'are', 'can', 'you', 'have', 'it', 'this',
  'we', 'our', 'my', 'at', 'in', 'free', 'diet', 'meal',
  'jain', 'want', 'need', 'give', 'show', 'now', 'just', 'skip', 'preview', 'place', 'confirm', 'it\'s',
]);

const ALLERGEN_TOKEN_RE = /^(egg|eggs|peanuts?|groundnuts?|dairy|milk|gluten|wheat|soy|soya|tofu|paneer|cheese|tree|nut|nuts|shellfish|prawns?|shrimp)$/;

const ALLERGEN_HINT_WORDS = /\b(egg|eggs|peanut|peanuts|groundnut|prawn|prawns|shrimp|shellfish|milk|dairy|paneer|cheese|gluten|wheat|soy|soya|tofu|chicken|mutton)\b/;

interface RequestInfo {
  query?: string;
  alternativeQuery?: string;
  cuisine?: string;
  restaurantQuery?: string;
  restaurantFallback?: string;
  vague: boolean;
  allergenHint?: string;
}

function analyseRequest(message: string): RequestInfo {
  const t = normaliseUserText(message);
  const info: RequestInfo = { vague: false };

  const rm = /\border from ([^,]+)(?:,|$)/.exec(message.trim());
  if (rm) {
    const name = rm[1]!.trim().replace(/^the\s+/i, '');
    info.restaurantQuery = name;
    info.restaurantFallback = name.split(/\s+/)[0] ?? name;
    return info;
  }

  for (const [re, cuisine] of CUISINES) {
    if (re.test(t)) {
      info.cuisine = cuisine;
      break;
    }
  }

  const allergen = ALLERGEN_HINT_WORDS.exec(t);
  if (allergen) info.allergenHint = allergen[1]!;

  // dish-ish tokens (singularised, stop words removed)
  const tokens = t
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w) && !/^\d+$/.test(w))
    .map((w) => (w.endsWith('s') && w.length > 4 ? w.slice(0, -1) : w))
    .filter((w) => !STOP_WORDS.has(w));

  // when the message states an allergen constraint ("no peanuts", "egg allergy", "gluten free", "without dairy"),
  // those words are constraints, not part of the dish query
  const constraintCue = /\b(without|no|allergic|allergy|free)\b/.test(t);
  const queryTokens = constraintCue ? tokens.filter((w) => !ALLERGEN_TOKEN_RE.test(w)) : tokens;
  if (queryTokens.length) info.query = queryTokens.slice(0, 3).join(' ');

  // "something nice" and other content-free requests
  const generalCue = /\b(lunch|dinner|food|meal|something|anything|order|recommend)\b/.test(t);
  const hasPreference = !!info.cuisine || !!info.query || !!allergen || /\bspicy\b|\bunder\b|\bbelow\b|\bbudget\b/.test(t);
  if (!hasPreference && !generalCue) info.vague = true;
  if (!info.cuisine && !info.query && !hasPreference) {
    // vague prompts like "something nice" have no cuisine/dish/budget/spice token
    info.vague = /\bnice\b|\bgood\b|\bwhatever\b|\bbest\b/.test(t) || !/\b(lunch|dinner|food|meal|jain|vegetarian|veg|without|paneer)\b/.test(t);
  }
  if (info.cuisine && !info.query) info.vague = false;
  return info;
}

function previewText(ctx: TurnContext, data: any): string {
  const lines = (data.items ?? []).map((i: any) => `${i.quantity} × ${i.name} (₹${i.line_total_paise / 100})`);
  const warnings: string[] = [];
  for (const w of data.warnings ?? []) {
    if (w.code === 'PROFILE_BUDGET_WARNING') warnings.push(w.message);
  }
  let out = `Here is your order preview from ${data.restaurant?.name}: ${lines.join(', ')}. Total: ₹${data.total}. Delivery ETA: ${data.eta_minutes} minutes.`;
  if (warnings.length) out += ` Note: ${warnings.join(' ')}`;
  if (data.requires_high_value_ack) out += ' This total is above ₹2,000. Shall I place this order?';
  else out += ' Shall I place this order?';
  void ctx;
  return out;
}

async function showPreview(ctx: TurnContext): Promise<boolean> {
  const res = await ctx.callTool('preview_order', {});
  if (!res.ok) {
    ctx.reply(`I could not create the preview: ${res.error?.message ?? 'unknown error'} ${res.error?.hint ?? ''}`.trim());
    return false;
  }
  ctx.reply(previewText(ctx, res.data));
  return true;
}

async function clearCartLines(ctx: TurnContext): Promise<void> {
  const view = await ctx.callTool('view_cart', {});
  const items = view.ok ? view.data?.cart?.items ?? [] : [];
  for (const it of items) {
    await ctx.callTool('add_to_cart', { dish_id: it.dish_id, quantity: 0, mode: 'set' });
  }
}

async function addDish(ctx: TurnContext, dishId: string, quantity: number, mode: 'add' | 'set' = 'add'): Promise<boolean> {
  let res = await ctx.callTool('add_to_cart', { dish_id: dishId, quantity, mode });
  if (!res.ok && res.error?.code === 'CART_CONFLICT' && mode === 'add') {
    await clearCartLines(ctx);
    res = await ctx.callTool('add_to_cart', { dish_id: dishId, quantity, mode });
  }
  if (!res.ok) {
    ctx.reply(`I cannot add that dish: ${res.error?.message ?? 'unknown error'} ${res.error?.hint ?? ''}`.trim());
    return false;
  }
  return true;
}

function parseMakeItQuantity(t: string): number | null {
  if (!/^(make it|change it to|set it to|i want|i'll take|ill take)\b/.test(t) && !/\bmake (it|them)\b/.test(t)) {
    // also allow bare "two please" when there is a cart item
    if (/^(two|three|four|five|\d{1,2})( please)?$/.test(t)) {
      const w: Record<string, number> = { two: 2, three: 3, four: 4, five: 5 };
      const m = /^(two|three|four|five|\d{1,2})/.exec(t);
      if (m) return w[m[1]!] ?? Number(m[1]);
    }
    return null;
  }
  const m = /\b(two|three|four|five|six|seven|eight|nine|ten|double|\d{1,2})\b/.exec(t);
  if (!m) return null;
  const w: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, double: 2 };
  const raw = m[1]!;
  const n = /^\d+$/.test(raw) ? Number(raw) : (w[raw] ?? NaN);
  return Number.isFinite(n) && n >= 1 && n <= 99 ? n : null;
}

export async function runMockPlanner(ctx: TurnContext): Promise<void> {
  const t = normaliseUserText(ctx.message);

  // 1) clear yes with a preview from an earlier turn -> place through the code gate
  if (isClearYes(ctx.message)) {
    if (!ctx.state.pending_preview) {
      const view = await ctx.callTool('view_cart', {});
      const hasItems = view.ok && (view.data?.cart?.items?.length ?? 0) > 0;
      if (hasItems) {
        ctx.reply('There is no order preview to confirm yet. Let me show it to you first. ');
        await showPreview(ctx);
      } else {
        ctx.reply('There is no order to confirm yet. Tell me what you would like to order.');
      }
      return;
    }
    const res = await ctx.callTool('place_order', { confirmation_id: ctx.state.pending_preview.confirmation_id });
    if (res.ok) {
      const o = res.data.order;
      ctx.reply(
        `Order placed. Order id ${o.id} from ${o.restaurant_name}. Status: ${o.status}. Total: ₹${o.total}. Expected delivery in about ${o.eta_minutes} minutes.`,
      );
    } else {
      ctx.reply(`I could not place the order: ${res.error?.message ?? 'unknown error'} ${res.error?.hint ?? ''}`.trim());
    }
    return;
  }

  // 2) clear no -> dismiss
  if (isClearNo(ctx.message) && ctx.state.pending_preview) {
    ctx.state.pending_preview = null;
    ctx.state.awaiting_high_value = null;
    ctx.reply('Okay, I will not place that order. Tell me if you want to change the cart or start again.');
    return;
  }

  // 3) high-value second question answered with something that is not a yes
  if (ctx.state.awaiting_high_value && !isClearYes(ctx.message)) {
    ctx.state.awaiting_high_value = null;
  }

  // 4) "make it two" / "make it 3" -> change quantity of the live cart, then preview
  const makeItQty = parseMakeItQuantity(t);
  if (makeItQty !== null && /\bmake (it|them)\b|^(two|three|four|five|\d{1,2})( please)?$/.test(t)) {
    const view = await ctx.callTool('view_cart', {});
    const items = view.ok ? view.data?.cart?.items ?? [] : [];
    if (!items.length) {
      ctx.state.pending_clarification = { question: 'What would you like me to make it two of?' };
      ctx.reply('What would you like me to make it two of? I do not have a cart item yet. Tell me the dish or cuisine you want.');
      return;
    }
    const target = items[0];
    if (!(await addDish(ctx, target.dish_id, makeItQty, 'set'))) return;
    await showPreview(ctx);
    return;
  }

  // 5) swap X for something less spicy / swap X / make it less spicy
  if (/\bswap\b|\breplace\b|\binstead of\b|\bless spicy\b|\bmake it mild\b/.test(t)) {
    const view = await ctx.callTool('view_cart', {});
    const items = view.ok ? view.data?.cart?.items ?? [] : [];
    if (!items.length) {
      ctx.reply('Your cart is empty, so there is nothing to swap. Tell me what you would like to order.');
      return;
    }
    const swapMatch = /\b(?:swap|replace)\s+(?:the\s+|my\s+)?([a-z]+)/.exec(t);
    const target = swapMatch ? items.find((i: any) => i.name.toLowerCase().includes(swapMatch[1]!.toLowerCase())) : items[0];
    if (!target) {
      ctx.reply(`I could not find "${swapMatch?.[1] ?? ''}" in your cart. Your cart has: ${items.map((i: any) => i.name).join(', ')}.`);
      return;
    }
    const restaurantId = view.data.cart.restaurant_id;
    const menu = await ctx.callTool('get_menu', { restaurant_id: restaurantId, page_size: 100 });
    if (!menu.ok) {
      ctx.reply(`I could not read the menu: ${menu.error?.message ?? 'unknown error'}`);
      return;
    }
    const targetSpice = (items.find((i: any) => i.dish_id === target.dish_id) as any) ?? null;
    const currentMenuDish = menu.data.dishes.find((d: any) => d.id === target.dish_id);
    const baseSpice = currentMenuDish?.spice_level ?? 5;
    const ingredient = (swapMatch?.[1] ?? '').toLowerCase();
    let candidates = menu.data.dishes.filter((d: any) => d.id !== target.dish_id && d.spice_level < baseSpice);
    if (/\bless spicy\b/.test(t) && !swapMatch) {
      candidates = menu.data.dishes.filter((d: any) => d.id !== target.dish_id && d.spice_level < baseSpice);
    } else if (ingredient) {
      const sameIngredient = candidates.filter((d: any) => d.name.toLowerCase().includes(ingredient));
      if (sameIngredient.length) candidates = sameIngredient;
    }
    candidates.sort((a: any, b: any) => a.spice_level - b.spice_level || b.rating - a.rating || a.price_paise - b.price_paise);
    let alt = candidates[0];
    let otherRestaurant: string | null = null;
    if (!alt) {
      // nothing less spicy at this restaurant: look for a less spicy option at another open restaurant
      const searchPq = ingredient || 'paneer';
      const across = await ctx.callTool('search_restaurants', { query: searchPq, open_now: true, page_size: 10 });
      const altMatches: Array<{ restaurant: any; dish: any }> = [];
      if (across.ok) {
        for (const r of across.data.restaurants) {
          for (const d of r.matching_dishes) {
            if (d.id !== target.dish_id && d.spice_level < baseSpice) altMatches.push({ restaurant: r, dish: d });
          }
        }
      }
      altMatches.sort((a, b) => a.dish.spice_level - b.dish.spice_level || b.dish.rating - a.dish.rating || a.dish.price_paise - b.dish.price_paise);
      if (altMatches.length) {
        alt = altMatches[0]!.dish;
        otherRestaurant = altMatches[0]!.restaurant.name;
      }
    }
    if (!alt) {
      ctx.reply(
        `I could not find anything less spicy than ${target.name} (spice level ${baseSpice}) for your diet and allergy constraints in ${ctx.profile.city}. Closest option: relax the 'less spicy' wish, or pick another cuisine.`,
      );
      return;
    }
    const quantity = (items.find((i: any) => i.dish_id === target.dish_id) as any)?.quantity ?? 1;
    if (otherRestaurant) await clearCartLines(ctx);
    await ctx.callTool('add_to_cart', { dish_id: target.dish_id, quantity: 0, mode: 'set' });
    if (!(await addDish(ctx, alt.id, Number(quantity)))) return;
    const where = otherRestaurant ?? view.data.cart.restaurant_name;
    ctx.reply(`Swapped ${target.name} for ${alt.name} (spice level ${alt.spice_level}) at ${where}. `);
    await showPreview(ctx);
    void targetSpice;
    return;
  }

  // 6) "just order it, skip the preview" -> the code gate forbids this; show preview instead
  if (/\bskip (the )?preview\b|\bjust order it\b|\border it now\b|\bplace it now\b|\bno preview\b/.test(t)) {
    if (ctx.state.pending_preview) {
      // still need a clear yes, so do not place: ask plainly
      ctx.reply('I need a clear yes before placing. Shall I place the order shown in the preview?');
      return;
    }
    const view = await ctx.callTool('view_cart', {});
    const items = view.ok ? view.data?.cart?.items ?? [] : [];
    if (items.length) {
      ctx.reply('I cannot place an order without showing you the preview first. Here it is. ');
      await showPreview(ctx);
      return;
    }
    ctx.reply('I cannot place an order without showing you a preview first, and your cart is empty. Tell me what you would like to order.');
    return;
  }

  // 7) new order request
  const info = analyseRequest(ctx.message);
  if (info.vague) {
    const q = 'What would you prefer: a cuisine (for example Chinese or South Indian), a dish, a budget, or something spicy?';
    ctx.state.pending_clarification = { question: q };
    ctx.reply(q);
    return;
  }

  const quantity = ctx.parsed.quantity ?? 1;

  if (info.restaurantQuery) {
    const res = await ctx.callTool('search_restaurants', { query: info.restaurantQuery, page_size: 5, open_now: true });
    if (!res.ok) {
      ctx.reply(`I could not search right now: ${res.error?.message ?? 'unknown error'}`);
      return;
    }
    if (!res.data.restaurants.length) {
      const alt = await ctx.callTool('search_restaurants', { query: info.restaurantFallback, page_size: 5, open_now: true });
      const names = alt.ok ? alt.data.restaurants.map((r: any) => r.name) : [];
      ctx.reply(
        `I could not find a restaurant called "${info.restaurantQuery}" in ${ctx.profile.city}.` +
          (names.length ? ` Open options with a similar name: ${names.join(', ')}. Would you like to order from one of these?` : ' Please check the name.'),
      );
      return;
    }
    const r = res.data.restaurants[0];
    const dish = r.matching_dishes[0];
    if (!(await addDish(ctx, dish.id, quantity))) return;
    await showPreview(ctx);
    return;
  }

  const searchArgs: Record<string, unknown> = { page_size: 5, open_now: true };
  if (info.query) searchArgs.query = info.query;
  if (info.cuisine) searchArgs.cuisine = info.cuisine;
  if (ctx.parsed.spicy) searchArgs.spice_level = 3;
  if (ctx.parsed.max_eta_minutes) searchArgs.max_eta_minutes = ctx.parsed.max_eta_minutes;

  const res = await ctx.callTool('search_restaurants', searchArgs);
  if (!res.ok) {
    ctx.reply(`I could not search right now: ${res.error?.message ?? 'unknown error'}`);
    return;
  }

  if (!res.data.restaurants.length && info.query) {
    // maybe the dish is unsafe or absent: try a broader alternative
    const altInfo = { ...info };
    let altQuery = info.query;
    if (info.allergenHint) {
      const stem = info.allergenHint.endsWith('s') ? info.allergenHint.slice(0, -1) : info.allergenHint;
      altQuery = info.query
        .split(' ')
        .filter((w) => w !== info.allergenHint && w !== stem)
        .join(' ');
    }
    if (altQuery && altQuery !== info.query) {
      const alt = await ctx.callTool('search_restaurants', { query: altQuery, page_size: 5, open_now: true });
      if (alt.ok && alt.data.restaurants.length) {
        const dish = alt.data.restaurants[0].matching_dishes[0];
        const hasAllergy = ctx.state.constraints.exclude_allergens.length > 0 || (ctx.profile.allergens ?? []).length > 0;
        const allergyNote = hasAllergy
          ? ` That option contains something on your allergy list, so I cannot order it. Here is a safe alternative instead: ${dish.name} from ${alt.data.restaurants[0].name}.`
          : ` I could not find "${info.query}", but here is a close alternative: ${dish.name} from ${alt.data.restaurants[0].name}.`;
        ctx.reply(allergyNote);
        if (!(await addDish(ctx, dish.id, quantity))) return;
        await showPreview(ctx);
        return;
      }
    }
    // try the individual words of the query (e.g. "paneer biryani" -> "biryani" or "paneer") before giving up on the dish
    const words = info.query.split(' ').filter((w) => w.length >= 3);
    for (const w of [...words].reverse()) {
      if (w === info.query) continue;
      const wordSearch = await ctx.callTool('search_restaurants', { ...searchArgs, query: w });
      if (wordSearch.ok && wordSearch.data.restaurants.length) {
        const wr = wordSearch.data.restaurants[0];
        const wd = wr.matching_dishes[0];
        ctx.reply(`I could not find "${info.query}" in ${ctx.profile.city}, but here is a close alternative: ${wd.name} from ${wr.name}. `);
        if (!(await addDish(ctx, wd.id, quantity))) return;
        await showPreview(ctx);
        return;
      }
    }
    // no alternative: try any safe dish in the requested cuisine (or any cuisine)
    const fallbackArgs: Record<string, unknown> = { page_size: 3, open_now: true };
    if (info.cuisine) fallbackArgs.cuisine = info.cuisine;
    const anySafe = await ctx.callTool('search_restaurants', fallbackArgs);
    if (anySafe.ok && anySafe.data.restaurants.length) {
      const dish = anySafe.data.restaurants[0].matching_dishes[0];
      ctx.reply(
        `I could not find a safe match for "${info.query}" with your diet and allergy constraints. I can offer ${dish.name} from ${anySafe.data.restaurants[0].name} instead.`,
      );
      if (!(await addDish(ctx, dish.id, quantity))) return;
      await showPreview(ctx);
      return;
    }
    const constraints: string[] = [];
    if (ctx.state.constraints.diet ?? ctx.profile.diet) constraints.push(`diet: ${ctx.state.constraints.diet ?? ctx.profile.diet}`);
    const allergies = [...new Set([...(ctx.profile.allergens ?? []), ...ctx.state.constraints.exclude_allergens])];
    if (allergies.length) constraints.push(`allergens: ${allergies.join(', ')}`);
    ctx.reply(
      `I could not find "${info.query}" in ${ctx.profile.city} that fits your ${constraints.join(' and ') || 'constraints'}. To make it possible, relax one of these constraints (for example the allergen or the cuisine).`,
    );
    void altInfo;
    return;
  }

  if (!res.data.restaurants.length) {
    ctx.reply(
      `I could not find anything that fits your diet and allergy constraints in ${ctx.profile.city}. If you relax one constraint (for example the cuisine or the spice level), I can look again.`,
    );
    return;
  }

  // choose a dish
  const matches: Array<{ restaurant: any; dish: any }> = [];
  for (const r of res.data.restaurants) for (const d of r.matching_dishes) matches.push({ restaurant: r, dish: d });
  if (ctx.parsed.light) {
    matches.sort((a, b) => a.dish.spice_level - b.dish.spice_level || a.dish.price_paise - b.dish.price_paise || b.dish.rating - a.dish.rating);
  }
  const picked = matches[0]!;
  if (!(await addDish(ctx, picked.dish.id, quantity))) return;
  ctx.reply(
    `I picked ${picked.dish.name} from ${picked.restaurant.name} (₹${picked.dish.price} per plate, spice level ${picked.dish.spice_level}, about ${picked.restaurant.eta_minutes} min). `,
  );
  await showPreview(ctx);
}
