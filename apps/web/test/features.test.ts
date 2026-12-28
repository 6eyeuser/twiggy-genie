import { afterEach, describe, expect, it } from 'vitest';
import { buildProviderChain } from '../src/lib/genie/run-turn';
import { isClearNo, isClearYes, parseRequestConstraints } from '../src/lib/genie/gate';
import { normaliseFoodQuery } from '../src/lib/genie/mock-planner';
import {
  buildContextSummary,
  clearWeatherCache,
  fetchWeather,
  getContextSuggestions,
  timeSlotAt,
  weatherCategory,
} from '../src/lib/context-suggestions';
import {
  GEMINI_THINKING_BUDGET,
  MAX_COMPACT_DISHES_PER_RESTAURANT,
  MAX_COMPACT_MENU_DISHES,
  MAX_COMPACT_SEARCH_RESTAURANTS,
  MAX_LLM_HISTORY_MESSAGES,
  boundedHistory,
  buildLlmMessages,
  compactResult,
  providerOptionsFor,
} from '../src/lib/genie/llm';

const ENV_KEYS = ['LLM_PROVIDER', 'LLM_MODEL', 'LLM_MODEL_FALLBACK', 'GOOGLE_GENERATIVE_AI_API_KEY', 'GROQ_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY'] as const;
const saved: Record<string, string | undefined> = {};
for (const k of ENV_KEYS) saved[k] = process.env[k];

function restoreEnv() {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
}

afterEach(() => {
  restoreEnv();
});

describe('Part 1: Gemini primary provider chain', () => {
  it('uses gemini-2.5-flash then gemini-2.5-flash-lite when a Google key is set', () => {
    delete process.env.LLM_MODEL;
    delete process.env.GROQ_API_KEY;
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = 'test-key';
    expect(buildProviderChain('google')).toEqual([
      { provider: 'google', model: 'gemini-2.5-flash' },
      { provider: 'google', model: 'gemini-2.5-flash-lite' },
    ]);
  });

  it('prefers LLM_MODEL when it is a Gemini model', () => {
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = 'test-key';
    process.env.LLM_MODEL = 'gemini-2.5-pro';
    expect(buildProviderChain('google')[0]).toEqual({ provider: 'google', model: 'gemini-2.5-pro' });
    expect(buildProviderChain('google')[1]).toEqual({ provider: 'google', model: 'gemini-2.5-flash-lite' });
  });

  it('does not fall back to Groq when the Google key is missing unless groq is explicit', () => {
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    process.env.GROQ_API_KEY = 'groq-key';
    delete process.env.LLM_PROVIDER;
    expect(buildProviderChain('google')).toEqual([{ provider: 'mock' }]);
    expect(buildProviderChain('groq')[0]).toEqual({ provider: 'groq', model: 'openai/gpt-oss-120b' });
  });

  it('never uses Groq for a google request even when a Groq key exists', () => {
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = 'test-key';
    process.env.GROQ_API_KEY = 'groq-key';
    expect(buildProviderChain('google').every((s) => s.provider === 'google')).toBe(true);
  });
});

