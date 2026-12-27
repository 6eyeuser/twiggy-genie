export interface CreateGroupOrderResult {
  ok: boolean;
  code?: string;
  link?: string;
  error?: string;
}

/** Create a group order from a restaurant id (host must be logged in) and copy its share link. */
export async function createGroupOrder(restaurantId: string): Promise<CreateGroupOrderResult> {
  try {
    const res = await fetch('/api/group-orders', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ restaurant_id: restaurantId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.code) {
      return { ok: false, error: data?.error?.message || 'Could not start a group order.' };
    }
    const code = String(data.code);
    const link = typeof window !== 'undefined' ? `${window.location.origin}/group/${code}` : `/group/${code}`;
    try {
      await navigator.clipboard?.writeText(link);
    } catch {
      /* clipboard can be blocked; the link is shown on screen too */
    }
    return { ok: true, code, link };
  } catch {
    return { ok: false, error: 'Cannot reach the server.' };
  }
}
