import { NextResponse } from 'next/server';
import { getSessionToken, upstreamJson } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const token = await getSessionToken();
  if (!token) return NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Log in first.', hint: 'Go to /login.' } }, { status: 401 });
  const qs = new URL(req.url).searchParams.toString();
  const { status, json } = await upstreamJson(`/api/agent/state${qs ? `?${qs}` : ''}`, {}, token);
  return NextResponse.json(json, { status });
}
