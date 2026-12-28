import { CITY_CENTROIDS } from '@twiggy/schemas';

/**
 * Context-aware suggestions (Part 5): IST time-of-day + current weather (Open-Meteo, no key).
 * Pure helpers accept an injected clock and fetch so unit tests never hit the network.
 */

export type TimeSlot = 'breakfast' | 'lunch' | 'evening' | 'dinner' | 'late_night';
export type WeatherCondition = 'rainy' | 'hot' | 'cool' | 'clear' | 'unknown';

export interface ChipSuggestion {
  label: string;
  query: string;
  reason: string;
  diet?: string;
  max_eta?: string;
  cuisine?: string;
  max_price?: string;
  veg?: string;
}

export interface WeatherInfo {
  tempC: number | null;
  code: number | null;
  isDay: boolean | null;
  rainy: boolean;
  hot: boolean;
  cold: boolean;
  /** new coarse category: rainy (code >= 51), hot (>= 32C), cool (<= 20C), clear */
  condition: WeatherCondition;
  label: string;
}

export interface ContextSuggestions {
  city: string;
  /** new five-way IST slot */
  timeSlot: TimeSlot;
  /** legacy bucket kept for backwards compatibility */
  timeBucket: 'breakfast' | 'lunch' | 'dinner' | 'late';
  timeLabel: string;
  weather: WeatherInfo | null;
  /** new contextual chips (additive; old `suggestions` remains) */
  chips: ChipSuggestion[];
  /** legacy filter-style suggestions */
  suggestions: ChipSuggestion[];
  summary: string;
}

/** City coordinates for Open-Meteo. Falls back to Delhi for unknown cities. */
export const CONTEXT_CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  ...(CITY_CENTROIDS as Record<string, { lat: number; lng: number }>),
  Kolkata: { lat: 22.5726, lng: 88.3639 },
  Ahmedabad: { lat: 23.0225, lng: 72.5714 },
  Jaipur: { lat: 26.9124, lng: 75.7873 },
  Lucknow: { lat: 26.8467, lng: 80.9462 },
  Chandigarh: { lat: 30.7333, lng: 76.7794 },
  Indore: { lat: 22.7196, lng: 75.8577 },
  Surat: { lat: 21.1702, lng: 72.8311 },
  Kochi: { lat: 9.9312, lng: 76.2673 },
  Thiruvananthapuram: { lat: 8.5241, lng: 76.9366 },
  Bhubaneswar: { lat: 20.2961, lng: 85.8245 },
  Guwahati: { lat: 26.1445, lng: 91.7362 },
  Nagpur: { lat: 21.1458, lng: 79.0882 },
  Bhopal: { lat: 23.2599, lng: 77.4126 },
  Patna: { lat: 25.5941, lng: 85.1376 },
  Coimbatore: { lat: 11.0168, lng: 76.9558 },
  Visakhapatnam: { lat: 17.6868, lng: 83.2185 },
  Noida: { lat: 28.5355, lng: 77.391 },
  Gurugram: { lat: 28.4595, lng: 77.0266 },
};

export function cityCoords(city: string): { lat: number; lng: number } {
  const exact = CONTEXT_CITY_COORDS[city.trim()];
  if (exact) return exact;
  const lower = city.trim().toLowerCase();
  for (const [name, coords] of Object.entries(CONTEXT_CITY_COORDS)) {
    if (name.toLowerCase() === lower) return coords;
  }
  return (CITY_CENTROIDS as Record<string, { lat: number; lng: number }>).Delhi ?? { lat: 28.6139, lng: 77.209 };
}

/** IST hour/minute for a given instant. */
export function istParts(now: Date = new Date()): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 12) % 24;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return { hour, minute };
}

/**
 * IST time slots:
 * Breakfast 06:00-11:00, Lunch 11:00-16:00, Evening 16:00-19:00,
 * Dinner 19:00-23:00, Late night 23:00-06:00.
 */
export function timeSlotAt(now: Date = new Date()): TimeSlot {
  const { hour } = istParts(now);
  if (hour >= 6 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 16) return 'lunch';
  if (hour >= 16 && hour < 19) return 'evening';
  if (hour >= 19 && hour < 23) return 'dinner';
  return 'late_night';
}

export function legacyTimeBucket(hour: number): 'breakfast' | 'lunch' | 'dinner' | 'late' {
  return hour < 11 ? 'breakfast' : hour < 16 ? 'lunch' : hour < 22 ? 'dinner' : 'late';
}

