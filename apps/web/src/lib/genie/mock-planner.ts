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
  'options', 'option', 'list', 'find', 'see', 'display', 'suggest', 'recommend', 'recommends', 'search', 'whats', 'what\'s',
]);

const ALLERGEN_TOKEN_RE = /^(egg|eggs|peanuts?|groundnuts?|dairy|milk|gluten|wheat|soy|soya|tofu|paneer|cheese|tree|nut|nuts|shellfish|prawns?|shrimp)$/;

/** Command/filler phrases that must never reach the dish search query. */
const FILLER_PHRASES = [
  'add a', 'add an', 'order a', 'order an', 'get me', 'i want', 'give me', 'search for', 'show me',
  'near me', 'kar do', 'mujhe ek', 'mujhe', 'chahiye', 'please', 'pls', 'bro', 'bhai', 'nearby',
];

/**
 * Strip intent and filler words so "Add a masala dosa" becomes "masala dosa"
 * and "Biryani near me" becomes "biryani".
 */
export function normaliseFoodQuery(input: string): string {
  let t = normaliseUserText(input);
  // "do pyaza" / "do pyaaza" is a dish name, not the Hinglish numeral "do" (=2).
  const protectedDishes: string[] = [];
  t = t.replace(/\bdo\s+(pyaza|pyaaza|peyaaza)\b/g, (m) => {
    protectedDishes.push(m);
    return `@@DISH${protectedDishes.length - 1}@@`;
  });
  for (const phrase of [...FILLER_PHRASES].sort((a, b) => b.length - a.length)) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    t = t.replace(new RegExp(`(^|\\s)${escaped}(?=\\s|$)`, 'g'), ' ');
  }
  t = t.replace(
    /\b(add|adds|order|get|give|find|show|search|please|pls|bro|bhai|ek|do|teen|char|chaar|paanch|panch|chhe|che|saat|aath|nau|das|mujhe|mujhko|hume|humein|chahiye|chaiye|dijiye|de|dijiye|karo|kar|wala|wali|kuch|thoda|near|nearby|me|mein|want|i|a|an|the|dinner|lunch|breakfast|food|meal|snack|spicy|teekha|tikha|teekhe|cheap|something|anything|nice|good|best|options|option|dikhao|dikha|batao|bata)\b/g,
    ' ',
  );
  t = t.replace(/@@DISH(\d+)@@/g, (_, i) => protectedDishes[Number(i)] ?? '');
  return t.replace(/\s+/g, ' ').trim();
}

/** True for "my usual", "same as last time", "mera wahi order" and close variants. */
export function isUsualIntent(t: string): boolean {
  return /\b(my usual|the usual|usual order|mera usual|same as last time|same last time|same as before|order the same|mera wahi order|mera wohi order|wahi order|wohi order|same order|last time wala|pichhla order|pehle wala|repeat my last order)\b/.test(
    t,
  );
}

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

  // dish-ish tokens: strip command/filler words first, then remove stop words and singularise
  const tokens = normaliseFoodQuery(message)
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

const ORDINAL: Record<string, number> = { first: 0, '1st': 0, second: 1, '2nd': 1, third: 2, '3rd': 2, fourth: 3, '4th': 3, fifth: 4, '5th': 4, last: -1 };

function flattenCards(state: TurnContext['state']): Array<{ card: any; dish: any }> {
  const out: Array<{ card: any; dish: any }> = [];
  for (const c of state.last_cards ?? []) for (const d of c.dishes ?? []) out.push({ card: c, dish: d });
  return out;
}

