import { ALLERGENS, DIETS, type Allergen, type Diet } from '@twiggy/schemas';

/** Allergen synonyms -> canonical dataset token. Anything not listed is unknown. */
const SYNONYMS: Record<string, Allergen | 'egg' | 'dairy'> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  moongphali: 'peanut',
  tree_nut: 'tree_nut',
  treenut: 'tree_nut',
  tree_nuts: 'tree_nut',
  nuts: 'tree_nut',
  nut: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  walnut: 'tree_nut',
  walnuts: 'tree_nut',
  pistachio: 'tree_nut',
  pistachios: 'tree_nut',
  dairy: 'dairy',
  milk: 'dairy',
  milks: 'dairy',
  lactose: 'dairy',
  ghee: 'dairy',
  butter: 'dairy',
  cream: 'dairy',
  paneer: 'dairy',
  cheese: 'dairy',
  curd: 'dairy',
  gluten: 'gluten',
  wheat: 'gluten',
  maida: 'gluten',
  atta: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  soybeans: 'soy',
  tofu: 'soy',
  egg: 'egg',
  eggs: 'egg',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  shrimps: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  clam: 'shellfish',
  clams: 'shellfish',
  mollusc: 'shellfish',
  molluscs: 'shellfish',
};

export function normaliseToken(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^a-z_]/g, '');
}

/** Returns the canonical allergen token, or null when the token is unknown (fail closed). */
export function normaliseAllergen(input: string): Allergen | null {
  if (typeof input !== 'string') return null;
  const t = normaliseToken(input);
  if (!t) return null;
  if ((ALLERGENS as readonly string[]).includes(t)) return t as Allergen;
  const mapped = SYNONYMS[t];
  return mapped ?? null;
}

export function normaliseAllergenList(list: readonly string[] | null | undefined): {
  known: Allergen[];
  unknown: string[];
} {
  const known: Allergen[] = [];
  const unknown: string[] = [];
  if (!Array.isArray(list)) return { known, unknown: ['<missing>'] };
  for (const raw of list) {
    const n = normaliseAllergen(raw);
    if (n) {
      if (!known.includes(n)) known.push(n);
    } else {
      unknown.push(typeof raw === 'string' ? raw : String(raw));
    }
  }
  return { known, unknown };
}

/** Strictness order: jain > veg > eggetarian > nonveg. Returns null for unknown diets. */
export function dietRank(diet: string | null | undefined): number | null {
  if (typeof diet !== 'string') return null;
  const d = diet.trim().toLowerCase() as Diet;
  if (!(DIETS as readonly string[]).includes(d)) return null;
  return { nonveg: 1, eggetarian: 2, veg: 3, jain: 4 }[d as Diet];
}

export function normaliseDiet(diet: string | null | undefined): Diet | null {
  if (typeof diet !== 'string') return null;
  const d = diet.trim().toLowerCase();
  return (DIETS as readonly string[]).includes(d) ? (d as Diet) : null;
}

/**
 * Invariant 8: untrusted text (restaurant descriptions) is length-capped and
 * control characters are stripped. It is data, never instructions.
 */
export function sanitizeUntrustedText(input: unknown, maxLength = 240): string {
  if (typeof input !== 'string') return '';
  // Keep printable ASCII + common punctuation and Indic/newline-free spacing.
  let out = '';
  for (const ch of input) {
    const code = ch.codePointAt(0) ?? 0;
    if (code === 9 || code === 10 || code === 13) out += ' ';
    else if (code < 32 || code === 127 || (code >= 0x80 && code <= 0x9f)) continue;
    else if (code === 0x200b || code === 0x200c || code === 0x200d || code === 0xfeff) continue;
    else out += ch;
  }
  out = out.replace(/\s+/g, ' ').trim();
  if (out.length > maxLength) out = out.slice(0, maxLength - 1) + '…';
  return out;
}
