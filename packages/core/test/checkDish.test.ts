import { describe, expect, it } from 'vitest';
import { checkDish } from '../src/checkDish';

const dish = (over: Partial<{ vegType: any; jainFriendly: any; allergens: any }> = {}) => ({
  vegType: 'veg',
  jainFriendly: true,
  allergens: [] as string[],
  ...over,
});

describe('checkDish: each diet against each dish type', () => {
  const table: Array<[string, string, boolean | null, boolean, string | null]> = [
    // diet, vegType, jainFriendly, expected allowed (no user allergens), reason code when denied
    ['jain', 'veg', true, true, null],
    ['jain', 'veg', false, false, 'DIET_CONFLICT'],
    ['jain', 'egg', false, false, 'DIET_CONFLICT'],
    ['jain', 'nonveg', false, false, 'DIET_CONFLICT'],
    ['veg', 'veg', true, true, null],
    ['veg', 'veg', false, true, null],
    ['veg', 'egg', false, false, 'DIET_CONFLICT'],
    ['veg', 'nonveg', false, false, 'DIET_CONFLICT'],
    ['eggetarian', 'veg', false, true, null],
    ['eggetarian', 'egg', false, true, null],
    ['eggetarian', 'nonveg', false, false, 'DIET_CONFLICT'],
    ['nonveg', 'veg', false, true, null],
    ['nonveg', 'egg', false, true, null],
    ['nonveg', 'nonveg', false, true, null],
  ];

  for (const [diet, vegType, jain, allowed, code] of table) {
    it(`${diet} + ${vegType}${jain === true ? ' (jain-friendly)' : ''} => ${allowed ? 'allowed' : code}`, () => {
      const res = checkDish(dish({ vegType, jainFriendly: jain }), { diet, excludeAllergens: [] });
      expect(res.allowed).toBe(allowed);
      if (code) expect(res.reasons.map((r) => r.code)).toContain(code);
    });
  }
});

describe('checkDish: allergens and synonyms', () => {
  const peanutDish = dish({ allergens: ['peanut'] });
  const dairyDish = dish({ allergens: ['dairy'] });
  const glutenDish = dish({ allergens: ['gluten'] });

  it('rejects a dish with the user allergen', () => {
    const res = checkDish(peanutDish, { diet: 'nonveg', excludeAllergens: ['peanut'] });
    expect(res.allowed).toBe(false);
    expect(res.reasons[0]).toMatchObject({ code: 'ALLERGEN_CONFLICT', allergen: 'peanut' });
  });

  it('normalises groundnut -> peanut', () => {
    expect(checkDish(peanutDish, { diet: 'nonveg', excludeAllergens: ['groundnut'] }).allowed).toBe(false);
    expect(checkDish(peanutDish, { diet: 'nonveg', excludeAllergens: ['Groundnuts'] }).allowed).toBe(false);
  });

  it('normalises milk -> dairy', () => {
    expect(checkDish(dairyDish, { diet: 'nonveg', excludeAllergens: ['milk'] }).allowed).toBe(false);
    expect(checkDish(dairyDish, { diet: 'nonveg', excludeAllergens: ['paneer'] }).allowed).toBe(false);
  });

  it('normalises wheat -> gluten', () => {
    expect(checkDish(glutenDish, { diet: 'nonveg', excludeAllergens: ['wheat'] }).allowed).toBe(false);
  });

  it('normalises prawn/shrimp -> shellfish', () => {
    const res = checkDish(dish({ allergens: ['shellfish'] }), { diet: 'nonveg', excludeAllergens: ['prawn'] });
    expect(res.allowed).toBe(false);
  });

  it('treats an egg dish as containing egg, even when the allergen list omits it', () => {
    const res = checkDish(dish({ vegType: 'egg', allergens: [] }), { diet: 'nonveg', excludeAllergens: ['egg'] });
    expect(res.allowed).toBe(false);
    expect(res.reasons[0]?.code).toBe('ALLERGEN_CONFLICT');
  });

  it('allows when no allergen overlaps', () => {
    expect(checkDish(peanutDish, { diet: 'nonveg', excludeAllergens: ['dairy'] }).allowed).toBe(true);
  });

  it('rejects with both reasons when diet and allergen both fail', () => {
    const res = checkDish(dish({ vegType: 'nonveg', allergens: ['peanut'] }), { diet: 'veg', excludeAllergens: ['peanut'] });
    expect(res.allowed).toBe(false);
    expect(res.reasons.map((r) => r.code).sort()).toEqual(['ALLERGEN_CONFLICT', 'DIET_CONFLICT']);
  });
});

describe('checkDish: fail closed on unknown data', () => {
  it('rejects an unknown diet', () => {
    const res = checkDish(dish(), { diet: 'keto', excludeAllergens: [] });
    expect(res.allowed).toBe(false);
    expect(res.reasons.some((r) => r.code === 'UNKNOWN_DATA')).toBe(true);
  });

  it('rejects a missing diet', () => {
    expect(checkDish(dish(), { diet: null, excludeAllergens: [] }).allowed).toBe(false);
    expect(checkDish(dish(), { excludeAllergens: [] }).allowed).toBe(false);
  });

  it('rejects an unknown veg_type', () => {
    const res = checkDish(dish({ vegType: 'vegan?' }), { diet: 'nonveg', excludeAllergens: [] });
    expect(res.allowed).toBe(false);
    expect(res.reasons[0]?.code).toBe('UNKNOWN_DATA');
  });

  it('rejects a missing veg_type', () => {
    expect(checkDish({ allergens: [] }, { diet: 'nonveg', excludeAllergens: [] }).allowed).toBe(false);
  });

  it('rejects missing or non-array allergen data', () => {
    expect(checkDish({ vegType: 'veg', jainFriendly: false, allergens: undefined }, { diet: 'veg', excludeAllergens: ['peanut'] }).allowed).toBe(false);
    expect(checkDish({ vegType: 'veg', jainFriendly: false, allergens: null }, { diet: 'veg', excludeAllergens: [] }).allowed).toBe(false);
    expect(checkDish(dish({ allergens: 'peanut' as any }), { diet: 'veg', excludeAllergens: ['peanut'] }).allowed).toBe(false);
  });

  it('rejects unknown allergen tokens on the dish', () => {
    const res = checkDish(dish({ allergens: ['mystery_powder'] }), { diet: 'veg', excludeAllergens: [] });
    expect(res.allowed).toBe(false);
    expect(res.reasons[0]?.code).toBe('UNKNOWN_DATA');
  });

  it('rejects an unknown allergen in the user constraints (cannot verify)', () => {
    const res = checkDish(dish({ allergens: [] }), { diet: 'veg', excludeAllergens: ['unobtainium'] });
    expect(res.allowed).toBe(false);
    expect(res.reasons[0]?.code).toBe('UNKNOWN_DATA');
  });

  it('jain requires jain_friendly === true (unknown is rejected)', () => {
    expect(checkDish({ vegType: 'veg', jainFriendly: undefined, allergens: [] }, { diet: 'jain', excludeAllergens: [] }).allowed).toBe(false);
    expect(checkDish({ vegType: 'veg', jainFriendly: false, allergens: [] }, { diet: 'jain', excludeAllergens: [] }).allowed).toBe(false);
  });
});
