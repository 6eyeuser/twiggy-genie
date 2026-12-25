import { NextResponse } from 'next/server';
import { getSessionToken, upstreamJson } from '../../../lib/session';

export async function GET() {
  const token = await getSessionToken();
  if (!token) return NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Log in first.', hint: 'Go to /login.' } }, { status: 401 });
  const { status, json } = await upstreamJson('/api/me', {}, token);
  return NextResponse.json(json, { status });
}

export async function PUT(req: Request) {
  const token = await getSessionToken();
  if (!token) return NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Log in first.', hint: 'Go to /login.' } }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const { status, json } = await upstreamJson('/api/me/profile', { method: 'PUT', body: JSON.stringify(body) }, token);
  return NextResponse.json(json, { status });
}
