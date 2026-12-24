import { describe, expect, it } from 'vitest';
import { mergeConstraints, tightenCartConstraints } from '../src/constraints';

describe('mergeConstraints: tighten only', () => {
  it('keeps the stricter diet (profile jain, request nonveg -> jain)', () => {
    expect(mergeConstraints({ diet: 'jain', allergens: [] }, { diet: 'nonveg' }).diet).toBe('jain');
  });

  it('tightens the diet (profile nonveg, request veg -> veg)', () => {
    expect(mergeConstraints({ diet: 'nonveg', allergens: [] }, { diet: 'veg' }).diet).toBe('veg');
  });

  it('tightens eggetarian to jain', () => {
    expect(mergeConstraints({ diet: 'eggetarian', allergens: [] }, { diet: 'jain' }).diet).toBe('jain');
  });

  it('tightens nonveg to eggetarian', () => {
    expect(mergeConstraints({ diet: 'nonveg', allergens: [] }, { diet: 'eggetarian' }).diet).toBe('eggetarian');
  });

  it('unions allergens and normalises synonyms', () => {
    const m = mergeConstraints(
      { diet: 'veg', allergens: ['peanut'] },
      { excludeAllergens: ['groundnut', 'milk'] },
      { excludeAllergens: ['dairy'] },
    );
    expect(m.excludeAllergens.sort()).toEqual(['dairy', 'peanut']);
  });

  it('never drops a profile allergen', () => {
    const m = mergeConstraints({ diet: 'veg', allergens: ['shellfish', 'soy'] }, { excludeAllergens: ['peanut'] });
    expect(new Set(m.excludeAllergens)).toEqual(new Set(['shellfish', 'soy', 'peanut']));
  });

  it('keeps the smallest max total', () => {
    const m = mergeConstraints({ diet: 'veg' }, { maxTotalPaise: 30000 }, { maxTotalPaise: 15000 });
    expect(m.maxTotalPaise).toBe(15000);
  });

  it('ignores a larger request max total (cannot loosen)', () => {
    const m = mergeConstraints({ diet: 'veg' }, { maxTotalPaise: 30000 }, { maxTotalPaise: 50000 });
    expect(m.maxTotalPaise).toBe(30000);
  });

  it('an unknown request diet poisons the result instead of loosening it', () => {
    const m = mergeConstraints({ diet: 'veg', allergens: [] }, { diet: 'keto' });
    expect(m.diet).toBe('<unknown>');
  });

  it('a missing profile diet is unknown, not nonveg', () => {
    expect(mergeConstraints({}, {}).diet).toBe('<unknown>');
  });

  it('is deterministic and does not mutate inputs', () => {
    const profile = { diet: 'veg', allergens: ['peanut'] };
    mergeConstraints(profile, { excludeAllergens: ['soy'] });
    expect(profile.allergens).toEqual(['peanut']);
  });
});

describe('tightenCartConstraints', () => {
  it('keeps existing cart constraints and adds new ones', () => {
    const next = tightenCartConstraints(
      { diet: 'veg', excludeAllergens: ['peanut'], maxTotalPaise: 30000 },
      { excludeAllergens: ['soy'], maxTotalPaise: 25000 },
    );
    expect(next).toEqual({ diet: 'veg', excludeAllergens: ['peanut', 'soy'], maxTotalPaise: 25000 });
  });

  it('sets a null diet when neither side has one', () => {
    const next = tightenCartConstraints({ diet: null, excludeAllergens: [], maxTotalPaise: null }, {});
    expect(next.diet).toBeNull();
    expect(next.maxTotalPaise).toBeNull();
  });

  it('a later request cannot loosen the cart cap', () => {
    const next = tightenCartConstraints(
      { diet: null, excludeAllergens: [], maxTotalPaise: 25000 },
      { maxTotalPaise: 50000 },
    );
    expect(next.maxTotalPaise).toBe(25000);
  });
});
