export interface CartLine {
  dish_id: string;
  name: string;
  quantity: number;
  unit_price_paise: number;
  line_total_paise: number;
  veg_type: string;
  allergens: string[];
  prep_minutes: number;
}

export interface CartView {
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

export interface ApiErrorShape {
  code?: string;
  message?: string;
  hint?: string;
}

export async function fetchCart(): Promise<CartView | null> {
  const res = await fetch('/api/cart');
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  return data?.cart ?? null;
}

export async function addToCartApi(
  dish_id: string,
  quantity: number,
  mode: 'add' | 'set' = 'add',
): Promise<{ ok: boolean; cart?: CartView; error?: ApiErrorShape }> {
  try {
    const res = await fetch('/api/cart/items', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ dish_id, quantity, mode }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data?.error ?? { message: 'Could not update the cart.' } };
    return { ok: true, cart: data?.cart };
  } catch {
    return { ok: false, error: { message: 'Cannot reach the server. Try again.' } };
  }
}

/** Replace the current cart with a fresh dish from another restaurant. */
export async function replaceCartAndAdd(dish_id: string, quantity: number): Promise<{ ok: boolean; cart?: CartView; error?: ApiErrorShape }> {
  try {
    const del = await fetch('/api/cart', { method: 'DELETE' });
    if (!del.ok) return { ok: false, error: { message: 'Could not clear the old cart.' } };
  } catch {
    return { ok: false, error: { message: 'Cannot reach the server. Try again.' } };
  }
  return addToCartApi(dish_id, quantity, 'add');
}
