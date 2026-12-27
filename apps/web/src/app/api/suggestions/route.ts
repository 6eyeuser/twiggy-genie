import { NextResponse } from 'next/server';
import { CITY_CENTROIDS, type City } from '@twiggy/schemas';

export const dynamic = 'force-dynamic';

/**
 * Time-of-day and weather suggestions (Part 3). Open-Meteo needs no key.
 * If the weather call fails, the time-of-day suggestions still work.
 */
const CITY_COORDS: Record<string, { lat: number; lng: number }> = CITY_CENTROIDS as Record<string, { lat: number; lng: number }>;

export async function GET(req: Request) {
  const city = new URL(req.url).searchParams.get('city') || 'Delhi';
  const coords = CITY_COORDS[city as City] ?? CITY_COORDS.Delhi!;
  const now = new Date();
  const istParts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const hour = Number(istParts.find((p) => p.type === 'hour')?.value ?? 12) % 24;
  const minute = Number(istParts.find((p) => p.type === 'minute')?.value ?? 0);
  const timeBucket = hour < 11 ? 'breakfast' : hour < 16 ? 'lunch' : hour < 22 ? 'dinner' : 'late';

  let tempC: number | null = null;
  let weatherCode: number | null = null;
  let isDay: boolean | null = null;
  try {
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lng}&current=temperature_2m,is_day,weather_code&timezone=Asia%2FKolkata`,
      { signal: AbortSignal.timeout(2500), next: { revalidate: 900 } },
    );
    if (res.ok) {
      const data = (await res.json()) as any;
      tempC = typeof data?.current?.temperature_2m === 'number' ? data.current.temperature_2m : null;
      weatherCode = typeof data?.current?.weather_code === 'number' ? data.current.weather_code : null;
      isDay = typeof data?.current?.is_day === 'number' ? data.current.is_day === 1 : null;
    }
  } catch {
    /* weather is optional */
  }

  const rainy = weatherCode != null && [51, 53, 55, 61, 63, 65, 80, 81, 82, 95, 96, 99].includes(weatherCode);
  const hot = tempC != null && tempC >= 32;
  const cold = tempC != null && tempC <= 14;

  type Chip = {
    label: string;
    query: string;
    reason: string;
    diet?: string;
    max_eta?: string;
    cuisine?: string;
    max_price?: string;
    veg?: string;
  };
  const suggestions: Chip[] = [];
  if (timeBucket === 'breakfast') {
    suggestions.push({ label: 'Breakfast under ₹250', query: '', max_price: '250', reason: 'It is breakfast time in ' + city });
    suggestions.push({ label: 'Veg breakfast in 30 minutes', query: '', veg: '1', max_eta: '30', reason: 'A gentle start to the day' });
  } else if (timeBucket === 'lunch') {
    // Structured filters: the phrase "jain lunch in 30 minutes" is not a dish name.
    suggestions.push({ label: 'Jain lunch in 30 minutes', query: '', diet: 'jain', max_eta: '30', reason: 'Jain-safe food that arrives in 30 minutes in ' + city });
    suggestions.push({ label: 'Quick thali', query: 'thali', reason: 'Fast and filling for lunch' });
  } else if (timeBucket === 'dinner') {
    suggestions.push({ label: 'Something spicy under ₹300', query: '', max_price: '300', reason: 'Dinner time in ' + city });
    suggestions.push({ label: 'Dinner under ₹250', query: '', max_price: '250', reason: 'Evening value in ' + city });
  } else {
    suggestions.push({ label: 'Late-night bites under ₹250', query: '', max_price: '250', reason: 'Late night in ' + city + ' — open restaurants only' });
    suggestions.push({ label: 'Something veg under ₹250', query: '', veg: '1', max_price: '250', reason: 'A late-night treat' });
  }
  if (rainy) suggestions.unshift({ label: 'Hot and comforting', query: 'curry', reason: 'It is raining in ' + city });
  if (hot) suggestions.push({ label: 'Something cool', query: 'salad', reason: 'It is hot (' + Math.round(tempC!) + '°C) in ' + city });
  if (cold) suggestions.push({ label: 'Something hot', query: 'curry', reason: 'It is cold (' + Math.round(tempC!) + '°C) in ' + city });

  return NextResponse.json(
    {
      city,
      time_label: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} IST`,
      time_bucket: timeBucket,
      weather: tempC != null ? { temp_c: Math.round(tempC), code: weatherCode, is_day: isDay, rainy, hot, cold } : null,
      suggestions: suggestions.slice(0, 4),
    },
    { headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' } },
  );
}
