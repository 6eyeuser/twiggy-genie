import { normaliseAllergen } from './normalise';
import type { Allergen, Diet } from '@twiggy/schemas';

export interface DishSafetyShape {
  vegType?: string | null;
  jainFriendly?: boolean | null;
  allergens?: readonly string[] | null;
}

export interface ConstraintsShape {
  diet?: string | null;
  excludeAllergens?: readonly string[] | null;
}

export type CheckReasonCode = 'DIET_CONFLICT' | 'ALLERGEN_CONFLICT' | 'UNKNOWN_DATA';

export interface CheckReason {
  code: CheckReasonCode;
  message: string;
  allergen?: string;
  detail?: string;
}

export interface CheckResult {
  allowed: boolean;
  reasons: CheckReason[];
}

/**
 * Invariant 1 + 2 + 3: the single pure safety check.
 * - diet: jain -> veg + jain_friendly; veg -> veg; eggetarian -> veg | egg; nonveg -> all
 * - allergens: no overlap after synonym normalisation; egg veg_type implies egg allergen
 * - fail closed: unknown diet, unknown veg_type, missing allergen list, unknown allergen token => reject
 */
export function checkDish(dish: DishSafetyShape, constraints: ConstraintsShape): CheckResult {
  const reasons: CheckReason[] = [];

  const diet = constraints.diet;
  const validDiet = typeof diet === 'string' && ['jain', 'veg', 'eggetarian', 'nonveg'].includes(diet);
  if (!validDiet) {
    reasons.push({ code: 'UNKNOWN_DATA', message: 'Diet is missing or unknown; cannot verify the dish.', detail: 'diet' });
  }

  // --- diet / veg_type ---
  const vegType = dish?.vegType;
  const validVegType = typeof vegType === 'string' && ['veg', 'egg', 'nonveg'].includes(vegType);
  if (!validVegType) {
    reasons.push({ code: 'UNKNOWN_DATA', message: 'Dish diet data is missing or unknown.', detail: 'veg_type' });
  } else if (validDiet) {
    const d = diet as Diet;
    if (d === 'jain') {
      if (vegType !== 'veg') {
        reasons.push({ code: 'DIET_CONFLICT', message: 'Jain diet allows only vegetarian dishes.', detail: `veg_type=${vegType}` });
      } else if (dish.jainFriendly !== true) {
        reasons.push({ code: 'DIET_CONFLICT', message: 'Jain diet allows only Jain-friendly dishes.', detail: 'jain_friendly=false' });
      }
    } else if (d === 'veg') {
      if (vegType !== 'veg') {
        reasons.push({ code: 'DIET_CONFLICT', message: 'Vegetarian diet allows only veg dishes (no egg, no meat).', detail: `veg_type=${vegType}` });
      }
    } else if (d === 'eggetarian') {
      if (vegType !== 'veg' && vegType !== 'egg') {
        reasons.push({ code: 'DIET_CONFLICT', message: 'Eggetarian diet allows veg and egg dishes only.', detail: `veg_type=${vegType}` });
      }
    }
    // nonveg: all veg_types allowed
  }

  // --- dish allergen data ---
  const dishAllergens = new Set<Allergen>();
  if (!Array.isArray(dish?.allergens)) {
    reasons.push({ code: 'UNKNOWN_DATA', message: 'Dish allergen data is missing; cannot verify safety.', detail: 'allergens' });
  } else {
    for (const raw of dish.allergens) {
      const n = normaliseAllergen(raw);
      if (!n) {
        reasons.push({ code: 'UNKNOWN_DATA', message: 'Dish has an unknown allergen token; cannot verify safety.', detail: String(raw) });
      } else {
        dishAllergens.add(n);
      }
    }
    // An egg dish contains egg even if the list omits it.
    if (vegType === 'egg') dishAllergens.add('egg');
  }

  // --- user allergens ---
  const rawUserAllergens = constraints.excludeAllergens;
  if (rawUserAllergens !== undefined && rawUserAllergens !== null && !Array.isArray(rawUserAllergens)) {
    reasons.push({ code: 'UNKNOWN_DATA', message: 'Allergen constraints are malformed.', detail: 'exclude_allergens' });
  } else if (Array.isArray(rawUserAllergens)) {
    for (const raw of rawUserAllergens) {
      const n = normaliseAllergen(String(raw));
      if (!n) {
        reasons.push({
          code: 'UNKNOWN_DATA',
          message: `Unknown allergen "${String(raw)}"; cannot verify the dish is safe.`,
          detail: String(raw),
        });
        continue;
      }
      if (dishAllergens.has(n)) {
        reasons.push({
          code: 'ALLERGEN_CONFLICT',
          message: `Dish contains "${n}".`,
          allergen: n,
        });
      }
    }
  }

  return { allowed: reasons.length === 0, reasons };
}

/** Throws a typed conflict for the first blocking reason (used by adapters after checkDish). */
export function firstReasonCode(result: CheckResult): 'ALLERGEN_CONFLICT' | 'DIET_CONFLICT' {
  return result.reasons.some((r) => r.code === 'ALLERGEN_CONFLICT') ? 'ALLERGEN_CONFLICT' : 'DIET_CONFLICT';
}
