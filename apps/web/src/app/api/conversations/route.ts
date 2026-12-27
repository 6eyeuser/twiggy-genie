import { NextResponse } from 'next/server';
import { getSessionToken, upstreamJson } from '../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET() {
  const token = await getSessionToken();
  if (!token) return NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Log in first.', hint: 'Go to /login.' } }, { status: 401 });
  const { status, json } = await upstreamJson('/api/conversations', {}, token);
  return NextResponse.json(json, { status, headers: { 'Cache-Control': 'private, no-store' } });
}
