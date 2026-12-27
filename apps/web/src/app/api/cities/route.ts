import { NextResponse } from 'next/server';
import { upstreamJson } from '../../../lib/session';

export async function GET() {
  const { status, json } = await upstreamJson('/api/cities', {}, null);
  return NextResponse.json(json, { status, headers: { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' } });
}
