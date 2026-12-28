import { NextResponse } from 'next/server';
import { getSessionToken, upstreamJson } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const token = await getSessionToken();
  if (!token) return NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Log in first.', hint: 'Go to /login.' } }, { status: 401 });
  const { code } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const { status, json } = await upstreamJson(
    `/api/group-orders/${encodeURIComponent(code)}/preview`,
    { method: 'POST', body: JSON.stringify(body) },
    token,
  );
  return NextResponse.json(json, { status });
}
