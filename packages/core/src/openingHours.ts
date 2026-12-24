const IST_TIME_ZONE = 'Asia/Kolkata';

export function parseOpenHours(openHours: string | null | undefined): { start: number; end: number } | null {
  if (typeof openHours !== 'string') return null;
  const m = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/.exec(openHours.trim());
  if (!m) return null;
  const [sh, sm, eh, em] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if (sh > 23 || eh > 23 || sm > 59 || em > 59) return null;
  const start = sh * 60 + sm;
  const end = eh * 60 + em;
  if (start === end) return null;
  return { start, end };
}

/** Minutes since midnight in Asia/Kolkata for an instant. */
export function minutesInKolkata(now: Date): number {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = fmt.formatToParts(now);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return hour * 60 + minute;
}

/**
 * Invariant 10: closed restaurants are rejected. A restaurant is open only when
 * `is_open` is true AND the Asia/Kolkata clock is inside `open_hours`.
 * Handles windows that span midnight (e.g. 18:00-02:00). Malformed hours fail closed (closed).
 */
export function isRestaurantOpenAt(
  restaurant: { openHours?: string | null; isOpen?: boolean | null },
  now: Date,
): boolean {
  if (restaurant.isOpen !== true) return false;
  const parsed = parseOpenHours(restaurant.openHours);
  if (!parsed) return false;
  const minutes = minutesInKolkata(now);
  if (parsed.start < parsed.end) {
    return minutes >= parsed.start && minutes < parsed.end;
  }
  // Spans midnight: open from start until 24:00, and from 00:00 until end.
  return minutes >= parsed.start || minutes < parsed.end;
}
