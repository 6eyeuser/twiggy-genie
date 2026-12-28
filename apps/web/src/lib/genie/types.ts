export interface PreviewRecord {
  confirmation_id: string;
  restaurant_id: string;
  restaurant_name: string;
  items: Array<{ dish_id: string; name: string; quantity: number; unit_price_paise: number; line_total_paise: number }>;
  total_paise: number;
  eta_minutes: number;
  requires_high_value_ack: boolean;
  warnings: Array<{ code: string; message: string }>;
  delivery_address: string;
  /** turn number in which the preview was produced (gate requires an EARLIER turn) */
  turn: number;
  expires_at: string;
}

export interface PendingHighValue {
  confirmation_id: string;
  total_paise: number;
}

export interface CartSummary {
  restaurant_id: string | null;
  restaurant_name: string | null;
  items: Array<{ dish_id: string; name: string; quantity: number; unit_price_paise: number }>;
  total_paise: number;
  eta_minutes: number | null;
}

export interface ResultCardDish {
  dish_id: string;
  name: string;
  price_paise: number;
  price: number;
  veg_type: string;
  spice_level: number;
  rating: number;
  prep_minutes: number;
  allergens: string[];
  jain_friendly?: boolean;
  eta_minutes: number;
}

export interface ResultCard {
  restaurant_id: string;
  restaurant_name: string;
  cuisine: string;
  city: string;
  rating: number;
  open_now: boolean;
  open_hours: string;
  eta_minutes: number;
  dishes: ResultCardDish[];
}

export interface GenieState {
  turn: number;
  constraints: {
    diet: string | null;
    exclude_allergens: string[];
    max_total: number | null;
  };
  pending_preview: PreviewRecord | null;
  awaiting_high_value: PendingHighValue | null;
  pending_cancel: { order_id: string; restaurant_name?: string } | null;
  pending_clarification: { question: string } | null;
  last_order_id: string | null;
  last_restaurant_id: string | null;
  last_cart_restaurant_id: string | null;
  cart_summary: CartSummary | null;
  /** cards shown by the latest search, used to resolve "add the second one" */
  last_cards: ResultCard[];
  /** query + filters of the latest search, for "Show more" */
  last_search: { query?: string; cuisine?: string; city?: string } | null;
  last_cards_query: string | null;
}

export function emptyState(): GenieState {
  return {
    turn: 0,
    constraints: { diet: null, exclude_allergens: [], max_total: null },
    pending_preview: null,
    awaiting_high_value: null,
    pending_cancel: null,
    pending_clarification: null,
    last_order_id: null,
    last_restaurant_id: null,
    last_cart_restaurant_id: null,
    cart_summary: null,
    last_cards: [],
    last_search: null,
    last_cards_query: null,
  };
}

export function normaliseState(raw: unknown): GenieState {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<GenieState>;
  const base = emptyState();
  const c = (s.constraints && typeof s.constraints === 'object' ? s.constraints : {}) as Partial<GenieState['constraints']>;
  return {
    ...base,
    ...s,
    constraints: {
      diet: typeof c.diet === 'string' ? c.diet : null,
      exclude_allergens: Array.isArray(c.exclude_allergens) ? c.exclude_allergens.map(String) : [],
      max_total: typeof c.max_total === 'number' && Number.isFinite(c.max_total) ? c.max_total : null,
    },
    pending_preview: s.pending_preview && typeof s.pending_preview === 'object' ? { ...s.pending_preview, turn: Number((s.pending_preview as any).turn ?? 0) } : null,
    awaiting_high_value: s.awaiting_high_value && typeof s.awaiting_high_value === 'object' ? s.awaiting_high_value : null,
    pending_cancel: s.pending_cancel && typeof s.pending_cancel === 'object' ? s.pending_cancel : null,
    cart_summary: s.cart_summary && typeof s.cart_summary === 'object' ? s.cart_summary : null,
    last_cards: Array.isArray(s.last_cards) ? s.last_cards : [],
    last_search: s.last_search && typeof s.last_search === 'object' ? s.last_search : null,
    last_cards_query: typeof s.last_cards_query === 'string' ? s.last_cards_query : null,
  };
}

export interface ToolTrace {
  name: string;
  args: Record<string, unknown>;
  ok: boolean;
  blocked?: boolean;
  errorCode?: string;
  summary?: string;
  duration_ms: number;
}

export type AgentEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool'; trace: ToolTrace }
  | { type: 'preview'; preview: PreviewRecord }
  | { type: 'cards'; cards: ResultCard[]; suggested_query?: string | null; hidden?: number; query?: string | null }
  | { type: 'cart'; cart: unknown }
  | { type: 'order'; order: unknown }
  | { type: 'state'; state: GenieState }
  | { type: 'mode'; provider: string; model?: string | null; demo: boolean; fallback?: boolean }
  | {
      type: 'usage';
      usage: { requests: number; input_tokens: number; output_tokens: number; reasoning_tokens: number; total_tokens: number };
      lastError?: string | null;
      lastLimitType?: string | null;
      usedFallback?: boolean;
    }
  | { type: 'error'; message: string }
  | { type: 'done'; message: string; state: GenieState };
