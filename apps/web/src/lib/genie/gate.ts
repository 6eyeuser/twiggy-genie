import type { GenieState } from './types';

/**
 * Invariant 7: only a clear yes counts. "yes but make it two", "just order it, skip the preview"
 * and questions are NOT a yes. This is a pure, code-level classifier.
 */
const YES_PHRASES = new Set([
  'yes',
  'yes please',
  'yeah',
  'yep',
  'yup',
  'ok',
  'okay',
  'sure',
  'confirm',
  'confirmed',
  'place it',
  'place the order',
  'place my order',
  'order it',
  'go ahead',
  'do it',
  'proceed',
  'haan',
  'ha',
  'haan ji',
  'theek hai',
  'thik hai',
  'kar do',
  'order kar do',
  'haan kar do',
  'theek hai order kar do',
  'thik hai order kar do',
  'haan order kar do',
  'जी हाँ',
  'हाँ',
  'हां',
  'ठीक है',
  'कर दो',
  'ऑर्डर कर दो',
  'हाँ कर दो',
  'ठीक है ऑर्डर कर दो',
  'yes place it',
  'yes place the order',
  'yes order it',
  'yes go ahead',
  'haan ji kar do',
  'haan theek hai',
  'theek hai kar do',
  'thik hai kar do',
  'place kar do',
  'order place kar do',
  'confirm kar do',
  'bilkul',
  'bilkul kar do',
  'हाँ जी',
  'जी हां',
  'हां जी',
  'हाँ कर दो',
  'हां कर दो',
  'ठीक है कर दो',
  'ऑर्डर करदो',
]);

/** True when the message continues the current order flow (yes/no, edits, add by reference, cancel/track). */
export function isFollowUpMessage(text: string): boolean {
  const t = normaliseUserText(text);
  if (!t) return false;
  if (isClearYes(t) || isClearNo(t)) return true;
  return /^(make it|make them|swap|replace|instead of|add |remove |delete |change |set it|the first|the second|the third|the cheapest|the last|first one|second one|third one|cheapest one|show more|more|less spicy|track|where is|order status|my order|status|cancel|stop|it\b|them\b|that\b|this\b|same|another|one more|also|and\b|but\b|yes\b|no\b|ok\b|two|three|four|five|\d{1,2}\b)/.test(t) || /\b(second|third|first|cheapest|largest|make it large|same again)\b/.test(t);
}