export function timeSlotLabel(slot: TimeSlot): string {
  switch (slot) {
    case 'breakfast':
      return 'Breakfast';
    case 'lunch':
      return 'Lunch';
    case 'evening':
      return 'Evening';
    case 'dinner':
      return 'Dinner';
    default:
      return 'Late night';
  }
}

const RAIN_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);

/** Rainy: weather code >= 51; Hot: >= 32C; Cool: <= 20C. */
export function weatherCategory(tempC: number | null, code: number | null): WeatherCondition {
  if (code != null && code >= 51 && (RAIN_CODES.has(code) || code >= 51)) return 'rainy';
  if (tempC != null && tempC >= 32) return 'hot';
  if (tempC != null && tempC <= 20) return 'cool';
  if (tempC == null && code == null) return 'unknown';
  return 'clear';
}

export function conditionLabel(condition: WeatherCondition): string {
  switch (condition) {
    case 'rainy':
      return 'Rainy';
    case 'hot':
      return 'Hot';
    case 'cool':
      return 'Cool';
    case 'clear':
      return 'Clear';
    default:
      return 'Weather unavailable';
  }
}

export function slotChips(slot: TimeSlot, city: string): ChipSuggestion[] {
  switch (slot) {
    case 'breakfast':
      return [
        { label: 'Breakfast under ₹250', query: '', max_price: '250', reason: `It is breakfast time in ${city}` },
        { label: 'Veg breakfast in 30 minutes', query: '', veg: '1', max_eta: '30', reason: 'A gentle start to the day' },
      ];
    case 'lunch':
      return [
        { label: 'Jain lunch in 30 minutes', query: '', diet: 'jain', max_eta: '30', reason: `Jain-safe food that arrives in 30 minutes in ${city}` },
        { label: 'Quick thali', query: 'thali', reason: 'Fast and filling for lunch' },
      ];
    case 'evening':
      return [
        { label: 'Evening snacks under ₹200', query: '', max_price: '200', reason: `Tea-time bites in ${city}` },
        { label: 'Chaat for evening', query: 'chaat', reason: 'Light and tangy for the evening' },
      ];
    case 'dinner':
      return [
        { label: 'Something spicy under ₹300', query: '', max_price: '300', reason: `Dinner time in ${city}` },
        { label: 'Dinner under ₹250', query: '', max_price: '250', reason: `Evening value in ${city}` },
      ];
    default:
      return [
        { label: 'Late-night bites under ₹250', query: '', max_price: '250', reason: `Late night in ${city} — open restaurants only` },
        { label: 'Something veg under ₹250', query: '', veg: '1', max_price: '250', reason: 'A late-night treat' },
      ];
  }
}

export function weatherChips(weather: WeatherInfo | null, city: string): ChipSuggestion[] {
  if (!weather) return [];
  const out: ChipSuggestion[] = [];
  if (weather.rainy) {
    out.push({ label: 'Hot and comforting', query: 'curry', reason: `It is raining in ${city}` });
  }
  if (weather.hot && weather.tempC != null) {
    out.push({ label: 'Something cool', query: 'salad', reason: `It is hot (${Math.round(weather.tempC)}°C) in ${city}` });
  }
  if (weather.condition === 'cool' && weather.tempC != null) {
    out.push({ label: 'Something hot', query: 'curry', reason: `It is cool (${Math.round(weather.tempC)}°C) in ${city}` });
  }
  return out;
}

export function buildContextSummary(args: {
  city: string;
  timeSlot: TimeSlot;
  timeLabel?: string;
  weather?: WeatherInfo | null;
}): string {
  const { city, timeSlot, timeLabel, weather } = args;
  const label = timeSlotLabel(timeSlot);
  const clock = timeLabel ?? `${label} IST`;
  const parts = [`${label} in ${city} (${clock})`];
  if (weather && weather.tempC != null) {
    parts.push(`weather ${Math.round(weather.tempC)}°C, ${conditionLabel(weather.condition).toLowerCase()}`);
  } else {
    parts.push('weather unavailable');
  }
  return parts.join('; ') + '.';
}

export interface SuggestionOptions {
  now?: Date;
  fetchImpl?: typeof fetch;
  /** Never wait for the network: use only a warm in-memory weather entry. */
  cacheOnly?: boolean;
  /** Strict upper bound for the weather fetch when not cache-only. */
  timeoutMs?: number;
}

const WEATHER_CACHE_TTL_MS = 10 * 60_000;
const weatherCache = new Map<string, { value: WeatherInfo; expiresAt: number }>();