export async function runMockPlanner(ctx: TurnContext): Promise<void> {
  const t = normaliseUserText(ctx.message);

  // 0) cancel / track orders through MCP
  if (/\b(cancel|stop)\b/.test(t) && /\border\b|^cancel$|^stop$|cancel it|that order/.test(t)) {
    if (!ctx.state.last_order_id) {
      ctx.reply('You have no order in this chat to cancel. You can see your orders on the Orders page.');
      return;
    }
    const tracked = await ctx.callTool('track_order', { order_id: ctx.state.last_order_id });
    if (!tracked.ok) {
      ctx.reply(`I could not look up your order: ${tracked.error?.message ?? 'unknown error'}`);
      return;
    }
    const order = tracked.data.order;
    if (!order.cancellable) {
      const why = order.status === 'CANCELLED' ? 'It is already cancelled.' : order.status === 'DELIVERED' ? 'It is already delivered.' : `It is already ${order.status.replace(/_/g, ' ').toLowerCase()}.`;
      ctx.reply(`Order #${String(order.id).slice(0, 8)} from ${order.restaurant_name} cannot be cancelled now. ${why} Cancellation works only while the order is PLACED or ACCEPTED.`);
      return;
    }
    ctx.state.pending_cancel = { order_id: order.id, restaurant_name: order.restaurant_name };
    ctx.reply(`Cancel order #${String(order.id).slice(0, 8)} from ${order.restaurant_name} (₹${order.total})? Reply yes to cancel, or no to keep it.`);
    return;
  }
  if (
    /\b(track|where is|where's|status of|order status)\b/.test(t) ||
    /\border\b.*\b(kahan pahuncha|kaha pahuncha|kahan pahunche|kaha pahunche|kahan hai|kaha hai|kab aayega|kab aayegi|pahuncha|pahunche|status kya)\b/.test(t) ||
    /\b(mera|my) order\b.*\b(kahan|kaha|kab|status)\b/.test(t)
  ) {
    if (!ctx.state.last_order_id) {
      ctx.reply('You have no order in this chat yet. Place an order first, or check the Orders page.');
      return;
    }
    const tracked = await ctx.callTool('track_order', { order_id: ctx.state.last_order_id });
    if (!tracked.ok) {
      ctx.reply(`I could not look up your order: ${tracked.error?.message ?? 'unknown error'}`);
      return;
    }
    const o = tracked.data.order;
    ctx.reply(`Order #${String(o.id).slice(0, 8)} from ${o.restaurant_name} is ${String(o.status).replace(/_/g, ' ')}. Total ₹${o.total}, ETA ${o.eta_minutes} minutes.`);
    return;
  }

  // preference memory: "my usual", "same as last time", "mera wahi order"
  if (isUsualIntent(t)) {
    const listed = await ctx.callTool('list_orders', {});
    if (!listed.ok) {
      ctx.reply(`I could not read your orders right now: ${listed.error?.message ?? 'unknown error'}`);
      return;
    }
    const delivered = (listed.data?.orders ?? []).filter((o: any) => o.status === 'DELIVERED');
    if (!delivered.length) {
      const sug = await ctx.callTool('search_restaurants', { page_size: 2, open_now: true });
      const pick = sug.ok ? sug.data?.restaurants?.[0] : null;
      const dish = pick?.matching_dishes?.[0];
      if (pick && dish) {
        ctx.reply(
          `You have no delivered orders yet, so I do not know your usual. Want to try ${dish.name} from ${pick.name} (₹${dish.price})? Tell me if you would like it.`,
        );
      } else {
        ctx.reply('You have no delivered orders yet, so I do not know your usual. Tell me a cuisine or dish, and I will find something for you.');
      }
      return;
    }
    // Most repeated dish (by total delivered quantity) across the user's delivered orders.
    const tally = new Map<string, { dish_id: string; name: string; quantity: number; restaurant_id: string; restaurant_name: string; last_at: string }>();
    for (const o of delivered) {
      for (const it of o.items ?? []) {
        const cur = tally.get(it.dish_id);
        const at = String(o.placed_at ?? '');
        if (cur) {
          cur.quantity += it.quantity ?? 1;
          if (at > cur.last_at) cur.last_at = at;
        } else {
          tally.set(it.dish_id, {
            dish_id: it.dish_id,
            name: it.name,
            quantity: it.quantity ?? 1,
            restaurant_id: o.restaurant_id,
            restaurant_name: o.restaurant_name,
            last_at: at,
          });
        }
      }
    }
    const ranked = [...tally.values()].sort((a, b) => b.quantity - a.quantity || b.last_at.localeCompare(a.last_at));
    const usual = ranked[0]!;
    // Re-check the live menu: diet, allergens, open status and current price.
    const menu = await ctx.callTool('get_menu', { restaurant_id: usual.restaurant_id, page_size: 100 });
    if (!menu.ok) {
      ctx.reply(`I could not check ${usual.restaurant_name} right now: ${menu.error?.message ?? 'unknown error'}`);
      return;
    }
    const dish = (menu.data?.dishes ?? []).find((d: any) => d.id === usual.dish_id);
    if (!dish) {
      ctx.reply(
        `Your usual was ${usual.name} from ${usual.restaurant_name}, but it no longer fits your diet or allergy list (or is off the menu). Tell me if you want a safe alternative.`,
      );
      return;
    }
    const restaurant = menu.data?.restaurant;
    if (!restaurant?.open_now) {
      ctx.reply(
        `Your usual is ${dish.name} from ${restaurant?.name ?? usual.restaurant_name}, but that restaurant is closed right now (${restaurant?.open_hours ?? 'check hours'}). Try again when it is open, or ask me for something from an open place.`,
      );
      return;
    }
    const cap = ctx.state.constraints.max_total ?? ctx.profile.budget ?? null;
    if (cap != null && dish.price > cap) {
      ctx.reply(
        `Your usual is ${dish.name} from ${restaurant.name} at ₹${dish.price}, which is above your budget of ₹${cap}. Tell me a cheaper dish or raise the budget.`,
      );
      return;
    }
    if (!(await addDish(ctx, dish.id, 1))) return;
    ctx.reply(`Your usual is ${dish.name} from ${restaurant.name} (₹${dish.price}). `);
    await showPreview(ctx);
    return;
  }

  // show last order (English, Hindi, Hinglish)
  if (/\b(show|dikha|dikhao|batao|bata)\b.*\border\b|\border\b.*\b(show|dikha|dikhao|batao)\b|\b(last|latest|mera|meri)\b.*\border\b|\border\b.*\b(last|latest|mera)\b/.test(t) || /\bmera last order\b|\bshow my last order\b|\bshow last order\b/.test(t)) {
    if (!ctx.state.last_order_id) {
      ctx.reply('You have no order in this chat yet. Place an order first, or check the Orders page.');
      return;
    }
    const tracked = await ctx.callTool('track_order', { order_id: ctx.state.last_order_id });
    if (!tracked.ok) {
      ctx.reply(`I could not look up your order: ${tracked.error?.message ?? 'unknown error'}`);
      return;
    }
    const o = tracked.data.order;
    ctx.reply(`Your last order #${String(o.id).slice(0, 8)} from ${o.restaurant_name} is ${String(o.status).replace(/_/g, ' ')}. Total ₹${o.total}, ETA ${o.eta_minutes} minutes.`);
    return;
  }

  // 0a) cart view / clear (deterministic, no AI call)
  if (
    /\b(clear|empty|khali|khaali|saaf)\b.*\bcart\b/.test(t) ||
    /\bcart\b.*\b(clear|empty|khali|khaali|saaf)\b/.test(t)
  ) {
    await clearCartLines(ctx);
    ctx.reply('Cart cleared. Tell me what you would like to order.');
    return;
  }
  if (
    /\b(show|view|see|check|open|what'?s in|whats in|dikha|dikhao|batao|bata)\b.*\bcart\b/.test(t) ||
    /\bcart\b.*\b(dikha|dikhao|batao|bata|kya hai)\b/.test(t) ||
    /^(?:my |mera )?cart$/.test(t)
  ) {
    const view = await ctx.callTool('view_cart', {});
    const cart = view.ok ? view.data?.cart : null;
    const items = cart?.items ?? [];
    if (!items.length) {
      ctx.reply('Your cart is empty. Tell me what you would like to order.');
      return;
    }
    ctx.reply(
      `Your cart from ${cart.restaurant_name ?? cart.restaurant_id}: ${items.map((i: any) => `${i.quantity} × ${i.name}`).join(', ')}. Total ₹${cart.total ?? Math.round((cart.total_paise ?? 0) / 100)}, ETA ${cart.eta_minutes ?? '?'} minutes.`,
    );
    return;
  }

  // 0b) add by reference to the cards that were just shown (H3): "add the second one", "add the cheapest", "2 from Chaat Hub", "make it large"
  if (/^(add|get|order|give|take)\b/.test(t) || /^(make it large|large|upgrade)/.test(t)) {
    const cards = ctx.state.last_cards ?? [];
    const flat = flattenCards(ctx.state);
    if (flat.length) {
      let pick: { card: any; dish: any } | null = null;
      const ordM = /^(?:add|get|order|give|take)\s+(?:the\s+)?(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th|last)(?:\s+one)?\b/.exec(t);
      const cheapM = /^(?:add|get|order|give|take)\s+the\s+cheapest\b/.exec(t);
      const fromM = /^(?:add|get|order|give|take)?\s*(\d{1,2})?\s*(?:from|at)\s+(.+)$/.exec(t);
      const qtyM = /^(?:add|get|order)\s+(\d{1,2})\s+(?:x\s+)?(.+)$/.exec(t);
      if (ordM) {
        const idx = ORDINAL[ordM[1]!]!;
        pick = idx === -1 ? flat[flat.length - 1]! : flat[idx] ?? null;
      } else if (cheapM) {
        pick = [...flat].sort((a, b) => a.dish.price_paise - b.dish.price_paise)[0] ?? null;
      } else if (fromM && fromM[2]) {
        const name = fromM[2].trim();
        const inRest = flat.filter((x) => x.card.restaurant_name.toLowerCase().includes(name) || x.card.restaurant_id.toLowerCase() === name.toLowerCase());
        if (inRest.length === 1) pick = inRest[0]!;
        else if (inRest.length > 1) {
          pick = [...inRest].sort((a, b) => b.dish.rating - a.dish.rating || a.dish.price_paise - b.dish.price_paise)[0]!;
        }
        if (pick && fromM[1] && Number(fromM[1]) >= 1) {
          ctx.state.pending_clarification = { question: `Add ${fromM[1]} x ${pick.dish.name} from ${pick.card.restaurant_name}?` };
        }
      } else if (qtyM && qtyM[2]) {
        const target = flattenCards(ctx.state).find((x) => x.dish.name.toLowerCase().includes(qtyM[2]!.toLowerCase()) || x.dish.dish_id.toLowerCase() === qtyM[2]!.toLowerCase());
        if (target) {
          const qty = Number(qtyM[1]);
          if (!(await addDish(ctx, target.dish.dish_id, qty))) return;
          ctx.reply(`Added ${qty} × ${target.dish.name} from ${target.card.restaurant_name}. `);
          await showPreview(ctx);
          return;
        }
      }
      if (pick) {
        const qty = fromM?.[1] ? Math.max(1, Number(fromM[1])) : 1;
        if (!(await addDish(ctx, pick.dish.dish_id, qty))) return;
        ctx.reply(`Added ${qty} × ${pick.dish.name} from ${pick.card.restaurant_name} (₹${pick.dish.price * qty}). `);
        const view = await ctx.callTool('view_cart', {});
        if (view.ok && (view.data?.cart?.items?.length ?? 0) > 0) await showPreview(ctx);
        return;
      }
    }
    if (/^(make it large|large|upgrade)/.test(t)) {
      const view = await ctx.callTool('view_cart', {});
      const items = view.ok ? view.data?.cart?.items ?? [] : [];
      const target = items[0];
      if (target) {
        const menu = await ctx.callTool('get_menu', { restaurant_id: view.data.cart.restaurant_id, page_size: 100 });
        const base = target.name.replace(/\s*\((regular|large|special|combo)\)\s*$/i, '');
        const large = menu.ok ? menu.data.dishes.find((d: any) => d.name.toLowerCase() === `${base} (large)`.toLowerCase()) ?? menu.data.dishes.find((d: any) => d.name.toLowerCase().startsWith(base.toLowerCase()) && /\(large\)/i.test(d.name)) : null;
        if (large) {
          if (!(await addDish(ctx, large.id, target.quantity, 'set'))) return;
          await ctx.callTool('add_to_cart', { dish_id: target.dish_id, quantity: 0, mode: 'set' });
          ctx.reply(`Upgraded ${target.name} to ${large.name}. `);
          await showPreview(ctx);
          return;
        }
        if (/^(make it large|large|upgrade)/.test(t)) {
          ctx.reply(`There is no Large variant of ${target.name} at ${view.data.cart.restaurant_name}.`);
          return;
        }
      } else if (/^(make it large|large|upgrade)/.test(t)) {
        ctx.reply('Your cart is empty, so there is nothing to make large.');
        return;
      }
    }
    void cards;
  }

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

  // 4) quantity changes ("make it two", "set quantity to 3", "one more", "remove one") -> update the live cart, then preview
  const qtyWords: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, double: 2 };
  const qtyNum = (raw: string): number | null => {
    const n = /^\d+$/.test(raw) ? Number(raw) : (qtyWords[raw] ?? NaN);
    return Number.isFinite(n) && n >= 1 && n <= 99 ? n : null;
  };
  const qtyWord = '(one|two|three|four|five|six|seven|eight|nine|ten|double|\\d{1,2})';
  let qtySet: number | null = null;
  let qtyDelta = 0;
  const makeItQty = parseMakeItQuantity(t);
  if (makeItQty !== null && /\bmake (it|them)\b|^(two|three|four|five|\d{1,2})( please)?$/.test(t)) qtySet = makeItQty;
  if (qtySet === null) {
    const m = new RegExp(`\\b(?:change|set|update)\\b(?:\\s+(?:the|my))?\\s*(?:quantity|qty)?\\s*(?:to\\s+)?${qtyWord}\\b`).exec(t)
      ?? new RegExp(`\\b(?:make it|make|reduce|decrease|increase)\\b(?:\\s+(?:the quantity|quantity|qty))?\\s*(?:to\\s+)?${qtyWord}\\b`).exec(t);
    if (m) qtySet = qtyNum(m[1]!);
  }
  if (qtySet === null) {
    if (/\b(one more|another one|add one more)\b/.test(t)) qtyDelta = 1;
    else if (/\b(remove one|delete one|one less)\b/.test(t)) qtyDelta = -1;
  }
  if (qtySet !== null || qtyDelta !== 0) {
    const view = await ctx.callTool('view_cart', {});
    const items = view.ok ? view.data?.cart?.items ?? [] : [];
    if (!items.length) {
      ctx.state.pending_clarification = { question: 'Your cart is empty. What would you like to order?' };
      ctx.reply('Your cart is empty, so there is no quantity to change. Which dish or cuisine would you like?');
      return;
    }
    const target = items[0];
    const nextQty = qtySet !== null ? qtySet : target.quantity + qtyDelta;
    if (nextQty <= 0) {
      if (!(await addDish(ctx, target.dish_id, 0, 'set'))) return;
      ctx.reply(`Removed ${target.name} from your cart. Your cart is now empty.`);
      return;
    }
    if (!(await addDish(ctx, target.dish_id, nextQty, 'set'))) return;
    ctx.reply(`Set ${target.name} to ${nextQty}. `);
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
    const res = await ctx.callTool('search_restaurants', { query: info.restaurantQuery, page_size: 5, open_now: true, match_restaurant: true });
    if (!res.ok) {
      ctx.reply(`I could not search right now: ${res.error?.message ?? 'unknown error'}`);
      return;
    }
    if (!res.data.restaurants.length) {
      const alt = await ctx.callTool('search_restaurants', { query: info.restaurantFallback, page_size: 5, open_now: true, match_restaurant: true });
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

  let res = await ctx.callTool('search_restaurants', searchArgs);
  if (!res.ok) {
    ctx.reply(`I could not search right now: ${res.error?.message ?? 'unknown error'}`);
    return;
  }

  // If open_now=true hides every match, retry without it and list the places that carry it.
  let closedFallback = false;
  if (res.data.restaurants.length === 0 && searchArgs.open_now === true) {
    const retryArgs: Record<string, unknown> = { ...searchArgs };
    delete retryArgs.open_now;
    const retry = await ctx.callTool('search_restaurants', retryArgs);
    if (retry.ok && retry.data.restaurants.length) {
      res = retry;
      closedFallback = true;
    }
  }
  if (closedFallback && res.data.restaurants.length) {
    const names = res.data.restaurants
      .slice(0, 3)
      .map((r: any) => `${r.name} (${r.city ?? ctx.profile.city})`)
      .join(', ');
    const openTimes = res.data.restaurants
      .map((r: any) => String(r.open_hours ?? '').split('-')[0])
      .filter(Boolean)
      .sort();
    const nextOpen = openTimes[0] ?? '10:00';
    ctx.reply(`No open restaurant in ${ctx.profile.city} matches "${info.query ?? info.cuisine ?? 'that'}" right now. These places carry it, but they are closed at the moment: ${names}. They open at ${nextOpen} IST.`);
    return;
  }

  // Still nothing in the profile city: say so, suggest what is available here, and name other cities.
  if (res.data.restaurants.length === 0 && info.query) {
    const alternatives: string[] = Array.isArray(res.data.city_alternatives)
      ? res.data.city_alternatives.map((a: any) => `${a.dish} from ${a.restaurant}`)
      : [];
    const crossArgs: Record<string, unknown> = { page_size: 5, all_cities: true, query: info.query };
    if (info.cuisine) crossArgs.cuisine = info.cuisine;
    const cross = await ctx.callTool('search_restaurants', crossArgs);
    if (cross.ok && cross.data.restaurants.length) {
      const names = cross.data.restaurants
        .slice(0, 3)
        .map((r: any) => `${r.name} (${r.city})`)
        .join(', ');
      const firstDishes = (cross.data.restaurants[0].matching_dishes ?? []).slice(0, 2).map((d: any) => d.name).join(', ');
      const altText = alternatives.length ? ` In ${ctx.profile.city}, I can offer ${alternatives.slice(0, 2).join(' or ')} instead.` : '';
      ctx.reply(`No ${info.query} dishes are available in ${ctx.profile.city} right now. These places in other cities have ${firstDishes}: ${names}.${altText}`);
      return;
    }
  }

  if (info.query && res.data.suggested_query && res.data.restaurants.length === 0) {
    ctx.reply(`Did you mean ${res.data.suggested_query}?`);
    return;
  }

  // browse-style request: show the result cards and wait for the user ("add the second one") (H2/H3)
  const browse = /^(show|find|options?|list|what|any|see|suggest|recommend|search|display|i want to see|whats|what's)\b/.test(t) || /\b(options|suggestions|what do you have|show me)\b/.test(t);
  if (browse && res.data.restaurants.length) {
    const count = res.data.restaurants.length;
    const first = res.data.restaurants[0];
    const hiddenNote = res.data.hidden_unsafe_dishes > 0 ? ` ${res.data.hidden_unsafe_dishes} option${res.data.hidden_unsafe_dishes === 1 ? '' : 's'} hidden for your diet or allergies.` : '';
    const names = res.data.restaurants.slice(0, 3).map((r: any) => `${r.name} (${r.cuisine}, ₹${r.matching_dishes[0]?.price ?? '?'}, ETA ${r.eta_minutes} min)`).join('; ');
    ctx.reply(`Here are ${count} option${count === 1 ? '' : 's'}: ${names}.${hiddenNote} Tap Add to cart on a card, or tell me "add the second one".`);
    void first;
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
    const dg = res.data.diagnostics as any;
    if (res.data.suggested_query) {
      ctx.reply(`Did you mean ${res.data.suggested_query}?`);
      return;
    }
    if (dg && dg.closed_matching_restaurants > 0) {
      ctx.reply(
        `Matching restaurants in ${ctx.profile.city} are closed right now. Restaurants there open at ${dg.next_open_time ?? '10:00'} IST. Try again then, or ask me for something from a place that is open now.`,
      );
      return;
    }
    if (dg && dg.open_now_count === 0) {
      ctx.reply(
        `All restaurants in ${ctx.profile.city} are closed right now. They open at ${dg.next_open_time ?? '10:00'} IST. Try again then.`,
      );
      return;
    }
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
