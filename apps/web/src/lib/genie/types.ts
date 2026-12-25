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

export interface GenieState {
  turn: number;
  constraints: {
    diet: string | null;
    exclude_allergens: string[];
    max_total: number | null;
  };
  pending_preview: PreviewRecord | null;
  awaiting_high_value: PendingHighValue | null;
  pending_clarification: { question: string } | null;
  last_order_id: string | null;
  last_restaurant_id: string | null;
  last_cart_restaurant_id: string | null;
  cart_summary: CartSummary | null;
}

export function emptyState(): GenieState {
  return {
    turn: 0,
    constraints: { diet: null, exclude_allergens: [], max_total: null },
    pending_preview: null,
    awaiting_high_value: null,
    pending_clarification: null,
    last_order_id: null,
    last_restaurant_id: null,
    last_cart_restaurant_id: null,
    cart_summary: null,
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
    cart_summary: s.cart_summary && typeof s.cart_summary === 'object' ? s.cart_summary : null,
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
  | { type: 'cart'; cart: unknown }
  | { type: 'order'; order: unknown }
  | { type: 'state'; state: GenieState }
  | { type: 'error'; message: string }
  | { type: 'done'; message: string; state: GenieState };
