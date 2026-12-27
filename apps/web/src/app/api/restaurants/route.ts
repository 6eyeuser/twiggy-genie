import { NextResponse } from 'next/server';
import { getSessionToken, upstreamJson } from '../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const token = await getSessionToken();
  if (!token) return NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Log in first.', hint: 'Go to /login.' } }, { status: 401 });
  const qs = new URL(req.url).searchParams.toString();
  const { status, json } = await upstreamJson(`/api/restaurants${qs ? `?${qs}` : ''}`, {}, token);
  // Results are filtered by the logged-in user's diet and allergens, so never cache at the CDN.
  return NextResponse.json(json, { status, headers: { 'Cache-Control': 'private, no-store' } });
}
