import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSessionToken, upstreamJson } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const token = await getSessionToken();
  const store = await cookies();
  const guest = store.get(`tg_guest_${code.toUpperCase()}`)?.value;
  const headers: Record<string, string> = guest ? { 'x-group-guest-token': guest } : {};
  const { status, json } = await upstreamJson(
    `/api/group-orders/${encodeURIComponent(code)}/items`,
    { method: 'POST', body: JSON.stringify(body), headers },
    token,
  );
  return NextResponse.json(json, { status });
}
