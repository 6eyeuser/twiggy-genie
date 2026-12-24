import { describe, expect, it } from 'vitest';
import { isRestaurantOpenAt, minutesInKolkata, parseOpenHours } from '../src/openingHours';

const at = (iso: string) => new Date(iso);

describe('opening hours (Asia/Kolkata)', () => {
  const day = { openHours: '10:00-23:00', isOpen: true };
  const night = { openHours: '18:00-02:00', isOpen: true };

  it('parses standard and midnight-spanning windows', () => {
    expect(parseOpenHours('10:00-23:00')).toEqual({ start: 600, end: 1380 });
    expect(parseOpenHours('18:00-02:00')).toEqual({ start: 1080, end: 120 });
    expect(parseOpenHours('bad')).toBeNull();
    expect(parseOpenHours('10:00-10:00')).toBeNull();
  });

  it('10:00 IST is open, 09:59 IST is closed', () => {
    expect(minutesInKolkata(at('2026-01-15T04:30:00Z'))).toBe(600); // 10:00 IST
    expect(isRestaurantOpenAt(day, at('2026-01-15T04:30:00Z'))).toBe(true);
    expect(isRestaurantOpenAt(day, at('2026-01-15T04:29:00Z'))).toBe(false);
  });

  it('closes at 23:00 IST (not before, not at)', () => {
    expect(isRestaurantOpenAt(day, at('2026-01-15T17:29:00Z'))).toBe(true); // 22:59 IST
    expect(isRestaurantOpenAt(day, at('2026-01-15T17:30:00Z'))).toBe(false); // 23:00 IST
  });

  it('midnight-spanning window: open at 23:30, 00:30, 01:59; closed at 02:00 and 12:00', () => {
    expect(isRestaurantOpenAt(night, at('2026-01-15T18:00:00Z'))).toBe(true); // 23:30 IST
    expect(isRestaurantOpenAt(night, at('2026-01-15T19:00:00Z'))).toBe(true); // 00:30 IST
    expect(isRestaurantOpenAt(night, at('2026-01-15T20:29:00Z'))).toBe(true); // 01:59 IST
    expect(isRestaurantOpenAt(night, at('2026-01-15T20:30:00Z'))).toBe(false); // 02:00 IST
    expect(isRestaurantOpenAt(night, at('2026-01-15T06:30:00Z'))).toBe(false); // 12:00 IST
    expect(isRestaurantOpenAt(night, at('2026-01-15T12:00:00Z'))).toBe(false); // 17:30 IST
    expect(isRestaurantOpenAt(night, at('2026-01-15T12:30:00Z'))).toBe(true); // 18:00 IST
  });

  it('is_open false always wins', () => {
    expect(isRestaurantOpenAt({ openHours: '10:00-23:00', isOpen: false }, at('2026-01-15T08:00:00Z'))).toBe(false);
  });

  it('malformed hours fail closed', () => {
    expect(isRestaurantOpenAt({ openHours: 'oops', isOpen: true }, at('2026-01-15T08:00:00Z'))).toBe(false);
    expect(isRestaurantOpenAt({ openHours: null, isOpen: true }, at('2026-01-15T08:00:00Z'))).toBe(false);
  });

  it('UTC date changes do not change IST minutes', () => {
    // 2026-01-15T20:00Z is 01:30 IST on the 16th
    expect(minutesInKolkata(at('2026-01-15T20:00:00Z'))).toBe(90);
  });
});