export function clearWeatherCache(): void {
  weatherCache.clear();
}

export function getCachedWeather(cityRaw: string): WeatherInfo | null {
  const key = String(cityRaw ?? '').trim().toLowerCase();
  if (!key) return null;
  const hit = weatherCache.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    weatherCache.delete(key);
    return null;
  }
  return hit.value;
}

export async function fetchWeather(
  city: string,
  opts: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<WeatherInfo | null> {
  const fetchFn = opts.fetchImpl ?? fetch;
  const cacheable = opts.fetchImpl === undefined;
  const key = String(city ?? '').trim().toLowerCase();
  const cached = cacheable ? getCachedWeather(key) : null;
  if (cached) return cached;
  const coords = cityCoords(city);
  try {
    const res = await fetchFn(
      `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lng}&current=temperature_2m,is_day,weather_code&timezone=Asia%2FKolkata`,
      { signal: AbortSignal.timeout(opts.timeoutMs ?? 2500), next: { revalidate: 900 } } as RequestInit & { next: { revalidate: number } },
    );
    if (!res?.ok) return null;
    const data = (await res.json()) as any;
    const rawTemp = data?.current?.temperature_2m;
    const tempC = typeof rawTemp === 'number' && Number.isFinite(rawTemp) ? rawTemp : null;
    const rawCode = data?.current?.weather_code;
    const code = typeof rawCode === 'number' && Number.isFinite(rawCode) ? rawCode : null;
    const rawDay = data?.current?.is_day;
    const isDay = typeof rawDay === 'number' ? rawDay === 1 : null;
    if (tempC == null && code == null) return null;
    const rainy = code != null && (RAIN_CODES.has(code) || code >= 51);
    const hot = tempC != null && tempC >= 32;
    const cold = tempC != null && tempC <= 14;
    const condition = weatherCategory(tempC, code);
    const info: WeatherInfo = {
      tempC: tempC != null ? Math.round(tempC * 10) / 10 : null,
      code,
      isDay,
      rainy,
      hot,
      cold,
      condition,
      label: conditionLabel(condition),
    };
    if (cacheable && key) weatherCache.set(key, { value: info, expiresAt: Date.now() + WEATHER_CACHE_TTL_MS });
    return info;
  } catch {
    return null;
  }
}

export async function getContextSuggestions(cityRaw: string, opts: SuggestionOptions = {}): Promise<ContextSuggestions> {
  const city = (cityRaw || 'Delhi').trim() || 'Delhi';
  const now = opts.now ?? new Date();
  const { hour, minute } = istParts(now);
  const slot = timeSlotAt(now);
  const timeLabel = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} IST`;
  const timeBucket = legacyTimeBucket(hour);
  const weather = opts.cacheOnly
    ? getCachedWeather(city)
    : await fetchWeather(city, { fetchImpl: opts.fetchImpl, timeoutMs: opts.timeoutMs });
  const base = slotChips(slot, city);
  // old `suggestions` kept identical to the legacy route behaviour (slot bucket + weather triggers)
  const legacyBase = slotChips(
    timeBucket === 'breakfast' ? 'breakfast' : timeBucket === 'lunch' ? 'lunch' : timeBucket === 'dinner' ? 'dinner' : 'late_night',
    city,
  );
  const wChips = weatherChips(weather, city);
  const suggestions: ChipSuggestion[] = [];
  if (weather?.rainy) suggestions.push(...wChips.filter((c) => c.label === 'Hot and comforting'));
  suggestions.push(...legacyBase);
  if (weather?.hot) suggestions.push(...wChips.filter((c) => c.label === 'Something cool'));
  if (weather?.cold) suggestions.push(...wChips.filter((c) => c.label === 'Something hot'));

  const chips: ChipSuggestion[] = [];
  if (weather?.rainy) chips.push(...wChips.filter((c) => c.label === 'Hot and comforting'));
  chips.push(...base);
  if (weather?.hot) chips.push(...wChips.filter((c) => c.label === 'Something cool'));
  if (weather?.condition === 'cool') chips.push(...wChips.filter((c) => c.label === 'Something hot'));

  return {
    city,
    timeSlot: slot,
    timeBucket,
    timeLabel,
    weather,
    chips: chips.slice(0, 4),
    suggestions: suggestions.slice(0, 4),
    summary: buildContextSummary({ city, timeSlot: slot, timeLabel, weather }),
  };
}