describe('Part 2: Hinglish parsing additions', () => {
  it('accepts new Hinglish yes/no confirmations', () => {
    for (const y of ['haan ji kar do', 'haan theek hai', 'theek hai kar do', 'place kar do', 'bilkul']) expect(isClearYes(y), y).toBe(true);
    for (const n of ['mat karo', 'cancel kar do', 'rehne do', 'nahin']) expect(isClearNo(n), n).toBe(true);
    expect(isClearYes('haan lekin')).toBe(false);
    expect(isClearYes('haan lekin kar do')).toBe(false);
  });

  it('parses Hinglish numerals as quantities without turning "do pyaza" into 2', () => {
    expect(parseRequestConstraints('mujhe ek paneer tikka chahiye').quantity).toBe(1);
    expect(parseRequestConstraints('do paneer tikka chahiye').quantity).toBe(2);
    expect(parseRequestConstraints('teen masala dosa chahiye').quantity).toBe(3);
    expect(parseRequestConstraints('char paneer roll').quantity).toBe(4);
    expect(parseRequestConstraints('paanch roti chahiye').quantity).toBe(5);
    expect(parseRequestConstraints('6 paneer tikka').quantity).toBe(6);
    expect(parseRequestConstraints('do pyaza').quantity).toBeUndefined();
    expect(parseRequestConstraints('do kar do').quantity).toBeUndefined();
    expect(parseRequestConstraints('in 30 minutes').quantity).toBeUndefined();
  });

  it('parses Hinglish budget phrases', () => {
    expect(parseRequestConstraints('300 ke andar').max_total).toBe(300);
    expect(parseRequestConstraints('250 ke andhar').max_total).toBe(250);
    expect(parseRequestConstraints('400 se neeche').max_total).toBe(400);
    expect(parseRequestConstraints('max 500').max_total).toBe(500);
    expect(parseRequestConstraints('under 500').max_total).toBe(500);
    expect(parseRequestConstraints('350 tak').max_total).toBe(350);
  });

  it('maps onion/garlic exclusion to jain and keeps allergen words', () => {
    expect(parseRequestConstraints('bina pyaaz lehsun').diet).toBe('jain');
    expect(parseRequestConstraints('no onion garlic').diet).toBe('jain');
    expect(parseRequestConstraints('without pyaz').diet).toBe('jain');
    expect(parseRequestConstraints('bina moongphali').exclude_allergens).toContain('peanut');
    expect(parseRequestConstraints('no doodh').exclude_allergens).toContain('dairy');
  });

  it('cleans Hinglish filler from the food query but preserves "do pyaza"', () => {
    expect(normaliseFoodQuery('Mujhe do paneer tikka chahiye')).toBe('paneer tikka');
    expect(normaliseFoodQuery('do pyaza')).toBe('do pyaza');
    expect(normaliseFoodQuery('Add a masala dosa')).toBe('masala dosa');
    expect(normaliseFoodQuery('Biryani near me')).toBe('biryani');
  });
});

describe('Part 5: context suggestions', () => {
  const nowAtIst = (h: number, m = 0) => new Date(Date.UTC(2026, 5, 15, h - 5, m - 30));

  it('maps IST time slots with the 5-way schedule', () => {
    expect(timeSlotAt(nowAtIst(6))).toBe('breakfast');
    expect(timeSlotAt(nowAtIst(10, 59))).toBe('breakfast');
    expect(timeSlotAt(nowAtIst(11))).toBe('lunch');
    expect(timeSlotAt(nowAtIst(16))).toBe('evening');
    expect(timeSlotAt(nowAtIst(19))).toBe('dinner');
    expect(timeSlotAt(nowAtIst(23))).toBe('late_night');
    expect(timeSlotAt(nowAtIst(2))).toBe('late_night');
  });

  it('categorises weather (rain code >= 51, hot >= 32C, cool <= 20C)', () => {
    expect(weatherCategory(25, 61)).toBe('rainy');
    expect(weatherCategory(25, 51)).toBe('rainy');
    expect(weatherCategory(33, 0)).toBe('hot');
    expect(weatherCategory(20, 0)).toBe('cool');
    expect(weatherCategory(25, 0)).toBe('clear');
  });

  it('returns time slot + weather + chips from mocked Open-Meteo and survives a failure', async () => {
    const okFetch = (async () => ({
      ok: true,
      json: async () => ({ current: { temperature_2m: 27, weather_code: 61, is_day: 1 } }),
    })) as unknown as typeof fetch;
    const res = await getContextSuggestions('Mumbai', { now: nowAtIst(13), fetchImpl: okFetch });
    expect(res.timeSlot).toBe('lunch');
    expect(res.weather?.tempC).toBe(27);
    expect(res.weather?.condition).toBe('rainy');
    expect(res.weather?.label).toMatch(/rain/i);
    expect(res.chips.length).toBeGreaterThan(0);
    expect(res.chips.some((c) => /hot and comforting/i.test(c.label))).toBe(true);
    expect(res.summary).toMatch(/lunch/i);
    expect(res.summary).toMatch(/27/);
    expect(res.summary).toMatch(/rain/i);

    const failFetch = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    const res2 = await getContextSuggestions('Delhi', { now: nowAtIst(20), fetchImpl: failFetch });
    expect(res2.timeSlot).toBe('dinner');
    expect(res2.weather).toBeNull();
    expect(res2.chips.length).toBeGreaterThan(0);
    expect(res2.summary).toBeTruthy();
  });

  it('builds a prompt summary with slot, city and weather', () => {
    const s = buildContextSummary({ city: 'Bengaluru', timeSlot: 'dinner', timeLabel: '20:00 IST', weather: null });
    expect(s).toMatch(/dinner/i);
    expect(s).toMatch(/bengaluru/i);
    expect(s).toMatch(/20:00/);
  });

  it('serves warm cached weather to chat without a blocking network call', async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return {
        ok: true,
        json: async () => ({ current: { temperature_2m: 26, weather_code: 1, is_day: 1 } }),
      } as any;
    }) as typeof fetch;
    try {
      clearWeatherCache();
      const cold = await getContextSuggestions('Pune', { now: nowAtIst(13), cacheOnly: true });
      expect(cold.weather).toBeNull();
      expect(calls).toBe(0);

      await fetchWeather('Pune');
      expect(calls).toBe(1);
      const warm = await getContextSuggestions('Pune', { now: nowAtIst(13), cacheOnly: true });
      expect(warm.weather?.tempC).toBe(26);
      expect(calls).toBe(1);

      clearWeatherCache();
      const expired = await getContextSuggestions('Pune', { now: nowAtIst(13), cacheOnly: true });
      expect(expired.weather).toBeNull();
      expect(calls).toBe(1);
    } finally {
      globalThis.fetch = originalFetch;
      clearWeatherCache();
    }
  });
});

