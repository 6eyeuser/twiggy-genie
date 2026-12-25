export interface CartLine {
  dish_id: string;
  name: string;
  quantity: number;
  unit_price_paise: number;
  line_total_paise: number;
  veg_type?: string;
  allergens?: string[];
}

export interface Cart {
  cart_id: string | null;
  restaurant_id: string | null;
  restaurant_name: string | null;
  items: CartLine[];
  item_count: number;
  subtotal_paise: number;
  total_paise: number;
  total: number;
  eta_minutes: number | null;
  warnings: Array<{ code: string; message: string }>;
}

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
  turn: number;
  expires_at: string;
}

export interface Order {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
  placed_at: string;
  eta_minutes: number;
  eta_at: string;
  total_paise: number;
  total: number;
  delivery_address: string;
  items: CartLine[];
  events: Array<{ status: string; at: string }>;
  cancellable: boolean;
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

export interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  traces?: ToolTrace[];
  streaming?: boolean;
}

export const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'] as const;
export const DIETS = [
  { value: 'veg', label: 'Vegetarian' },
  { value: 'nonveg', label: 'Non-vegetarian' },
  { value: 'eggetarian', label: 'Eggetarian' },
  { value: 'jain', label: 'Jain' },
] as const;

export function rupees(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN')}`;
}

export const ORDER_STEPS: Array<Order['status']> = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

export function stepLabel(s: Order['status']): string {
  switch (s) {
    case 'PLACED':
      return 'Order placed';
    case 'ACCEPTED':
      return 'Restaurant accepted';
    case 'PREPARING':
      return 'Preparing your food';
    case 'OUT_FOR_DELIVERY':
      return 'Out for delivery';
    case 'DELIVERED':
      return 'Delivered';
    case 'CANCELLED':
      return 'Cancelled';
  }
}