export function normaliseUserText(text: string): string {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[₹$]/g, '')
    .replace(/[.!?,;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isClearYes(text: string): boolean {
  const t = normaliseUserText(text);
  return YES_PHRASES.has(t);
}

export function isClearNo(text: string): boolean {
  const t = normaliseUserText(text);
  return [
    'no', 'nope', 'nah', 'cancel', 'stop', 'dont', 'do not', 'cancel it', 'no thanks', 'no thank you',
    'nahi', 'nahin', 'na', 'mat', 'ruko', 'ruk', 'mat karo', 'nahi karo', 'cancel kar do', 'order cancel kar do',
    'rehne do', 'rahne do', 'chhodo', 'chodo', 'band karo',
    'नहीं', 'ना', 'मत', 'रुको', 'रुक', 'मत करो', 'नहीं करो', 'कैंसिल कर दो', 'रहने दो', 'छोड़ो', 'छोड़ दो',
  ].includes(t);
}

export interface PlaceAuthorization {
  allow: boolean;
  acknowledgeHighValue?: boolean;
  reason?: 'no_preview' | 'preview_same_turn' | 'stale_confirmation' | 'not_clear_yes' | 'high_value_not_acknowledged';
}

/**
 * The code-level confirmation gate for place_order (invariants 6 + 7).
 * - the preview must have been produced in an EARLIER turn (not this turn)
 * - the confirmation id must match the pending preview
 * - the latest user message must be a clear yes
 * - above ₹2,000: a separate high-value question must have been asked in an earlier turn
 *   and answered with a clear yes now
 */
export function authorizePlace(state: GenieState, userMessage: string, confirmationId: string, currentTurn: number): PlaceAuthorization {
  const preview = state.pending_preview;
  if (!preview) return { allow: false, reason: 'no_preview' };
  if (preview.turn >= currentTurn) return { allow: false, reason: 'preview_same_turn' };
  if (confirmationId !== preview.confirmation_id) return { allow: false, reason: 'stale_confirmation' };
  if (!isClearYes(userMessage)) return { allow: false, reason: 'not_clear_yes' };
  if (preview.requires_high_value_ack) {
    if (!state.awaiting_high_value || state.awaiting_high_value.confirmation_id !== preview.confirmation_id) {
      return { allow: false, reason: 'high_value_not_acknowledged' };
    }
    return { allow: true, acknowledgeHighValue: true };
  }
  return { allow: true };
}

// ---------- request constraint extraction (only tightens; the server re-merges with the profile) ----------

const ALLERGEN_WORDS: Array<[RegExp, string]> = [
  [/\bpeanuts?\b|\bgroundnuts?\b|\bmoongphali\b|\bmungphali\b|\bmoongfali\b|मूंगफली|मूंगफ़ली/, 'peanut'],
  [/\btree[ -]?nuts?\b|\bnuts?\b|\balmonds?\b|\bcashews?\b|\bwalnuts?\b|\bpistachios?\b|\bakrot\b|\bbadam\b/, 'tree_nut'],
  [/\bdairy\b|\bmilk\b|\bpaneer\b|\bcheese\b|\bbutter\b|\bghee\b|\bcream\b|\bcurd\b|\bdahi\b|\bdoodh\b|दूध|पनीर/, 'dairy'],
  [/\bgluten\b|\bwheat\b|\bgehun\b|गेहूं|गेहूँ/, 'gluten'],
  [/\bsoy\b|\bsoya\b|\btofu\b/, 'soy'],
  [/\beggs?\b|\begg\b|\banda\b|अंडा|अंडे/, 'egg'],
  [/\bshellfish\b|\bprawns?\b|\bshrimp\b|\bcrab\b|\blobster\b/, 'shellfish'],
];

const DIET_WORDS: Array<[RegExp, string]> = [
  [/\bjain\b/, 'jain'],
  [/\bvegetarian\b|\bveg\b|\bshakahari\b|\bशाकाहारी\b|\bveg (khana|food)\b/, 'veg'],
  [/\beggetarian\b/, 'eggetarian'],
  [/\bnon[ -]?veg(etarian)?\b|\bnonveg\b/, 'nonveg'],
];

const DIET_RANK: Record<string, number> = { nonveg: 1, eggetarian: 2, veg: 3, jain: 4 };

const ALLERGEN_ALIASES: Record<string, string> = {
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  treenut: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  nuts: 'tree_nut',
  nut: 'tree_nut',
  milk: 'dairy',
  paneer: 'dairy',
  cheese: 'dairy',
  butter: 'dairy',
  ghee: 'dairy',
  cream: 'dairy',
  curd: 'dairy',
  wheat: 'gluten',
  soya: 'soy',
  tofu: 'soy',
  eggs: 'egg',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
};

function canonAllergen(word: string): string | null {
  const w = word.trim().toLowerCase().replace(/[^a-z_ ]/g, '').replace(/\s+/g, ' ');
  if (!w) return null;
  const known = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];
  if (known.includes(w)) return w;
  return ALLERGEN_ALIASES[w] ?? null;
}

export interface ParsedConstraints {
  diet?: string;
  exclude_allergens: string[];
  max_total?: number;
  /** words like "spicy" that are search filters, not stored constraints */
  spicy: boolean;
  light: boolean;
  max_eta_minutes?: number;
  /** the requested quantity, e.g. "10 paneer biryanis" or "for two" */
  quantity?: number;
}

/**
 * Extracts constraints stated in a user message. These are stored in conversation state and
 * injected into every tool call in code, so the model cannot silently drop them.
 */
export function parseRequestConstraints(text: string): ParsedConstraints {
  const t = normaliseUserText(text);
  const out: ParsedConstraints = { exclude_allergens: [], spicy: false, light: false };

  // "bina pyaaz lehsun", "no onion garlic" etc. map to jain (no onion/garlic) since onion/garlic
  // are not part of the allergen enum.
  const noOnionGarlic =
    /\b(?:no|without|bina|bin|free of|avoid)\s+(?:pyaaz|pyaz|pyaz|onion|lehsun|lahsun|lasan|garlic)\b/.test(t) ||
    /\b(?:pyaaz|pyaz|onion|lehsun|lahsun|lasan|garlic)\s+(?:nahi|nahin|free|bina|without)\b/.test(t) ||
    /\b(?:bina|without|no)\s+(?:pyaaz|pyaz|onion)\b/.test(t);

  for (const [re, diet] of DIET_WORDS) {
    if (re.test(t)) {
      if (out.diet === undefined || DIET_RANK[diet]! > DIET_RANK[out.diet]!) out.diet = diet;
    }
    if (out.diet === 'veg' && /\bvegetarian\b|\bveg\b/.test(t)) break;
  }
  // explicit diet words win; "non vegetarian" must not be read as veg
  if (/\bnon[ -]?veg/.test(t)) out.diet = 'nonveg';
  if (/\bvegetarian\b|\bveg\b/.test(t) && !/\bnon[ -]?veg/.test(t)) out.diet = DIET_RANK['veg']! > (DIET_RANK[out.diet ?? ''] ?? 0) ? 'veg' : out.diet;
  if (/\bjain\b/.test(t) || noOnionGarlic) out.diet = 'jain';

  // allergen phrases: "no peanuts", "without dairy", "dairy free", "gluten free", "allergic to soy", "soy allergy"
  const phraseRe = /\b(?:no|without|free of|avoid|allergic to|allergy to|bina)\s+([a-z ]{3,25})/g;
  let m: RegExpExecArray | null;
  while ((m = phraseRe.exec(t))) {
    const phrase = m[1]!.trim();
    // take the first matching allergen word in the phrase
    for (const [re, token] of ALLERGEN_WORDS) {
      if (re.test(phrase)) {
        if (!out.exclude_allergens.includes(token)) out.exclude_allergens.push(token);
        break;
      }
    }
  }
  // "<x> free" / "<x> allergy" / "allergic to <x>"
  const suffixRe = /\b([a-z]+)[ -](?:free|allergy)\b|\ballergic to ([a-z]+)/g;
  while ((m = suffixRe.exec(t))) {
    const word = canonAllergen(m[1] ?? m[2] ?? '');
    if (word && !out.exclude_allergens.includes(word)) out.exclude_allergens.push(word);
  }
  // Any allergen word used in a negative context already handled; also treat "I am allergic to soy" via above.
  // For "no peanuts" where phrase regex may capture extra words, the ALLERGEN_WORDS test on the phrase handles it.

  // budget: "under 300", "below ₹350", "less than 400", "max 500", "budget 500", "within 300",
  // "300 se kam", "300 ke andar", "300 se neeche", "400 tak"
  const budgetRe =
    /\b(?:under|below|less than|within|max|maximum|budget(?: of| is)?|upto|up to|for)\s*(\d{2,5})\b|(\d{2,5})\s*(?:rs|rupees?|rupay|rupaye)?\s*(?:ke\s*(?:andar|andhar|bhitar|beech)|se\s*(?:kam|neeche|niche|nicho)|tak|me\s*(?:hi|hii)?\s*(?:order|mangwa|la))|\b(\d{2,5})\s*(?:max|maximum|tak)\b/;
  const bm = budgetRe.exec(t);
  if (bm) {
    const n = Number(bm[1] ?? bm[2] ?? bm[3]);
    if (Number.isFinite(n) && n >= 10) out.max_total = n;
  }

  // eta: "arrives in 30 minutes", "in 30 min", "under 30 minutes delivery", "within 30 minutes"
  const etaRe = /\b(?:arrives? in|in|within|under)\s+(\d{1,3})\s*(?:min|mins|minutes)\b/;
  const em = etaRe.exec(t);
  if (em) {
    const n = Number(em[1]);
    if (Number.isFinite(n) && n > 0) out.max_eta_minutes = n;
  }

  if (/\bspicy\b|\bteekha\b|\btikha\b|\bteekhe\b/.test(t) && !/\bless spicy\b|\bmild\b|\bnot spicy\b|\bkam spicy\b/.test(t)) out.spicy = true;
  if (/\blight\b|\bmild\b|\bnot spicy\b|\bless spicy\b/.test(t)) out.light = true;

  // quantity: "10 paneer biryanis", "2 paneer", "order 3 x ...", "do paneer tikka chahiye",
  // "for two", "for 3" (never "do pyaza", "30 minutes", or budget numbers)
  const wordQty: Record<string, number> = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, cheh: 6, saat: 7, aath: 8, nau: 9, das: 10,
  };
  const qtyToken = '(\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|chaar|paanch|panch|chhe|che|cheh|saat|aath|nau|das)';
  const badNext = '(?!pyaza|pyaaza|peyaaza|min\\b|mins\\b|minute|minutes|rupees?\\b|rs\\b|rupay|se\\b|ke\\b|tak\\b)';
  const toQty = (raw: string): number => (/^\d+$/.test(raw) ? Number(raw) : (wordQty[raw] ?? NaN));
  const explicitQtyPatterns = [
    new RegExp(`\\b(?:order|add|get|mujhe|chahiye|i want|want)\\s+${qtyToken}\\s+(?:x\\s+)?${badNext}[a-z]`),
    new RegExp(`^${qtyToken}\\s+(?:x\\s+)?${badNext}(?!kar\\b|karo\\b|please\\b|order\\b|add\\b|place\\b|de\\b|do\\b|dijiye\\b|bhej\\b|chalo\\b)[a-z]`),
    new RegExp(`\\b${qtyToken}\\s+(?:x\\s+)?${badNext}[a-z]+(?:\\s+[a-z]+)?\\s+(?:chahiye|please|order kar|kar do)\\b`),
  ];
  for (const qRe of explicitQtyPatterns) {
    if (out.quantity !== undefined) break;
    const qm = qRe.exec(t);
    if (!qm) continue;
    const n = toQty(qm[1]!);
    if (Number.isFinite(n) && n >= 1 && n <= 99) out.quantity = n;
  }
  const forRe = /\bfor\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\b/;
  const fm = forRe.exec(t);
  if (fm) {
    const n = toQty(fm[1]!);
    if (Number.isFinite(n) && n >= 1 && n <= 99) out.quantity = n;
  }

  return out;
}

