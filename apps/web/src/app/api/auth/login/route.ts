import { NextResponse } from 'next/server';
import { SESSION_COOKIE, sessionCookieOptions, upstreamJson } from '../../../../lib/session';

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { status, json } = await upstreamJson('/api/auth/login', { method: 'POST', body: JSON.stringify(body) });
  if (status !== 200 || !json?.token) {
    return NextResponse.json(json ?? { error: { code: 'LOGIN_FAILED', message: 'Login failed.', hint: 'Check your email and password.' } }, { status: status || 500 });
  }
  const res = NextResponse.json({ user: json.user });
  res.cookies.set(SESSION_COOKIE, json.token, sessionCookieOptions());
  return res;
}
