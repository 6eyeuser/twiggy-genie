import { NextResponse } from 'next/server';
import { getSessionToken, SESSION_COOKIE, upstreamJson } from '../../../../lib/session';

export async function POST() {
  const token = await getSessionToken();
  if (token) await upstreamJson('/api/auth/logout', { method: 'POST' }, token);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
  return res;
}
