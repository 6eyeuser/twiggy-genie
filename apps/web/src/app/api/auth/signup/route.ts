import { NextResponse } from 'next/server';
import { SESSION_COOKIE, sessionCookieOptions, upstreamJson } from '../../../../lib/session';

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { status, json } = await upstreamJson('/api/auth/signup', { method: 'POST', body: JSON.stringify(body) });
  if (status !== 201 || !json?.token) {
    return NextResponse.json(json ?? { error: { code: 'SIGNUP_FAILED', message: 'Sign up failed.', hint: 'Try again.' } }, { status: status || 500 });
  }
  const res = NextResponse.json({ user: json.user });
  res.cookies.set(SESSION_COOKIE, json.token, sessionCookieOptions());
  return res;
}
