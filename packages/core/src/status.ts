import type { OrderStatus } from '@twiggy/schemas';

export interface ScheduleEntry {
  status: Exclude<OrderStatus, 'CANCELLED'>;
  at: string; // ISO timestamp
}

/** Base timeline in seconds from placement (real-time). Scaled by SIMULATOR_SPEED at placement. */
export const BASE_TIMELINE_SECONDS: Array<{ status: Exclude<OrderStatus, 'CANCELLED'>; offset: number }> = [
  { status: 'PLACED', offset: 0 },
  { status: 'ACCEPTED', offset: 60 },
  { status: 'PREPARING', offset: 180 },
  { status: 'OUT_FOR_DELIVERY', offset: 600 },
  { status: 'DELIVERED', offset: 1500 },
];

/** Build the stored schedule at placement time. speed >= 1 compresses the timeline. */
export function buildSchedule(placedAt: Date, speed = 1): ScheduleEntry[] {
  const s = Number.isFinite(speed) && speed > 0 ? speed : 1;
  return BASE_TIMELINE_SECONDS.map((t) => ({
    status: t.status,
    at: new Date(placedAt.getTime() + (t.offset * 1000) / s).toISOString(),
  }));
}

/**
 * Order status is derived from placed_at + stored schedule, so restarts or a sleeping
 * host never freeze an order. CANCELLED is stored explicitly via cancelledAt.
 */
export function deriveOrderStatus(
  order: { placedAt: Date; schedule: ScheduleEntry[]; cancelledAt?: Date | null },
  now: Date,
): OrderStatus {
  if (order.cancelledAt) return 'CANCELLED';
  let status: OrderStatus = 'PLACED';
  for (const entry of order.schedule) {
    if (new Date(entry.at).getTime() <= now.getTime()) status = entry.status;
  }
  return status;
}

export function canCancelAt(status: OrderStatus): boolean {
  return status === 'PLACED' || status === 'ACCEPTED';
}

export function nextStatusAt(schedule: ScheduleEntry[], now: Date): Date | null {
  for (const entry of schedule) {
    const t = new Date(entry.at).getTime();
    if (t > now.getTime()) return new Date(t);
  }
  return null;
}
