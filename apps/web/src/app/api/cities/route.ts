import { NextResponse } from 'next/server';
import { upstreamJson } from '../../../lib/session';

export async function GET() {
  const { status, json } = await upstreamJson('/api/cities', {}, null);
  return NextResponse.json(json, { status });
}
