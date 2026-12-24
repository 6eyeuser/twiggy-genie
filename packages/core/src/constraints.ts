import { dietRank, normaliseAllergen, normaliseDiet } from './normalise';

export interface ProfileConstraints {
  diet?: string | null;
  allergens?: readonly string[] | null;
}

export interface RequestConstraints {
  diet?: string | null;
  excludeAllergens?: readonly string[] | null;
  maxTotalPaise?: number | null;
}

export interface MergedConstraints {
  diet: string;
  excludeAllergens: string[];
  maxTotalPaise: number | null;
}

function addAllergens(target: Set<string>, list: readonly string[] | null | undefined): void {
  if (!Array.isArray(list)) return;
  for (const raw of list) {
    const n = normaliseAllergen(String(raw));
    // Unknown tokens are kept as-is (lowercased) so checkDish fails closed instead of silently dropping them.
    target.add(n ?? String(raw).trim().toLowerCase());
  }
}

/**
 * Invariant 4: constraints from a request/chat can only tighten the profile, never loosen it.
 * - diet: the strictest diet wins (jain > veg > eggetarian > nonveg). Unknown input stays unknown (fails closed).
 * - allergens: union of profile and request allergens.
 * - maxTotalPaise: the smallest cap. The profile default budget is NOT a hard cap (it is a warning),
 *   so it is not part of this merge.
 */
export function mergeConstraints(profile: ProfileConstraints, ...requests: RequestConstraints[]): MergedConstraints {
  const diets: Array<string | null | undefined> = [profile.diet, ...requests.map((r) => r.diet)];
  let diet = 'nonveg';
  let bestRank = -1;
  let unknown = false;
  for (const raw of diets) {
    if (raw === undefined || raw === null) continue;
    const rank = dietRank(raw);
    if (rank === null) {
      unknown = true;
      continue;
    }
    if (rank > bestRank) {
      bestRank = rank;
      diet = normaliseDiet(raw) ?? 'nonveg';
    }
  }
  // A present-but-unknown diet makes the whole result unverifiable (fail closed).
  if (diets.some((d) => d !== undefined && d !== null && dietRank(d) === null)) unknown = true;
  if (bestRank === -1 && !unknown) unknown = true; // no diet at all: cannot verify

  const allergens = new Set<string>();
  addAllergens(allergens, profile.allergens);
  for (const r of requests) addAllergens(allergens, r.excludeAllergens);

  let maxTotalPaise: number | null = null;
  for (const r of requests) {
    const v = r.maxTotalPaise;
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      maxTotalPaise = maxTotalPaise === null ? Math.floor(v) : Math.min(maxTotalPaise, Math.floor(v));
    }
  }

  return {
    diet: unknown ? '<unknown>' : diet,
    excludeAllergens: [...allergens],
    maxTotalPaise,
  };
}

/** Merge already-persisted cart constraints with new request constraints (tighten only). */
export function tightenCartConstraints(
  existing: { diet: string | null; excludeAllergens: string[]; maxTotalPaise: number | null },
  incoming: RequestConstraints,
): { diet: string | null; excludeAllergens: string[]; maxTotalPaise: number | null } {
  const merged = mergeConstraints(
    { diet: existing.diet, allergens: existing.excludeAllergens },
    incoming,
  );
  // For cart-level storage an absent diet on both sides stays null.
  let maxTotalPaise = merged.maxTotalPaise;
  if (existing.maxTotalPaise !== null) {
    maxTotalPaise = maxTotalPaise === null ? existing.maxTotalPaise : Math.min(existing.maxTotalPaise, maxTotalPaise);
  }
  return {
    diet: existing.diet === null && incoming.diet === undefined ? null : merged.diet,
    excludeAllergens: merged.excludeAllergens,
    maxTotalPaise,
  };
}
