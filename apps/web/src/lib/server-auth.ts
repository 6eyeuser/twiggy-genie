import { getSessionToken, serverUrl } from './session';

export interface ServerUser {
  id: string;
  email: string;
  name: string;
}

export interface ServerMe {
  user: ServerUser;
  profile: {
    address: string;
    city: string;
    diet: string;
    allergens: string[];
    default_budget: number | null;
  };
}

/** Resolves the logged-in user on the server from the session cookie. Returns null when signed out. */
export async function getServerMe(): Promise<ServerMe | null> {
  const token = await getSessionToken();
  if (!token) return null;
  try {
    const res = await fetch(`${serverUrl()}/api/me`, {
      headers: { authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as ServerMe;
  } catch {
    return null;
  }
}

/** Small helper for the server cart count shown in the header. */
export async function getServerCartCount(): Promise<number> {
  const token = await getSessionToken();
  if (!token) return 0;
  try {
    const res = await fetch(`${serverUrl()}/api/cart`, {
      headers: { authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (!res.ok) return 0;
    const data = (await res.json()) as any;
    return Number(data?.cart?.item_count ?? 0) || 0;
  } catch {
    return 0;
  }
}
