import { NextResponse } from 'next/server';
import { getSessionToken, upstreamJson } from '../../../lib/session';

export async function GET() {
  const token = await getSessionToken();
  if (!token) return NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Log in first.', hint: 'Go to /login.' } }, { status: 401 });
  const { status, json } = await upstreamJson('/api/cart', {}, token);
  return NextResponse.json(json, { status });
}

export async function DELETE() {
  const token = await getSessionToken();
  if (!token) return NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Log in first.', hint: 'Go to /login.' } }, { status: 401 });
  const { status, json } = await upstreamJson('/api/cart', { method: 'DELETE' }, token);
  return NextResponse.json(json, { status });
}
