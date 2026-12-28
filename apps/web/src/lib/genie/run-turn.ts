import type { AgentEvent, CartSummary, GenieState, PreviewRecord, ResultCard, ToolTrace } from './types';
import { normaliseState } from './types';
import { authorizePlace, constraintArgs, isClearNo, isClearYes, isFollowUpMessage, normaliseUserText, parseRequestConstraints, tightenStateConstraints, type ParsedConstraints } from './gate';
import { openMcpSession, type McpSession, type ToolCallResult } from './mcp-session';
import { isUsualIntent, normaliseFoodQuery, runMockPlanner } from './mock-planner';
import { MAX_LLM_HISTORY_MESSAGES, runLlmTurn } from './llm';
import { classifyScope, GREETING_REPLY, SCOPE_REPLY, THANKS_REPLY } from './scope';

export interface GenieProfile {
  diet: string;
  allergens: string[];
  city: string;
  budget: number | null;
  address: string;
  default_budget?: number | null;
  name?: string;
}

export interface TurnUsage {
  requests: number;
  input_tokens: number;
  output_tokens: number;
  reasoning_tokens: number;
  total_tokens: number;
}

export function emptyUsage(): TurnUsage {
  return { requests: 0, input_tokens: 0, output_tokens: 0, reasoning_tokens: 0, total_tokens: 0 };
}

export interface TurnContext {
  state: GenieState;
  currentTurn: number;
  message: string;
  profile: GenieProfile;
  parsed: ParsedConstraints;
  session: McpSession;
  emit: (ev: AgentEvent) => void;
  /** compact IST time-slot + weather context for the system prompt (Part 5) */
  contextLine?: string;
  traces: ToolTrace[];
  usage: TurnUsage;
  previewCreatedThisTurn: boolean;
  placeAttempted: boolean;
  /** the arguments of the most recent tool call (used for "Show more" / last query) */
  toolArgs: Record<string, unknown>;
  callTool(name: string, args?: Record<string, unknown>): Promise<ToolCallResult>;
  say(text: string): void;
  /** emits text, then returns; used for whole replies from the deterministic planner */
  reply(text: string): void;
}

const CONSTRAINT_TOOLS = new Set(['search_restaurants', 'get_menu', 'add_to_cart', 'view_cart', 'preview_order']);
const RETRYABLE_TOOLS = new Set(['search_restaurants', 'get_menu', 'view_cart', 'track_order', 'preview_order']);
const STATE_CHANGING_TOOLS = new Set(['add_to_cart', 'preview_order', 'place_order', 'cancel_order']);

/** True when a tool in this turn changed the cart or an order. Never replay the LLM after this. */
function hasStateChangingTrace(traces: ToolTrace[]): boolean {
  return traces.some((tr) => tr.ok && STATE_CHANGING_TOOLS.has(tr.name));
}

/**
 * Deterministic intents that never need an LLM: last-order lookup, order tracking,
 * and a clear yes/no for a preview that is already on screen. They run before any
 * external provider, so they also keep working when every provider is down.
 */
