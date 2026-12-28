import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSessionToken, upstreamJson } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

/** Guest join: the server issues a random token; the web route keeps it in an httpOnly cookie. */
export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const token = await getSessionToken();
  const store = await cookies();
  const existing = store.get(`tg_guest_${code.toUpperCase()}`)?.value;
  const headers: Record<string, string> = existing ? { 'x-group-guest-token': existing } : {};
  const { status, json } = await upstreamJson(
    `/api/group-orders/${encodeURIComponent(code)}/join`,
    { method: 'POST', body: JSON.stringify(body), headers },
    token,
  );
  const out = { ...(json as Record<string, unknown>) };
  const guestToken = typeof out.token === 'string' ? out.token : null;
  delete out.token;
  const res = NextResponse.json(out, { status });
  if (guestToken) {
    res.cookies.set(`tg_guest_${code.toUpperCase()}`, guestToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.COOKIE_SECURE === 'true',
      path: '/',
      maxAge: 30 * 24 * 60 * 60,
    });
  }
  return res;
}
