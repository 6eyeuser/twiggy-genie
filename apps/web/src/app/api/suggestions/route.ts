import { NextResponse } from 'next/server';
import { getContextSuggestions } from '../../../lib/context-suggestions';

export const dynamic = 'force-dynamic';

/**
 * Time-of-day and weather suggestions. Open-Meteo needs no key.
 * If the weather call fails, the time-of-day suggestions still work.
 * The legacy fields (city, time_label, time_bucket, weather, suggestions) are preserved;
 * timeSlot / chips / summary and weather.tempC/condition/label are additive (Part 5).
 */
export async function GET(req: Request) {
  const city = new URL(req.url).searchParams.get('city') || 'Delhi';
  const ctx = await getContextSuggestions(city);
  const w = ctx.weather;
  const legacyWeather =
    w && w.tempC != null
      ? {
          temp_c: Math.round(w.tempC),
          code: w.code,
          is_day: w.isDay,
          rainy: w.rainy,
          hot: w.hot,
          cold: w.cold,
          tempC: w.tempC,
          condition: w.condition,
          label: w.label,
        }
      : null;

  return NextResponse.json(
    {
      city: ctx.city,
      time_label: ctx.timeLabel,
      time_bucket: ctx.timeBucket,
      weather: legacyWeather,
      suggestions: ctx.suggestions,
      timeSlot: ctx.timeSlot,
      chips: ctx.chips,
      summary: ctx.summary,
    },
    { headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' } },
  );
}