describe('Part 6: Genie latency hardening', () => {
  it('disables Gemini hidden thinking for every Google call', () => {
    expect(GEMINI_THINKING_BUDGET).toBe(0);
    expect(providerOptionsFor('google')).toEqual({ google: { thinkingConfig: { thinkingBudget: 0 } } });
    expect(providerOptionsFor('google', 'gemini-2.5-flash')).toEqual({ google: { thinkingConfig: { thinkingBudget: 0 } } });
    expect(providerOptionsFor('google', 'gemini-3.5-flash-lite')).toBeUndefined();
    expect(providerOptionsFor('groq')?.groq?.reasoningFormat).toBe('hidden');
    expect(providerOptionsFor('mock')).toBeUndefined();
  });

  it('sends only a bounded recent history window and truncates long messages', () => {
    expect(MAX_LLM_HISTORY_MESSAGES).toBeGreaterThanOrEqual(8);
    expect(MAX_LLM_HISTORY_MESSAGES).toBeLessThanOrEqual(10);
    const history = Array.from({ length: 40 }, (_, i) => ({
      role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      content: `message-${i} ${'x'.repeat(1000)}`,
    }));
    expect(boundedHistory(history)).toHaveLength(MAX_LLM_HISTORY_MESSAGES);
    expect(boundedHistory(history)[0]?.content).toMatch(/message-32/);
    const built = buildLlmMessages(history, 'current question');
    expect(built).toHaveLength(MAX_LLM_HISTORY_MESSAGES + 1);
    expect(built.every((m) => m.content.length <= 320 || m.content === 'current question')).toBe(true);
    expect(built.at(-1)).toEqual({ role: 'user', content: 'current question' });
  });

  it('compacts search/menu tool output to the top results only', () => {
    const restaurants = Array.from({ length: 6 }, (_, i) => ({
      id: `r${i}`,
      name: `Restaurant ${i}`,
      cuisine: 'North Indian',
      rating: 4.2,
      eta_minutes: 25,
      matching_dishes: Array.from({ length: 5 }, (_, j) => ({
        id: `d${i}-${j}`,
        name: `Dish ${i}-${j}`,
        price_paise: 20000,
        veg_type: 'veg',
        allergens: [],
        prep_minutes: 10,
      })),
    }));
    const search = compactResult('search_restaurants', {
      ok: true,
      data: { restaurants, matches_before_pagination: 6, hidden_unsafe_dishes: 0 },
    } as any) as any;
    expect(search.restaurants).toHaveLength(MAX_COMPACT_SEARCH_RESTAURANTS);
    expect(search.restaurants).toHaveLength(3);
    for (const r of search.restaurants) expect(r.dishes).toHaveLength(MAX_COMPACT_DISHES_PER_RESTAURANT);

    const dishes = Array.from({ length: 20 }, (_, i) => ({
      id: `d${i}`,
      name: `Dish ${i}`,
      price_paise: 20000,
      veg_type: 'veg',
      allergens: [],
      prep_minutes: 10,
    }));
    const menu = compactResult('get_menu', {
      ok: true,
      data: { restaurant: { id: 'r1', name: 'R1' }, hidden_count: 2, dishes },
    } as any) as any;
    expect(menu.dishes).toHaveLength(MAX_COMPACT_MENU_DISHES);
    expect(menu.dishes).toHaveLength(8);
  });
});
