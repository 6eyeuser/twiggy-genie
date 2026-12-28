import { getSessionToken, mcpUrl, serverUrl } from '../../../lib/session';
import { runTurn, type GenieProfile } from '../../../lib/genie/run-turn';
import { getContextSuggestions } from '../../../lib/context-suggestions';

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

  const auth = { authorization: `Bearer ${token}` };
  // Independent reads run in parallel: bootstrap loads quota + profile + persisted history,
  // while the fresh cart snapshot is fetched at the same time.
  const cartPromise = fetch(`${serverUrl()}/api/cart`, { headers: auth, cache: 'no-store' })
    .then(async (res) => (res.ok ? (((await res.json().catch(() => null)) as any)?.cart ?? null) : undefined))
    .catch(() => undefined);
  // One server round trip loads quota, profile and persisted chat state (avoids 3 cold lambdas).
  const bootPromise = fetch(`${serverUrl()}/api/agent/bootstrap?conversation_id=${encodeURIComponent(conversationId)}`, {
    headers: auth,
    cache: 'no-store',
  });
  const [bootRes, freshCart] = await Promise.all([bootPromise, cartPromise]);
  if (bootRes.status === 429) {
    const quota = (await bootRes.json()) as any;
    return Response.json(
      { error: { code: 'RATE_LIMITED', message: 'Chat rate limit reached. Slow down and try again later.', hint: quota.error?.hint ?? 'Wait a moment before trying again.' } },
      { status: 429, headers: { 'retry-after': String(quota.retry_after_minutes ?? 1) } },
    );
  }
  if (!bootRes.ok) {
    return Response.json({ error: { code: 'UPSTREAM_ERROR', message: 'Could not load the profile.', hint: 'Check the server.' } }, { status: 502 });
  }
  const boot = (await bootRes.json()) as any;
  const me = { user: boot.user, profile: boot.profile };
  const conv = boot.state;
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
  // Google Gemini is primary when configured; Groq only when LLM_PROVIDER=groq explicitly.
  const configuredProvider = (process.env.LLM_PROVIDER || '').trim().toLowerCase();
  const provider = configuredProvider || (process.env.GOOGLE_GENERATIVE_AI_API_KEY ? 'google' : 'mock');
  const configuredModel = (process.env.LLM_MODEL || '').trim();
  const model =
    provider === 'google'
      ? configuredModel.toLowerCase().includes('gemini')
        ? configuredModel
        : undefined
      : provider === 'groq'
        ? configuredModel && !configuredModel.toLowerCase().includes('gemini')
          ? configuredModel
          : 'openai/gpt-oss-120b'
        : configuredModel || undefined;
  let contextLine: string | undefined;
  try {
    // Never block a chat turn on Open-Meteo: use a warm cache only, strict 500ms bound.
    const suggestions = await Promise.race([
      getContextSuggestions(profile.city, { cacheOnly: true, timeoutMs: 500 }),
      new Promise<null>((resolve) => {
        const timer = setTimeout(() => resolve(null), 500);
        (timer as any).unref?.();
      }),
    ]);
    contextLine = suggestions?.summary;
  } catch {
    /* time/weather context is optional */
  }
  const history: Array<{ role: 'user' | 'assistant'; content: string }> = Array.isArray(conv.messages)
    ? conv.messages
        .filter((m: any) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
        .map((m: any) => ({ role: m.role, content: String(m.content).replace(/\n?\[\[order:[^\]]+\]\]/g, '') }))
    : [];

  const initialState: any = { ...(conv.state ?? {}) };
  if (freshCart !== undefined) {
    const items = Array.isArray(freshCart?.items)
      ? freshCart.items.map((i: any) => ({
          dish_id: i.dish_id,
          name: i.name,
          quantity: i.quantity,
          unit_price_paise: i.unit_price_paise,
        }))
      : [];
    initialState.cart_summary = items.length
      ? {
          restaurant_id: freshCart.restaurant_id ?? null,
          restaurant_name: freshCart.restaurant_name ?? null,
          items,
          total_paise: freshCart.total_paise ?? 0,
          eta_minutes: freshCart.eta_minutes ?? null,
        }
      : null;
  }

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
        const orderIds = new Set<string>();
        const out = await runTurn({
          token,
          mcpUrl: mcpUrl(),
          profile,
          history,
          state: initialState,
          message,
          provider,
          model,
          contextLine,
          emit: (ev) => {
            if (ev.type === 'order' && ev.order && typeof ev.order === 'object' && (ev.order as any).id) orderIds.add(String((ev.order as any).id));
            send(ev);
          },
        });
        // persist chat + constraint/preview state on the server; order markers restore live order cards on history reopen
        const markers = [...orderIds].map((id) => `\n[[order:${id}]]`).join('');
        const newHistory = [...history, { role: 'user' as const, content: message }, { role: 'assistant' as const, content: `${out.assistantText}${markers}` }];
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
