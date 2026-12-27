import { NextResponse } from 'next/server';
import { getSessionToken, upstreamJson } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  const token = await getSessionToken();
  const { code } = await ctx.params;
  const { status, json } = await upstreamJson(`/api/group-orders/${encodeURIComponent(code)}`, {}, token);
  return NextResponse.json(json, { status, headers: { 'Cache-Control': 'private, no-store' } });
}
