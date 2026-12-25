import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkDish } from '../src/checkDish';
import { normaliseAllergen, sanitizeUntrustedText } from '../src/normalise';
import { REPO_DIR } from './paths';

const hasData = fs.existsSync(path.join(REPO_DIR, 'data/twiggy_genie_v1/dishes.json'));

describe.skipIf(!hasData)('all 3,000 real dishes respect the diet rules', () => {
  const dishes: Array<{ id: string; veg_type: string; jain_friendly: boolean; allergens: string[] }> = hasData
    ? JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'data/twiggy_genie_v1/dishes.json'), 'utf8'))
    : [];

  it('veg allows exactly the veg dishes', () => {
    for (const d of dishes) {
      const res = checkDish({ vegType: d.veg_type, jainFriendly: d.jain_friendly, allergens: d.allergens }, { diet: 'veg', excludeAllergens: [] });
      expect(res.allowed, d.id).toBe(d.veg_type === 'veg');
    }
  });
  it('jain allows exactly jain_friendly veg dishes', () => {
    for (const d of dishes) {
      const res = checkDish({ vegType: d.veg_type, jainFriendly: d.jain_friendly, allergens: d.allergens }, { diet: 'jain', excludeAllergens: [] });
      expect(res.allowed, d.id).toBe(d.veg_type === 'veg' && d.jain_friendly === true);
    }
  });
  it('eggetarian allows veg and egg dishes', () => {
    for (const d of dishes) {
      const res = checkDish({ vegType: d.veg_type, jainFriendly: d.jain_friendly, allergens: d.allergens }, { diet: 'eggetarian', excludeAllergens: [] });
      expect(res.allowed, d.id).toBe(d.veg_type === 'veg' || d.veg_type === 'egg');
    }
  });
  it('nonveg allows all dishes', () => {
    for (const d of dishes) {
      expect(checkDish({ vegType: d.veg_type, jainFriendly: d.jain_friendly, allergens: d.allergens }, { diet: 'nonveg', excludeAllergens: [] }).allowed, d.id).toBe(true);
    }
  });
  it('every dataset allergen token normalises to itself', () => {
    for (const d of dishes) for (const a of d.allergens) expect(normaliseAllergen(a), `${d.id}:${a}`).toBe(a);
  });
  it('sanitizer strips control characters and caps length', () => {
    const dirty = 'Hello\u0000\u001b[31m world\u0007\n' + 'x'.repeat(500);
    const clean = sanitizeUntrustedText(dirty, 240);
    expect(clean.length).toBeLessThanOrEqual(240);
    // eslint-disable-next-line no-control-regex
    expect(/[\u0000-\u001f\u007f]/.test(clean)).toBe(false);
  });
});