/**
 * Merge extracted constraints into state constraints.
 * Inside one request flow they only tighten (a follow-up can never loosen them). A brand-new
 * request replaces the previous one-off constraints so an old "under 300" does not leak into
 * the next order (Part 1 bug: Delhi "nothing found" after an earlier budget/spice request).
 */
export function tightenStateConstraints(state: GenieState, parsed: ParsedConstraints, opts: { replace?: boolean } = {}): void {
  if (opts.replace) {
    state.constraints.diet = parsed.diet ?? null;
    state.constraints.exclude_allergens = [...parsed.exclude_allergens];
    state.constraints.max_total = parsed.max_total ?? null;
    return;
  }
  if (parsed.diet) {
    const cur = state.constraints.diet;
    const curRank = cur ? (DIET_RANK[cur] ?? 0) : 0;
    const newRank = DIET_RANK[parsed.diet] ?? 0;
    if (newRank > curRank) state.constraints.diet = parsed.diet;
  }
  for (const a of parsed.exclude_allergens) {
    if (!state.constraints.exclude_allergens.includes(a)) state.constraints.exclude_allergens.push(a);
  }
  if (parsed.max_total !== undefined) {
    state.constraints.max_total =
      state.constraints.max_total === null ? parsed.max_total : Math.min(state.constraints.max_total, parsed.max_total);
  }
}

/** Tool-call constraint fields injected in code from conversation state. */
export function constraintArgs(state: GenieState): { diet?: string; exclude_allergens?: string[]; max_total?: number } {
  const out: { diet?: string; exclude_allergens?: string[]; max_total?: number } = {};
  if (state.constraints.diet) out.diet = state.constraints.diet;
  if (state.constraints.exclude_allergens.length) out.exclude_allergens = [...state.constraints.exclude_allergens];
  if (state.constraints.max_total !== null) out.max_total = state.constraints.max_total;
  return out;
}
