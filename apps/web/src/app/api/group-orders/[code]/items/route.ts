import { NextResponse } from 'next/server';
import { getSessionToken, upstreamJson } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const token = await getSessionToken();
  const { status, json } = await upstreamJson(`/api/group-orders/${encodeURIComponent(code)}/items`, { method: 'POST', body: JSON.stringify(body) }, token);
  return NextResponse.json(json, { status });
}
