import { getSessionToken, mcpUrl, serverUrl } from '../../../lib/session';
import { runTurn, type GenieProfile } from '../../../lib/genie/run-turn';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const enc = new TextEncoder();

function sse(controller: ReadableStreamDefaultController, event: unknown) {
  controller.enqueue(enc.encode(`data: ${JSON.stringify(event)}\n\n`));
}

/**
 * Genie chat turn. Streams Server-Sent Events to the browser:
 * data: {type:'text'|'tool'|'preview'|'cart'|'order'|'state'|'error'|'done', ...}
 * Commerce is reached only through MCP with the logged-in user's token.
 */
export async function POST(req: Request) {
  const token = await getSessionToken();
  if (!token) {
    return Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Log in first.', hint: 'Go to /login.' } }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as { message?: string; conversation_id?: string };
  const message = typeof body.message === 'string' ? body.message.trim().slice(0, 1000) : '';
  const conversationId = (typeof body.conversation_id === 'string' && body.conversation_id.trim()) || 'default';
  if (!message) {
    return Response.json({ error: { code: 'VALIDATION_ERROR', message: 'message is required.', hint: 'Send {message}.' } }, { status: 400 });
  }

  // quota + profile + persisted chat state are independent: run them in parallel (no waterfall)
  const [quotaRes, meRes, stateRes] = await Promise.all([
    fetch(`${serverUrl()}/api/agent/quota`, {
      headers: { authorization: `Bearer ${token}` },
      cache: 'no-store',
    }),
    fetch(`${serverUrl()}/api/me`, { headers: { authorization: `Bearer ${token}` }, cache: 'no-store' }),
    fetch(`${serverUrl()}/api/agent/state?conversation_id=${encodeURIComponent(conversationId)}`, {
      headers: { authorization: `Bearer ${token}` },
      cache: 'no-store',
    }),
  ]);
  if (quotaRes.status === 429) {
    const quota = (await quotaRes.json()) as any;
    return Response.json(
      { error: { code: 'RATE_LIMITED', message: 'Chat rate limit reached. Slow down and try again later.', hint: quota.error?.hint ?? 'Wait a moment before trying again.' } },
      { status: 429, headers: { 'retry-after': String(quota.retry_after_minutes ?? 1) } },
    );
  }
  if (!quotaRes.ok) {
    return Response.json({ error: { code: 'UPSTREAM_ERROR', message: 'Could not check rate limit.', hint: 'Check the server.' } }, { status: 502 });
  }

  // profile + persisted chat state come from the server (not from the model)
  if (!meRes.ok || !stateRes.ok) {
    return Response.json({ error: { code: 'UPSTREAM_ERROR', message: 'Could not load the profile.', hint: 'Check the server.' } }, { status: 502 });
  }
  const me = (await meRes.json()) as any;
  const conv = (await stateRes.json()) as any;
  const p = me.profile;
  const profile: GenieProfile = {
    diet: p.diet,
    allergens: p.allergens ?? [],
    city: p.city,
    budget: p.default_budget ?? null,
    address: p.address ?? '',
    default_budget: p.default_budget ?? null,
    name: me.user?.name,
  };
  const history: Array<{ role: 'user' | 'assistant'; content: string }> = Array.isArray(conv.messages)
    ? conv.messages
        .filter((m: any) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
        .map((m: any) => ({ role: m.role, content: m.content }))
    : [];

  const stream = new ReadableStream({
    async start(controller) {
      const send = (ev: unknown) => {
        try {
          sse(controller, ev);
        } catch {
          /* stream closed by client */
        }
      };
      try {
        const out = await runTurn({
          token,
          mcpUrl: mcpUrl(),
          profile,
          history,
          state: conv.state ?? {},
          message,
          provider: process.env.LLM_PROVIDER || (process.env.GROQ_API_KEY ? 'groq' : 'mock'),
          model: process.env.LLM_MODEL || (process.env.GROQ_API_KEY ? 'openai/gpt-oss-120b' : undefined),
          emit: (ev) => send(ev),
        });
        // persist chat + constraint/preview state on the server
        const newHistory = [...history, { role: 'user' as const, content: message }, { role: 'assistant' as const, content: out.assistantText }];
        const saved = await fetch(`${serverUrl()}/api/agent/state`, {
          method: 'PUT',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ conversation_id: conversationId, state: out.state, messages: newHistory }),
        });
        send({ type: 'saved', ok: saved.ok });
      } catch (e) {
        send({ type: 'error', message: e instanceof Error ? e.message : 'Agent failed.' });
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  });
}
