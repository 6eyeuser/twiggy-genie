import { afterEach, describe, expect, it } from 'vitest';
import { buildProviderChain } from '../src/lib/genie/run-turn';
import { isClearNo, isClearYes, parseRequestConstraints } from '../src/lib/genie/gate';
import { normaliseFoodQuery } from '../src/lib/genie/mock-planner';
import {
  buildContextSummary,
  getContextSuggestions,
  timeSlotAt,
  weatherCategory,
} from '../src/lib/context-suggestions';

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
});