function isTrackIntent(t: string): boolean {
  return (
    /\b(track|where is|where's|status of|order status)\b/.test(t) ||
    /\border\b.*\b(kahan pahuncha|kaha pahuncha|kahan pahunche|kaha pahunche|kahan hai|kaha hai|kab aayega|kab aayegi|pahuncha|pahunche|status kya)\b/.test(t) ||
    /\b(mera|my) order\b.*\b(kahan|kaha|kab|status)\b/.test(t)
  );
}

function isCancelIntent(t: string): boolean {
  return /\b(cancel|stop)\b/.test(t) && /\border\b|^cancel$|^stop$|cancel it|that order/.test(t);
}

function isCartViewIntent(t: string): boolean {
  return /\b(show|view|see|check|open|what'?s in|whats in|dikha|dikhao|batao|bata)\b.*\bcart\b|\bcart\b.*\b(dikha|dikhao|batao|bata|kya hai)\b|^(?:my |mera )?cart$/.test(t);
}

function isCartClearIntent(t: string): boolean {
  return /\b(clear|empty|khali|khaali|saaf)\b.*\bcart\b|\bcart\b.*\b(clear|empty|khali|khaali|saaf)\b/.test(t);
}

function isDeterministicFastPath(message: string, state: GenieState): boolean {
  const t = normaliseUserText(message);
  if (isUsualIntent(t)) return true;
  if (isCancelIntent(t)) return true;
  if (isTrackIntent(t)) return true;
  if (
    /\b(show|dikha|dikhao|batao|bata)\b.*\border\b|\border\b.*\b(show|dikha|dikhao|batao)\b|\b(last|latest|mera|meri)\b.*\border\b|\border\b.*\b(last|latest|mera)\b/.test(t) ||
    /\bmera last order\b|\bshow my last order\b|\bshow last order\b/.test(t)
  ) {
    return true;
  }
  if (state.pending_preview && (isClearYes(message) || isClearNo(message))) return true;
  // cart view / clear, "add <dish>" and quantity changes never need a model
  if (isCartViewIntent(t) || isCartClearIntent(t)) return true;
  if (/^add\b/.test(t) && normaliseFoodQuery(message).length > 0) return true;
  if (/^(ek|do|teen|char|chaar|paanch|panch|\d{1,2})\s+.+/.test(t) && normaliseFoodQuery(message).length > 0 && /\b(chahiye|order|kar do|de|do|add)\b/.test(t)) return true;
  if (
    /\b(make (it|them)|change (it|the )?(quantity )?to|set (it|the )?(quantity )?to|update (the )?quantity|one more|another one|remove one|reduce to|increase to)\b/.test(t) ||
    /^(two|three|four|five|six|seven|eight|nine|ten|\d{1,2})( please)?$/.test(t)
  ) {
    return true;
  }
  return false;
}

function stricterDiet(a: string | undefined, b: string): string {
  const rank: Record<string, number> = { nonveg: 1, eggetarian: 2, veg: 3, jain: 4 };
  if (!a) return b;
  return (rank[a] ?? 0) >= (rank[b] ?? 0) ? a : b;
}

function mergeToolConstraints(state: GenieState, args: Record<string, unknown>): Record<string, unknown> {
  const injected = constraintArgs(state);
  const out: Record<string, unknown> = { ...args };
  if (injected.diet) out.diet = stricterDiet(typeof args.diet === 'string' ? args.diet : undefined, injected.diet);
  const ex = new Set<string>([...(injected.exclude_allergens ?? [])]);
  if (Array.isArray(args.exclude_allergens)) for (const a of args.exclude_allergens) ex.add(String(a));
  if (ex.size) out.exclude_allergens = [...ex];
  const caps = [injected.max_total, typeof args.max_total === 'number' ? args.max_total : undefined].filter(
    (v): v is number => typeof v === 'number',
  );
  if (caps.length) out.max_total = Math.min(...caps);
  return out;
}

function summarise(name: string, res: ToolCallResult): string {
  if (!res.ok) return res.error ? `${res.error.code}: ${res.error.message}` : 'failed';
  const d = res.data;
  switch (name) {
    case 'search_restaurants':
      return `${d.restaurants?.length ?? 0} restaurants, ${d.matches_before_pagination ?? 0} total, ${d.hidden_unsafe_dishes ?? 0} unsafe dishes hidden`;
    case 'get_menu':
      return `${d.dishes?.length ?? 0} dishes shown, ${d.hidden_count ?? 0} hidden`;
    case 'add_to_cart':
      return `${d.cart?.items?.length ?? 0} line(s), total ₹${d.cart?.total ?? 0}`;
    case 'view_cart':
      return `${d.cart?.items?.length ?? 0} line(s), total ₹${d.cart?.total ?? 0}`;
    case 'preview_order':
      return `total ₹${d.total ?? 0}, ETA ${d.eta_minutes ?? '?'} min, high-value: ${d.requires_high_value_ack ? 'yes' : 'no'}`;
    case 'place_order':
    case 'track_order':
    case 'cancel_order':
      return `order ${d.order?.id ?? '?'} is ${d.order?.status ?? '?'}`;
    default:
      return 'ok';
  }
}

function cartSummaryFrom(cart: any): CartSummary | null {
  if (!cart || typeof cart !== 'object') return null;
  const items = Array.isArray(cart.items)
    ? cart.items.map((i: any) => ({ dish_id: i.dish_id, name: i.name, quantity: i.quantity, unit_price_paise: i.unit_price_paise }))
    : [];
  if (!items.length) return null;
  return {
    restaurant_id: cart.restaurant_id ?? null,
    restaurant_name: cart.restaurant_name ?? null,
    items,
    total_paise: cart.total_paise ?? 0,
    eta_minutes: cart.eta_minutes ?? null,
  };
}

function toCards(d: any): ResultCard[] {
  const list: ResultCard[] = [];
  for (const r of d.restaurants ?? []) {
    const dishes = (r.matching_dishes ?? []).map((x: any) => ({
      dish_id: x.id,
      name: x.name,
      price_paise: x.price_paise,
      price: x.price,
      veg_type: x.veg_type,
      spice_level: x.spice_level,
      rating: x.rating,
      prep_minutes: x.prep_minutes,
      allergens: x.allergens ?? [],
      jain_friendly: x.jain_friendly,
      eta_minutes: r.eta_minutes,
    }));
    if (!dishes.length) continue;
    list.push({
      restaurant_id: r.id,
      restaurant_name: r.name,
      cuisine: r.cuisine,
      city: r.city,
      rating: r.rating,
      open_now: r.open_now,
      open_hours: r.open_hours,
      eta_minutes: r.eta_minutes,
      dishes,
    });
  }
  return list;
}

function updateStateFromResult(ctx: TurnContext, name: string, res: ToolCallResult): void {
  if (!res.ok || !res.data) return;
  const s = ctx.state;
  const d = res.data;
  if (name === 'search_restaurants') {
    const cards = toCards(d);
    s.last_cards = cards;
    s.last_search = { query: typeof ctx.toolArgs.query === 'string' ? ctx.toolArgs.query : undefined };
    s.last_cards_query = typeof ctx.toolArgs.query === 'string' ? ctx.toolArgs.query : null;
    ctx.emit(
      cards.length
        ? { type: 'cards', cards, suggested_query: d.suggested_query ?? null, hidden: d.hidden_unsafe_dishes ?? 0, query: s.last_cards_query }
        : { type: 'cards', cards: [], suggested_query: d.suggested_query ?? null, hidden: d.hidden_unsafe_dishes ?? 0, query: s.last_cards_query },
    );
  } else if (name === 'view_cart') {
    s.cart_summary = cartSummaryFrom(d.cart);
    ctx.emit({ type: 'cart', cart: d.cart });
  } else if (name === 'add_to_cart') {
    s.pending_preview = null;
    s.awaiting_high_value = null;
    s.pending_clarification = null;
    s.last_cart_restaurant_id = d.cart?.restaurant_id ?? null;
    s.cart_summary = cartSummaryFrom(d.cart);
    ctx.emit({ type: 'cart', cart: d.cart });
  } else if (name === 'preview_order') {
    const rec: PreviewRecord = {
      confirmation_id: d.confirmation_id,
      restaurant_id: d.restaurant?.id ?? '',
      restaurant_name: d.restaurant?.name ?? '',
      items: (d.items ?? []).map((i: any) => ({
        dish_id: i.dish_id,
        name: i.name,
        quantity: i.quantity,
        unit_price_paise: i.unit_price_paise,
        line_total_paise: i.line_total_paise,
      })),
      total_paise: d.total_paise,
      eta_minutes: d.eta_minutes,
      requires_high_value_ack: !!d.requires_high_value_ack,
      warnings: d.warnings ?? [],
      delivery_address: d.delivery_address ?? '',
      turn: ctx.currentTurn,
      expires_at: d.expires_at,
    };
    s.pending_preview = rec;
    s.awaiting_high_value = null;
    s.pending_clarification = null;
    s.last_restaurant_id = rec.restaurant_id;
    ctx.previewCreatedThisTurn = true;
    ctx.emit({ type: 'preview', preview: rec });
  } else if (name === 'place_order') {
    s.pending_preview = null;
    s.awaiting_high_value = null;
    s.pending_clarification = null;
    s.last_order_id = d.order?.id ?? null;
    s.cart_summary = null;
    ctx.emit({ type: 'order', order: d.order });
  } else if (name === 'cancel_order' || name === 'track_order') {
    if (name === 'cancel_order') s.pending_cancel = null;
    s.last_order_id = d.order?.id ?? s.last_order_id;
    ctx.emit({ type: 'order', order: d.order });
  }
}

export function createTurnContext(opts: {
  state: GenieState;
  currentTurn: number;
  message: string;
  profile: GenieProfile;
  parsed: ParsedConstraints;
  session: McpSession;
  emit: (ev: AgentEvent) => void;
  contextLine?: string;
}): TurnContext {
  const ctx: TurnContext = {
    ...opts,
    traces: [],
    usage: emptyUsage(),
    previewCreatedThisTurn: false,
    placeAttempted: false,
    toolArgs: {},
    say(text: string) {
      if (text) ctx.emit({ type: 'text', delta: text });
    },
    reply(text: string) {
      if (text) ctx.emit({ type: 'text', delta: text });
    },
    async callTool(name: string, rawArgs: Record<string, unknown> = {}): Promise<ToolCallResult> {
      let args: Record<string, unknown> = { ...rawArgs };
      const started = Date.now();
      ctx.toolArgs = args;

      if (name === 'cancel_order') {
        // Cancel asks once: the user must have been asked in an earlier turn and answered with a clear yes.
        const pendingId = ctx.state.pending_cancel?.order_id ?? null;
        const requestedId = typeof args.order_id === 'string' ? args.order_id : pendingId ?? '';
        if (!pendingId || pendingId !== requestedId || !isClearYes(ctx.message)) {
          const error = {
            code: 'CONFIRMATION_INVALID',
            message: 'Cancel confirmation gate blocked cancel_order.',
            hint: 'Ask the user once: "Cancel order <id>?" and call cancel_order only after a clear yes.',
          };
          const trace: ToolTrace = { name, args, ok: false, blocked: true, errorCode: 'GATE_BLOCKED', summary: 'blocked: cancel needs a clear yes', duration_ms: Date.now() - started };
          ctx.traces.push(trace);
          ctx.emit({ type: 'tool', trace });
          return { ok: false, error };
        }
        args = { order_id: pendingId };
      }

      if (name === 'place_order') {
        ctx.placeAttempted = true;
        const requestedCid = typeof args.confirmation_id === 'string' && args.confirmation_id ? args.confirmation_id : ctx.state.pending_preview?.confirmation_id ?? '';
        const auth = authorizePlace(ctx.state, ctx.message, requestedCid, ctx.currentTurn);
        if (!auth.allow) {
          const hint =
            auth.reason === 'not_clear_yes'
              ? 'The user did not send a clear yes. Show the preview and ask for a clear yes first.'
              : auth.reason === 'preview_same_turn'
                ? 'A preview from this same turn cannot be confirmed. Show the preview and wait for the user reply in the next turn.'
                : auth.reason === 'high_value_not_acknowledged'
                  ? 'Above ₹2,000. Ask a separate question about the high total and wait for a second clear yes.'
                  : auth.reason === 'no_preview'
                    ? 'Call preview_order, show the preview and wait for a clear yes first.'
                    : 'This confirmation id does not match the preview that was shown. Use the confirmation_id from the pending preview.';
          const error = { code: 'CONFIRMATION_INVALID', message: `Confirmation gate blocked place_order (${auth.reason}).`, hint };
          const trace: ToolTrace = { name, args, ok: false, blocked: true, errorCode: 'GATE_BLOCKED', summary: `blocked: ${auth.reason}`, duration_ms: Date.now() - started };
          ctx.traces.push(trace);
          ctx.emit({ type: 'tool', trace });
          return { ok: false, error };
        }
        // code supplies the confirmation id and the high-value flag (only after the separate yes)
        args = {
          confirmation_id: ctx.state.pending_preview!.confirmation_id,
          ...(auth.acknowledgeHighValue ? { acknowledge_high_value: true } : {}),
        };
      } else if (CONSTRAINT_TOOLS.has(name)) {
        args = mergeToolConstraints(ctx.state, args);
      }

      if (name === 'add_to_cart' && ctx.previewCreatedThisTurn) {
        const error = { code: 'PREVIEW_LOCKED', message: 'A preview was already created this turn; the cart is locked until the next turn.', hint: 'Use the pending preview confirmation_id instead of changing the cart.' };
        const trace: ToolTrace = { name, args, ok: false, blocked: true, errorCode: 'GATE_BLOCKED', summary: 'blocked: preview already created this turn', duration_ms: Date.now() - started };
        ctx.traces.push(trace);
        ctx.emit({ type: 'tool', trace });
        return { ok: false, error };
      }

      let res = await ctx.session.callTool(name, args);
      if (name === 'place_order' && !res.ok && res.transient) {
        // Never retry place_order blindly: check order state first (an empty cart suggests it was placed).
        opts.state.pending_preview = null;
        opts.state.awaiting_high_value = null;
        const check = await ctx.session.callTool('view_cart', {});
        const cartEmpty = check.ok && (check.data?.cart?.items?.length ?? 0) === 0;
        res = {
          ok: false,
          error: {
            code: 'TRANSPORT_ERROR',
            message: res.error?.message ?? 'Place order failed in transit.',
            hint: cartEmpty
              ? 'The cart is empty, so the order may have been placed. Check recent orders before trying again.'
              : 'The order was not placed. Preview the order again before retrying.',
          },
        };
      }
      if (!res.ok && res.transient && RETRYABLE_TOOLS.has(name)) {
        // bounded retry for safe/read-only calls only; never retry place_order or add_to_cart
        for (const delay of [300, 900]) {
          await new Promise((r) => setTimeout(r, delay));
          res = await ctx.session.callTool(name, args);
          if (res.ok || !res.transient) break;
        }
      }

      const trace: ToolTrace = {
        name,
        args,
        ok: res.ok,
        errorCode: res.ok ? undefined : res.error?.code,
        summary: summarise(name, res),
        duration_ms: Date.now() - started,
      };
      ctx.traces.push(trace);
      ctx.emit({ type: 'tool', trace });
      updateStateFromResult(ctx, name, res);
      return res;
    },
  };
  return ctx;
}

export interface RunTurnInput {
  token: string;
  mcpUrl: string;
  profile: GenieProfile;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  state: unknown;
  message: string;
  provider: string;
  model?: string;
  emit: (ev: AgentEvent) => void;
  /** compact IST time-slot + weather context injected into the system prompt (Part 5) */
  contextLine?: string;
  /** Internal test seam: replace the external LLM call. The web route never sets this. */
  runLlm?: typeof runLlmTurn;
}

/**
 * Provider order (Part 1):
 * - Google Gemini is the primary/default when GOOGLE_GENERATIVE_AI_API_KEY is set:
 *   LLM_MODEL || gemini-2.5-flash -> gemini-2.5-flash-lite.
 * - Groq is used ONLY when LLM_PROVIDER=groq is set explicitly.
 * - LLM_PROVIDER=mock (or no usable key) goes straight to the deterministic planner.
 */
export function buildProviderChain(requestedRaw: string, modelOverride?: string): Array<{ provider: string; model?: string }> {
  const requested = (requestedRaw || 'mock').toLowerCase();
  if (requested === 'mock') return [{ provider: 'mock' }];
  if (requested === 'groq') {
    if (!process.env.GROQ_API_KEY) return [{ provider: 'mock' }];
    const rawPrimary = modelOverride || process.env.LLM_MODEL || 'openai/gpt-oss-120b';
    const primary = rawPrimary.toLowerCase().includes('gemini') ? 'openai/gpt-oss-120b' : rawPrimary;
    const chain: Array<{ provider: string; model?: string }> = [{ provider: 'groq', model: primary }];
    if (primary !== 'openai/gpt-oss-20b') chain.push({ provider: 'groq', model: 'openai/gpt-oss-20b' });
    return chain;
  }
  if (requested === 'openai' || requested === 'anthropic') {
    const key = requested === 'openai' ? process.env.OPENAI_API_KEY : process.env.ANTHROPIC_API_KEY;
    if (!key) return [{ provider: 'mock' }];
    return [{ provider: requested, model: modelOverride || process.env.LLM_MODEL || undefined }];
  }
  // Google Gemini is the default provider (also for unset or unknown LLM_PROVIDER).
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) return [{ provider: 'mock' }];
  const rawPrimary = modelOverride || process.env.LLM_MODEL || 'gemini-2.5-flash';
  const primary = rawPrimary.toLowerCase().includes('gemini') ? rawPrimary : 'gemini-2.5-flash';
  const chain: Array<{ provider: string; model?: string }> = [{ provider: 'google', model: primary }];
  const fallback = process.env.LLM_MODEL_FALLBACK || 'gemini-2.5-flash-lite';
  if (primary !== fallback) chain.push({ provider: 'google', model: fallback });
  return chain;
}

export interface RunTurnOutput {
  state: GenieState;
  assistantText: string;
  traces: ToolTrace[];
  usage: TurnUsage;
  /** diagnostics for evals: last provider error and limit type when a provider failed */
  lastError?: string | null;
  lastLimitType?: string | null;
  usedFallback?: boolean;
}

/**
 * One Genie turn. The code owns: constraint persistence, the confirmation gate (invariant 7),
 * the separate high-value question (invariant 6), step cap and bounded retries.
 */
export async function runTurn(input: RunTurnInput): Promise<RunTurnOutput> {
  const state = normaliseState(input.state);
  state.turn += 1;
  const currentTurn = state.turn;
  const traces: ToolTrace[] = [];
  let text = '';
  // every text event (from the planner or the LLM) goes through this wrapper so assistantText is complete
  const emit = (ev: AgentEvent) => {
    if (ev.type === 'text') text += ev.delta;
    input.emit(ev);
  };
  const emitText = (delta: string) => {
    if (!delta) return;
    emit({ type: 'text', delta });
  };
  const message = String(input.message ?? '').trim();
  const parsed = parseRequestConstraints(message);
  // A new independent request replaces the previous one-off constraints (an old "under 300"
  // must not hide every dish in the next request). Follow-ups only tighten.
  tightenStateConstraints(state, parsed, { replace: !isFollowUpMessage(message) && !(state.pending_preview && isClearYes(message)) });

  // ---- scope check (H4): greetings get one line, off-topic messages get the fixed reply and no tool call ----
  const scope = classifyScope(message);
  if (scope.kind === 'greeting') {
    emitText(GREETING_REPLY);
    emit({ type: 'state', state });
    emit({ type: 'done', message: text, state });
    return { state, assistantText: text, traces, usage: emptyUsage() };
  }
  if (scope.kind === 'thanks') {
    emitText(THANKS_REPLY);
    emit({ type: 'state', state });
    emit({ type: 'done', message: text, state });
    return { state, assistantText: text, traces, usage: emptyUsage() };
  }
  if (scope.kind === 'off_topic' && !state.pending_preview && !state.pending_cancel) {
    emitText(SCOPE_REPLY);
    emit({ type: 'state', state });
    emit({ type: 'done', message: text, state });
    return { state, assistantText: text, traces, usage: emptyUsage() };
  }

  // ---- cancel flow: asks once, then cancels only on a clear yes while PLACED or ACCEPTED ----
  if (state.pending_cancel) {
    if (isClearYes(message)) {
      const session = await openMcpSession(input.mcpUrl, input.token);
      const ctx = createTurnContext({ state, currentTurn, message, profile: input.profile, parsed, session, emit });
      const cancelId = state.pending_cancel.order_id;
      try {
        const res = await ctx.callTool('cancel_order', { order_id: cancelId });
        if (res.ok) {
          emitText(`Order cancelled. ${res.data.order?.restaurant_name ?? ''} order #${String(cancelId).slice(0, 8)} is CANCELLED.`.replace('  ', ' '));
        } else {
          emitText(`I could not cancel the order: ${res.error?.message ?? 'unknown error'} ${res.error?.hint ?? ''}`.trim());
        }
      } finally {
        await session.close();
      }
      traces.push(...ctx.traces);
      state.pending_cancel = null;
      emit({ type: 'state', state });
      emit({ type: 'done', message: text, state });
      return { state, assistantText: text, traces, usage: ctx.usage };
    }
    if (isClearNo(message)) {
      state.pending_cancel = null;
      emitText('Okay, I will keep the order.');
      emit({ type: 'state', state });
      emit({ type: 'done', message: text, state });
      return { state, assistantText: text, traces, usage: emptyUsage() };
    }
    state.pending_cancel = null;
  }

  // ---- invariant 6 pre-step: the separate high-value question ----
  const pv = state.pending_preview;
  if (pv && pv.requires_high_value_ack && pv.turn < currentTurn) {
    const awaiting = state.awaiting_high_value?.confirmation_id === pv.confirmation_id;
    if (!awaiting && isClearYes(message)) {
      // first yes: do NOT place yet. Ask a second, separate question and remember it.
      state.awaiting_high_value = { confirmation_id: pv.confirmation_id, total_paise: pv.total_paise };
      emitText(
        `This order totals ₹${pv.total_paise / 100}, which is above ₹2,000. Please confirm again, separately: should I place this order?`,
      );
      emit({ type: 'state', state });
      emit({ type: 'done', message: text, state });
      return { state, assistantText: text, traces, usage: emptyUsage() };
    }
    if (awaiting && !isClearYes(message)) {
      // their answer was not a yes: the separate-question round is over
      state.awaiting_high_value = null;
    }
  }

  // a clear "no" dismisses the pending preview (no order will be placed)
  if (pv && isClearNo(message)) {
    state.pending_preview = null;
    state.awaiting_high_value = null;
  }

  const session = await openMcpSession(input.mcpUrl, input.token);
  const ctx = createTurnContext({
    state,
    currentTurn,
    message,
    profile: input.profile,
    parsed,
    session,
    emit,
    contextLine: input.contextLine,
  });

  let lastError: string | null = null;
  let lastLimitType: string | null = null;
  let usedFallback = false;
  try {
    const requested = (input.provider || 'mock').toLowerCase();
    let succeeded = false;

    // 1) Deterministic fast path BEFORE any external LLM. These intents never need a model.
    if (requested !== 'mock' && isDeterministicFastPath(message, state)) {
      await runMockPlanner(ctx);
      succeeded = text.length > 0;
    }

    // 2) Provider chain: Google Gemini primary -> gemini-2.5-flash-lite -> deterministic mock fallback.
    // Groq is only used when LLM_PROVIDER=groq is set explicitly.
    const callLlm = input.runLlm ?? runLlmTurn;
    if (!succeeded) {
      const chain = buildProviderChain(requested, input.model);

      for (const step of chain) {
        const provider = step.provider;
        const demo = provider === 'mock';
        ctx.emit({ type: 'mode', provider: demo ? 'mock' : provider, model: step.model ?? null, demo });
        const tracesBefore = ctx.traces.length;
        const textBefore = text.length;
        if (provider === 'mock') {
          await runMockPlanner(ctx);
          succeeded = text.length > 0;
          break;
        }
        const result = await callLlm(ctx, {
          provider,
          model: step.model,
          history: input.history.slice(-MAX_LLM_HISTORY_MESSAGES),
          message,
          tracesRef: traces,
        });
        if (result.ok) {
          succeeded = true;
          break;
        }
        lastError = result.errorMessage ?? (result.rateLimited ? 'rate limited' : 'provider error');
        lastLimitType = result.limitType ?? (result.rateLimited ? 'unknown' : null);
        // Log provider, model, HTTP status and limit type (per minute or per day) for each failure.
        try {
          console.error(
            '[genie-llm-fail]',
            JSON.stringify({
              provider,
              model: step.model ?? null,
              status: result.status ?? null,
              rateLimited: result.rateLimited,
              limitType: result.limitType ?? (result.rateLimited ? 'unknown' : null),
              message: String(lastError).slice(0, 180),
            }),
          );
        } catch {
          /* logging must never break a turn */
        }
        // A provider that already streamed text must not be replayed on another provider.
        if (text.length > textBefore) break;
        // Never replay after a tool changed cart/order or place was attempted.
        if (hasStateChangingTrace(ctx.traces.slice(tracesBefore)) || ctx.placeAttempted || !result.retryable) break;
      }
    }

    // 2b) A tool already changed the cart but the model failed to write the reply.
    // Finish deterministically instead of showing an error after a real cart change.
    if (!succeeded && !text && hasStateChangingTrace(ctx.traces) && !ctx.placeAttempted) {
      const cart = state.cart_summary;
      if (cart && cart.items.length) {
        const lines = cart.items.map((i) => `${i.quantity} × ${i.name}`).join(', ');
        ctx.say(`Added ${lines} from ${cart.restaurant_name ?? 'the restaurant'}. `);
        if (!ctx.previewCreatedThisTurn) {
          const pv = await ctx.callTool('preview_order', {});
          if (pv.ok && pv.data) {
            const items = (pv.data.items ?? []).map((i: any) => `${i.quantity} × ${i.name} (₹${i.line_total_paise / 100})`).join(', ');
            ctx.say(
              `Here is your order preview from ${pv.data.restaurant?.name}: ${items}. Total: ₹${pv.data.total}. Delivery ETA: ${pv.data.eta_minutes} minutes. ${pv.data.requires_high_value_ack ? 'This total is above ₹2,000. Shall I place this order?' : 'Shall I place this order?'}`,
            );
          } else {
            ctx.say(`Total ₹${cart.total_paise / 100}.`);
          }
        } else {
          const p = state.pending_preview;
          ctx.say(
            p
              ? `Order preview total ₹${p.total_paise / 100}; ETA ${p.eta_minutes} minutes. Shall I place this order?`
              : `Total ₹${cart.total_paise / 100}.`,
          );
        }
        succeeded = text.length > 0;
      }
    }

    // 3) Graceful fallback when every external provider failed and nothing changed state yet.
    if (!succeeded && !text && !hasStateChangingTrace(ctx.traces) && !ctx.placeAttempted) {
      usedFallback = true;
      ctx.emit({ type: 'mode', provider: 'mock', model: null, demo: true, fallback: true });
      try {
        await runMockPlanner(ctx);
      } catch (e) {
        if (process.env.DEBUG_LLM === '1') console.error('[run-turn] fallback planner failed', e);
      }
      succeeded = text.length > 0;
    }

    // 4) At most ONE user-facing failure message, and only if the whole chain and fallback failed.
    if (!succeeded && !text) {
      ctx.say('I could not reach the assistant right now. Please retry in a moment, or use dish search and the buttons below.');
    }
    void lastError;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    emit({ type: 'error', message: msg });
    if (!text) emitText('Sorry, something went wrong on my side. Please try again.');
  } finally {
    await session.close();
  }

  if (!text) {
    // make sure the user always sees a reply
    emitText('I could not finish that request. Please try again.');
  }

  traces.push(...ctx.traces);
  emit({ type: 'usage', usage: ctx.usage, lastError, lastLimitType, usedFallback });
  emit({ type: 'state', state });
  emit({ type: 'done', message: text, state });
  return {
    state,
    assistantText: text,
    traces,
    usage: ctx.usage,
    lastError,
    lastLimitType,
    usedFallback,
  };
}
