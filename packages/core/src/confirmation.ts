import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const CONFIRMATION_TTL_MS = 5 * 60 * 1000;
export const HIGH_VALUE_THRESHOLD_PAISE = 200000; // ₹2,000

export interface CartHashInput {
  restaurantId: string | null;
  items: Array<{ dishId: string; quantity: number }>;
  diet?: string | null;
  excludeAllergens?: readonly string[];
  maxTotalPaise?: number | null;
}

/** Stable hash of the cart contents + constraints. Any cart change produces a different hash. */
export function cartHash(input: CartHashInput): string {
  const canonical = {
    restaurantId: input.restaurantId ?? null,
    items: [...input.items]
      .map((i) => ({ dishId: i.dishId, quantity: i.quantity }))
      .sort((a, b) => a.dishId.localeCompare(b.dishId)),
    diet: input.diet ?? null,
    excludeAllergens: [...(input.excludeAllergens ?? [])].map((a) => a.trim().toLowerCase()).sort(),
    maxTotalPaise: input.maxTotalPaise ?? null,
  };
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

export function makeConfirmationId(): string {
  return randomBytes(24).toString('hex');
}

export interface ConfirmationRecord {
  id: string;
  userId: string;
  cartHash: string;
  totalPaise: number;
  expiresAt: Date;
  consumedAt: Date | null;
}

export type ConfirmationCheck =
  | { valid: true }
  | { valid: false; reason: 'not_found' | 'expired' | 'consumed' | 'cart_changed' | 'total_changed' };

/**
 * Invariant 5: confirmation is bound to user + cart hash + total, expires in 5 minutes,
 * and can be consumed once. The DB layer does the atomic consume; this is the pure check.
 */
export function checkConfirmation(
  record: ConfirmationRecord | null,
  expected: { userId: string; cartHash: string; totalPaise: number; now: Date },
): ConfirmationCheck {
  if (!record) return { valid: false, reason: 'not_found' };
  if (record.userId !== expected.userId) return { valid: false, reason: 'not_found' };
  if (record.consumedAt !== null) return { valid: false, reason: 'consumed' };
  if (!(record.expiresAt instanceof Date) || record.expiresAt.getTime() <= expected.now.getTime()) {
    return { valid: false, reason: 'expired' };
  }
  const a = Buffer.from(record.cartHash);
  const b = Buffer.from(expected.cartHash);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { valid: false, reason: 'cart_changed' };
  if (record.totalPaise !== expected.totalPaise) return { valid: false, reason: 'total_changed' };
  return { valid: true };
}

export function needsHighValueAck(totalPaise: number): boolean {
  return totalPaise > HIGH_VALUE_THRESHOLD_PAISE;
}
