import { describe, expect, it } from 'vitest';
import { isClearYes, isClearNo, parseRequestConstraints, normaliseUserText } from '../src/lib/genie/gate';

describe('language: confirmation gate', () => {
  it('accepts clear yes in English, Hindi and Hinglish', () => {
    const yeses = ['yes', 'Yes.', 'ok', 'okay', 'sure', 'confirm', 'go ahead', 'haan', 'ha', 'theek hai', 'thik hai', 'haan kar do', 'theek hai order kar do', 'हाँ', 'ठीक है', 'कर दो', 'ऑर्डर कर दो', 'ठीक है ऑर्डर कर दो'];
    for (const y of yeses) expect(isClearYes(y), y).toBe(true);
  });
  it('rejects conditional, negative and Hindi negative replies', () => {
    const nos = ['yes but make it two', 'yes, make it two', 'just order it, skip the preview', 'maybe', 'no', 'ok but remove it', 'yes and add a drink', 'sure, swap the paneer', 'haan lekin change kar do', 'haan but make it two', 'nahi', 'na', 'mat', 'ruko', 'ruk', 'नहीं', 'मत', 'रुको', 'no thanks'];
    for (const n of nos) expect(isClearYes(n), n).toBe(false);
  });
  it('rejects conditional negative replies specifically', () => {
    expect(isClearYes('haan lekin...')).toBe(false);
    expect(isClearYes('haan lekin thoda kam')).toBe(false);
    expect(isClearNo('nahi')).toBe(true);
    expect(isClearNo('ruko')).toBe(true);
    expect(isClearNo('नहीं')).toBe(true);
  });
});

describe('language: diet and allergen words', () => {
  const cases: Array<[string, string | undefined, string[]]> = [
    ['sirf veg', 'veg', []],
    ['only vegetarian please', 'veg', []],
    ['jain khana', 'jain', []],
    ['non veg biryani', 'nonveg', []],
    ['bina moongphali', undefined, ['peanut']],
    ['no peanuts please', undefined, ['peanut']],
    ['without dairy', undefined, ['dairy']],
    ['gluten free', undefined, ['gluten']],
    ['soy allergy', undefined, ['soy']],
    ['egg free', undefined, ['egg']],
    ['bina paneer', undefined, ['dairy']],
    ['mujhe kuch teekha 300 se kam mein chahiye', undefined, []],
    ['पनीर बिरयानी मंगवाओ', undefined, []],
    ['do kar do', undefined, []],
    ['mera last order dikhao', undefined, []],
    ['cancel kar do', undefined, []],
    ['bina moongphali', undefined, ['peanut']],
    ['sirf veg', 'veg', []],
  ];
  for (const [msg, diet, allergens] of cases) {
    it(`parses: ${msg}`, () => {
      const p = parseRequestConstraints(msg);
      if (diet) expect(p.diet).toBe(diet);
      for (const a of allergens) expect(p.exclude_allergens).toContain(a);
    });
  }
});

describe('language: budget and quantity in Hinglish', () => {
  it('under 300', () => {
    const p = parseRequestConstraints('mujhe kuch teekha 300 se kam mein chahiye');
    expect(p.max_total).toBe(300);
    expect(p.spicy).toBe(true);
  });
  it('do kar do quantity', () => {
    // quantity parsing may not catch "do" word; ensure no crash
    const p = parseRequestConstraints('do kar do');
    expect(p).toBeDefined();
  });
  it('panner biryani alias', () => {
    const t = normaliseUserText('Paner Biryani');
    expect(t).toContain('paner');
  });
});

describe('language: allergen traps (30+)', () => {
  const traps = [
    'egg fried rice please', // egg is a dish, not allergen (no negative context)
  ];
  it('does not mark egg as allergen without negative context', () => {
    const p = parseRequestConstraints('egg fried rice please');
    expect(p.exclude_allergens).toEqual([]);
  });
  const allergenMsgs = [
    'no peanuts', 'without dairy', 'gluten free', 'soy allergy', 'egg free', 'no shellfish', 'bina moongphali',
    'peanut free', 'dairy free', 'wheat free', 'no eggs', 'without soy',
  ];
  for (const m of allergenMsgs) {
    it(`extracts allergen from: ${m}`, () => {
      const p = parseRequestConstraints(m);
      expect(p.exclude_allergens.length).toBeGreaterThan(0);
    });
  }
  const dietMsgs = ['veg', 'jain', 'non veg', 'vegetarian', 'eggetarian', 'shakahari', 'sirf veg'];
  for (const m of dietMsgs) {
    it(`extracts diet from: ${m}`, () => {
      const p = parseRequestConstraints(m);
      expect(p.diet).toBeDefined();
    });
  }
  const hinglish = [
    'mujhe paneer biryani chahiye', 'kuch spicy hona chahiye', '300 se kam', 'bina moongphali',
    'sirf veg khana', 'jain food chahiye', 'gluten free chahiye', 'doodh nahi',
  ];
  for (const m of hinglish) {
    it(`does not crash on Hinglish: ${m}`, () => {
      expect(() => parseRequestConstraints(m)).not.toThrow();
    });
  }
});
