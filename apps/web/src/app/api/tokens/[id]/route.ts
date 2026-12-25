import { NextResponse } from 'next/server';
import { getSessionToken, upstreamJson } from '../../../../lib/session';

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const token = await getSessionToken();
  if (!token) return NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Log in first.', hint: 'Go to /login.' } }, { status: 401 });
  const { id } = await ctx.params;
  const { status, json } = await upstreamJson(`/api/tokens/${encodeURIComponent(id)}`, { method: 'DELETE' }, token);
  return NextResponse.json(json, { status });
}
