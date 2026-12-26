/**
 * Dish / restaurant text search helpers (Part H1).
 * - normalise (case, punctuation, plural, variant suffix)
 * - small reviewed alias list (Hinglish / common typos)
 * - fuzzy match (edit distance) for weak matches and "Did you mean ...?"
 */

export const VARIANT_SUFFIX_RE = /\s*\((regular|large|special|combo)\)\s*$/i;

export function baseDishName(name: string): string {
  return String(name ?? '').replace(VARIANT_SUFFIX_RE, '').trim();
}

export function variantOf(name: string): string | null {
  const m = VARIANT_SUFFIX_RE.exec(String(name ?? ''));
  return m ? m[1]!.toLowerCase() : null;
}

/** Reviewed alias map: user word -> dataset word. Keys are lowercase single words. */
export const SEARCH_ALIASES: Record<string, string> = {
  rasmali: 'rasmalai',
  rasmalay: 'rasmalai',
  rasmalaii: 'rasmalai',
  biriyani: 'biryani',
  biryani: 'biryani',
  pulav: 'rice',
  pulao: 'rice',
  choley: 'chole',
  cholay: 'chole',
  bhaturey: 'bhature',
  bhatura: 'bhature',
  dosai: 'dosa',
  dosa: 'dosa',
  idly: 'idli',
  vaday: 'vada',
  vada: 'vada',
  samosa: 'samosa',
  manchuri: 'manchurian',
  manchoorian: 'manchurian',
  hakka: 'hakka',
  noodle: 'noodles',
  noodl: 'noodles',
  chowmein: 'noodles',
  gulabjamun: 'gulab jamun',
  gulab: 'gulab jamun',
  jamun: 'gulab jamun',
  brownie: 'brownie',
  browni: 'brownie',
  custard: 'custard',
  kathi: 'kathi',
  roll: 'roll',
  frankie: 'roll',
  parantha: 'paratha',
  parathaa: 'paratha',
  kulcha: 'paratha',
  chikki: 'chikki',
  peanut: 'peanut',
  moongphali: 'peanut',
  khichadi: 'khichdi',
  khichri: 'khichdi',
  upama: 'upma',
  upmaa: 'upma',
  poha: 'poha',
  bhaji: 'bhaji',
  bhajji: 'bhaji',
};

export function normaliseSearchText(input: string): string {
  return String(input ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function singular(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
  if (word.length > 4 && word.endsWith('es') && /(ch|sh|ss|x)$/.test(word.slice(0, -2))) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

export function queryTokens(input: string): string[] {
  return normaliseSearchText(input)
    .split(' ')
    .filter((w) => w.length >= 1)
    .map((w) => singular(w))
    .map((w) => SEARCH_ALIASES[w] ?? w)
    .flatMap((w) => w.split(' '))
    .filter(Boolean);
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = new Array<number>(b.length + 1);
  let cur = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[b.length]!;
}

function maxDistanceFor(word: string): number {
  if (word.length <= 3) return 0;
  if (word.length <= 5) return 1;
  if (word.length <= 9) return 2;
  return 3;
}

export interface TextMatch {
  matched: boolean;
  score: number; // 0 = exact / substring, 1 = fuzzy, >1 = weak (suggestion only)
  weak: boolean;
}

/** Matches all query tokens against a text (dish name, base dish name, cuisine, restaurant name). */
export function matchTextTokens(haystack: string, tokens: string[]): TextMatch {
  if (tokens.length === 0) return { matched: true, score: 0, weak: false };
  const hayRaw = normaliseSearchText(haystack);
  const haySingularTokens = hayRaw.split(' ').map((w) => singular(w));
  const hayAliased = tokens.length ? haySingularTokens.map((w) => SEARCH_ALIASES[w] ?? w) : haySingularTokens;
  const hay = `${hayRaw} ${hayAliased.join(' ')}`;
  let total = 0;
  let anyWeak = false;
  for (const tok of tokens) {
    if (hay.includes(tok)) continue;
    let best = Infinity;
    for (const w of hayAliased) {
      const d = levenshtein(tok, w);
      if (d < best) best = d;
    }
    const maxD = maxDistanceFor(tok);
    if (best <= maxD) {
      total += best;
      continue;
    }
    if (best <= maxD + 1 + (tok.length > 6 ? 1 : 0)) {
      total += best + 2;
      anyWeak = true;
      continue;
    }
    return { matched: false, score: Infinity, weak: false };
  }
  return { matched: true, score: total, weak: anyWeak };
}

/** Next opening time (HH:MM IST) for a restaurant with `open_hours`, after `now`, on the day of `now`. */
export function nextOpeningTime(openHours: string, now: Date): string | null {
  const m = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/.exec(String(openHours ?? '').trim());
  if (!m) return null;
  const startMin = Number(m[1]) * 60 + Number(m[2]);
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const parts = fmt.formatToParts(now);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  const nowMin = hour * 60 + minute;
  if (nowMin < startMin) return `${m[1]}:${m[2]}`;
  return `${m[1]}:${m[2]}`;
}
