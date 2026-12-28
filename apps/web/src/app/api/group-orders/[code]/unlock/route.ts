import { NextResponse } from 'next/server';
import { getSessionToken, upstreamJson } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function POST(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  const token = await getSessionToken();
  if (!token) return NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Log in first.', hint: 'Go to /login.' } }, { status: 401 });
  const { code } = await ctx.params;
  const { status, json } = await upstreamJson(
    `/api/group-orders/${encodeURIComponent(code)}/unlock`,
    { method: 'POST', body: '{}' },
    token,
  );
  return NextResponse.json(json, { status });
}
