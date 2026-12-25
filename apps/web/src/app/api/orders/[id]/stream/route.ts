import { getSessionToken, serverUrl } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

/** SSE proxy: passes the logged-in user's session token to the server's order event stream. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const token = await getSessionToken();
  if (!token) return new Response('Unauthenticated', { status: 401 });
  const { id } = await ctx.params;
  const upstream = await fetch(`${serverUrl()}/api/orders/${encodeURIComponent(id)}/events`, {
    headers: { authorization: `Bearer ${token}`, accept: 'text/event-stream' },
    cache: 'no-store',
  });
  if (!upstream.ok || !upstream.body) {
    const text = await upstream.text().catch(() => '');
    return new Response(text || 'Order stream unavailable', { status: upstream.status || 502 });
  }
  return new Response(upstream.body, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  });
}
