import { NextResponse } from 'next/server';
import { getSessionToken, upstreamJson } from '../../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function DELETE(_req: Request, ctx: { params: Promise<{ code: string; itemId: string }> }) {
  const { code, itemId } = await ctx.params;
  const token = await getSessionToken();
  const { status, json } = await upstreamJson(
    `/api/group-orders/${encodeURIComponent(code)}/items/${encodeURIComponent(itemId)}`,
    { method: 'DELETE' },
    token,
  );
  return NextResponse.json(json, { status });
}
