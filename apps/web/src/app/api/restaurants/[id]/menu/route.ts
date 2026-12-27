import { NextResponse } from 'next/server';
import { getSessionToken, upstreamJson } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const token = await getSessionToken();
  if (!token) return NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Log in first.', hint: 'Go to /login.' } }, { status: 401 });
  const { id } = await ctx.params;
  const qs = new URL(req.url).searchParams.toString();
  const { status, json } = await upstreamJson(`/api/restaurants/${encodeURIComponent(id)}/menu${qs ? `?${qs}` : ''}`, {}, token);
  // Safety filtering depends on the user's diet/allergens: keep this response user-specific.
  return NextResponse.json(json, { status, headers: { 'Cache-Control': 'private, no-store' } });
}
