import { cookies } from 'next/headers';

export const SESSION_COOKIE = 'twiggy_session';

export async function getSessionToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value ?? null;
}

export function serverUrl(): string {
  return (process.env.SERVER_URL || 'http://localhost:8787').replace(/\/$/, '');
}

export function mcpUrl(): string {
  return process.env.MCP_URL || `${serverUrl()}/mcp`;
}

export async function upstream(path: string, init: RequestInit = {}, token?: string | null): Promise<Response> {
  const headers = new Headers(init.headers);
  const t = token ?? (await getSessionToken());
  if (t) headers.set('authorization', `Bearer ${t}`);
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  return fetch(`${serverUrl()}${path}`, { ...init, headers, cache: 'no-store' });
}

export async function upstreamJson<T = any>(path: string, init: RequestInit = {}, token?: string | null): Promise<{ status: number; json: T }> {
  const res = await upstream(path, init, token);
  const text = await res.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    json = { error: { code: 'UPSTREAM_ERROR', message: text || `HTTP ${res.status}`, hint: 'Check that the server is running.' } };
  }
  return { status: res.status, json };
}

export function sessionCookieOptions(maxAgeDays = 7) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
    maxAge: maxAgeDays * 24 * 60 * 60,
  };
}
