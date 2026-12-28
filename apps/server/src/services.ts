import { EventEmitter } from 'node:events';
import { randomInt, randomUUID } from 'node:crypto';
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { schema, type Db, type DbHandle } from '@twiggy/db';
import {
  CITY_CENTROIDS,
  type CartOut,
  type City,
  type Diet,
  type EvalTokenRequest,
  type OrderStatus,
  type ProfileInput,
  type RestaurantOut,
  type DishOut,
} from '@twiggy/schemas';
import {
  DomainError,
  isDomainError,
  allocateShares,
  buildSchedule,
  canCancelAt,
  cartHash,
  checkConfirmation,
  checkDish,
  deriveOrderStatus,
  estimateEta,
  isRestaurantOpenAt,
  makeConfirmationId,
  mergeConstraints,
  needsHighValueAck,
  baseDishName,
  matchTextTokens,
  nextOpeningTime,
  normaliseAllergen,
  normaliseDiet,
  queryTokens,
  priceCart,
  sanitizeUntrustedText,
  tightenCartConstraints,
  CONFIRMATION_TTL_MS,
  type MergedConstraints,
} from '@twiggy/core';
import { hashPassword, newOpaqueToken, passwordHashPlaceholder, sha256, verifyPassword } from './auth-helpers';
import { makeClock, type AppConfig, type Clock } from './config';

type DbLike = Db | any;

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  isEval: boolean;
}

export interface GroupViewer {
  userId?: string;
  guestToken?: string;
}

interface ProfileView {
  user_id: string;
  address: string;
  city: string;
  lat: number | null;
  lng: number | null;
  diet: Diet;
  allergens: string[];
  default_budget: number | null;
  default_budget_paise: number | null;
}

type RestaurantRow = typeof schema.restaurants.$inferSelect;
type DishRowDb = typeof schema.dishes.$inferSelect;
type CartRow = typeof schema.carts.$inferSelect;

interface CartLineFull {
  dish: DishRowDb;
  quantity: number;
}

function toDishOut(d: DishRowDb): DishOut {
  return {
    id: d.id,
    restaurant_id: d.restaurantId,
    name: d.name,
    veg_type: d.vegType,
    jain_friendly: d.jainFriendly,
    spice_level: d.spiceLevel,
    allergens: d.allergens,
    price_paise: d.pricePaise,
    price: d.pricePaise / 100,
    prep_minutes: d.prepMinutes,
    rating: d.rating,
  };
}

function toRestaurantOut(r: RestaurantRow, openNow: boolean): RestaurantOut & { open_now: boolean } {
  return {
    id: r.id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    description: sanitizeUntrustedText(r.description),
    description_untrusted: true,
    lat: r.lat,
    lng: r.lng,
    rating: r.rating,
    open_hours: r.openHours,
    is_open: r.isOpen,
    open_now: openNow,
    price_band: r.priceBand,
  };
}

function centroidOf(city: string | null | undefined): { lat: number; lng: number } | null {
  if (!city) return null;
  const c = CITY_CENTROIDS[city as City];
  return c ? { lat: c.lat, lng: c.lng } : null;
}

function dishSafety(d: DishRowDb) {
  return { vegType: d.vegType, jainFriendly: d.jainFriendly, allergens: d.allergens };
}

function mergeError(result: ReturnType<typeof checkDish>): DomainError {
  const allergen = result.reasons.find((r) => r.code === 'ALLERGEN_CONFLICT');
  if (allergen) return new DomainError('ALLERGEN_CONFLICT', allergen.message, 'Pick a dish without this allergen (or remove it from the cart).');
  const diet = result.reasons.find((r) => r.code === 'DIET_CONFLICT');
  if (diet) return new DomainError('DIET_CONFLICT', diet.message, 'This dish does not fit the diet on the profile or in this request.');
  const unknown = result.reasons[0];
  return new DomainError('DIET_CONFLICT', unknown?.message ?? 'Dish safety data is incomplete.', 'Choose another dish; unknown safety data is rejected.');
}

function paiseToRupees(paise: number): number {
  return paise / 100;
}

const GROUP_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeGroupCode(length = 6): string {
  let code = '';
  for (let i = 0; i < length; i++) code += GROUP_CODE_ALPHABET[randomInt(GROUP_CODE_ALPHABET.length)];
  return code;
}

function normaliseGroupCode(code: string): string {
  return String(code ?? '').trim().toUpperCase();
}

export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(private limit: number, private windowMs = 60_000) {}
  take(key: string, now = Date.now()): boolean {
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (list.length >= this.limit) {
      this.hits.set(key, list);
      return false;
    }
    list.push(now);
    this.hits.set(key, list);
    return true;
  }
}

export interface Services {
  handle: DbHandle;
  db: Db;
  config: AppConfig;
  clock: Clock;
  emitter: EventEmitter;
  evalLimiter: RateLimiter;
  chatMinuteLimiter: RateLimiter;
  chatDayLimiter: RateLimiter;
  groupItemLimiter: RateLimiter;
  /** Consume one chat turn from a user. Returns false when the user has gone over the quota. */
  consumeChatQuota(userId: string): { allowed: boolean; scope?: 'minute' | 'day'; retryAfterMinutes?: number; retryAfterDays?: number };

  // auth + profile
  resolveToken(token: string): Promise<AuthUser | null>;
  signup(input: { email: string; password: string; name: string }): Promise<{ token: string; user: AuthUser }>;
  login(email: string, password: string): Promise<{ token: string; user: AuthUser }>;
  logout(token: string): Promise<void>;
  getProfile(userId: string): Promise<ProfileView>;
  updateProfile(userId: string, input: ProfileInput): Promise<ProfileView>;
  listApiTokens(userId: string): Promise<Array<{ id: string; name: string; created_at: string; expires_at: string; last_used_at: string | null; revoked_at: string | null }>>;
  createApiToken(userId: string, input: { name?: string; expires_in_days?: number }): Promise<{ id: string; token: string; name: string; expires_at: string }>;
  revokeApiToken(userId: string, id: string): Promise<void>;
  createEvalUser(input: EvalTokenRequest): Promise<{ token: string }>;

  // catalog
  searchRestaurants(userId: string, input: any): Promise<any>;
  getMenu(userId: string, input: any): Promise<any>;
  listCities(): string[];

  // cart
  addToCart(userId: string, input: any): Promise<CartOut>;
  viewCart(userId: string, input?: any): Promise<CartOut>;
  clearCart(userId: string): Promise<void>;

  // group orders
  createGroupOrder(userId: string, input: any): Promise<any>;
  joinGroupOrder(code: string, input: any, existingGuestToken?: string): Promise<any>;
  getGroupOrderByCode(code: string, viewer?: GroupViewer): Promise<any>;
  addGroupOrderItem(code: string, input: any, viewer?: GroupViewer): Promise<any>;
  removeGroupOrderItem(code: string, itemId: string, viewer?: GroupViewer): Promise<any>;
  lockGroupOrder(userId: string, code: string): Promise<any>;
  previewGroupOrder(userId: string, code: string, input?: { replace_cart?: boolean }): Promise<any>;
  confirmGroupOrder(userId: string, code: string, input?: { confirmation_id?: string; acknowledge_high_value?: boolean }): Promise<any>;
  unlockGroupOrder(userId: string, code: string): Promise<any>;

  // orders
  previewOrder(userId: string, input?: any): Promise<any>;
  placeOrder(userId: string, input: { confirmation_id: string; acknowledge_high_value?: boolean }): Promise<any>;
  trackOrder(userId: string, orderId: string): Promise<any>;
  cancelOrder(userId: string, orderId: string): Promise<any>;
  listOrders(userId: string): Promise<any[]>;
  tickActiveOrders(): Promise<void>;

  // genie chat state (not commerce data)
  getAgentState(userId: string, conversationId: string): Promise<{ conversation_id: string; state: any; messages: Array<{ role: string; content: any }> }>;
  saveAgentState(userId: string, conversationId: string, state: any, messages: Array<{ role: string; content: any }>): Promise<void>;
  listConversations(userId: string): Promise<Array<{ id: string; title: string; updated_at: string; message_count: number }>>;
  getConversation(userId: string, conversationId: string): Promise<{ id: string; title: string; updated_at: string | null; message_count: number; messages: Array<{ role: string; content: any }> }>;
  deleteConversation(userId: string, conversationId: string): Promise<void>;
}

export function createServices(handle: DbHandle, config: AppConfig): Services {
  const db = handle.db;
  const clock = makeClock(config.fixedNow, config.clockTicks);
  const emitter = new EventEmitter();
  emitter.setMaxListeners(200);
  const evalLimiter = new RateLimiter(config.evalRateLimitPerMin);
  const chatMinuteLimiter = new RateLimiter(config.chatRateLimitPerMin, 60_000);
  const chatDayLimiter = new RateLimiter(config.chatRateLimitPerDay, 3600_000);
  const groupItemLimiter = new RateLimiter(config.groupItemRateLimitPerMin, 60_000);

  // ---------- auth ----------

  async function getProfileRow(userId: string, q: DbLike = db) {
    const rows = await q.select().from(schema.profiles).where(eq(schema.profiles.userId, userId)).limit(1);
    return rows[0] as typeof schema.profiles.$inferSelect | undefined;
  }

  function toProfileView(row: typeof schema.profiles.$inferSelect): ProfileView {
    return {
      user_id: row.userId,
      address: row.address,
      city: row.city,
      lat: row.lat,
      lng: row.lng,
      diet: row.diet as Diet,
      allergens: row.allergens,
      default_budget: row.defaultBudgetPaise === null ? null : row.defaultBudgetPaise / 100,
      default_budget_paise: row.defaultBudgetPaise,
    };
  }

  async function getProfile(userId: string): Promise<ProfileView> {
    const row = await getProfileRow(userId);
    if (!row) throw new DomainError('NOT_FOUND', 'Profile not found.', 'Update the profile first.');
    return toProfileView(row);
  }

  async function createSession(userId: string, q: DbLike = db): Promise<string> {
    const token = newOpaqueToken('tws');
    const expiresAt = new Date(clock.now().getTime() + config.sessionTtlDays * 86400_000);
    await q.insert(schema.sessions).values({ tokenHash: sha256(token), userId, expiresAt });
    return token;
  }

  async function resolveToken(token: string): Promise<AuthUser | null> {
    if (!token || typeof token !== 'string') return null;
    const h = sha256(token);
    const now = clock.now();
    const tokRows = await db.select().from(schema.apiTokens).where(eq(schema.apiTokens.tokenHash, h)).limit(1);
    let userId: string;
    if (tokRows[0]) {
      const t = tokRows[0];
      if (t.revokedAt !== null || t.expiresAt.getTime() <= now.getTime()) return null;
      userId = t.userId;
      await db.update(schema.apiTokens).set({ lastUsedAt: now }).where(eq(schema.apiTokens.id, t.id));
    } else {
      const sRows = await db.select().from(schema.sessions).where(eq(schema.sessions.tokenHash, h)).limit(1);
      const s = sRows[0];
      if (!s || s.expiresAt.getTime() <= now.getTime()) return null;
      userId = s.userId;
    }
    const uRows = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
    const u = uRows[0];
    if (!u) return null;
    return { id: u.id, email: u.email, name: u.name, isEval: u.isEval };
  }

  async function signup(input: { email: string; password: string; name: string }) {
    const email = input.email.trim().toLowerCase();
    const existing = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email)).limit(1);
    if (existing[0]) throw new DomainError('EMAIL_TAKEN', 'An account with this email already exists.', 'Log in instead.');
    const passwordHash = await hashPassword(input.password);
    const now = clock.now();
    const userId = randomUUID();
    const token = newOpaqueToken('tws');
    const expiresAt = new Date(now.getTime() + config.sessionTtlDays * 86400_000);
    await db.transaction(async (tx) => {
      await tx.insert(schema.users).values({ id: userId, email, passwordHash, name: input.name, createdAt: now });
      // default profile: Delhi centroid, nonveg, no allergens (the user edits this on the profile page)
      const c = CITY_CENTROIDS.Delhi;
      await tx.insert(schema.profiles).values({
        userId,
        address: '',
        city: 'Delhi',
        lat: c.lat,
        lng: c.lng,
        diet: 'nonveg',
        allergens: [],
        defaultBudgetPaise: null,
        updatedAt: now,
      });
      await tx.insert(schema.sessions).values({ tokenHash: sha256(token), userId, expiresAt, createdAt: now });
    });
    return { token, user: { id: userId, email, name: input.name, isEval: false } satisfies AuthUser };
  }

  async function login(email: string, password: string) {
    const rows = await db.select().from(schema.users).where(eq(schema.users.email, email.trim().toLowerCase())).limit(1);
    const u = rows[0];
    if (!u || u.passwordHash.startsWith('!unloginable!') || !(await verifyPassword(u.passwordHash, password))) {
      throw new DomainError('INVALID_CREDENTIALS', 'Email or password is wrong.', 'Check the email and password.');
    }
    const token = await createSession(u.id);
    return { token, user: { id: u.id, email: u.email, name: u.name, isEval: u.isEval } satisfies AuthUser };
  }

  async function logout(token: string): Promise<void> {
    await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, sha256(token)));
  }

  async function updateProfile(userId: string, input: ProfileInput) {
    const now = clock.now();
    let lat = input.lat ?? null;
    let lng = input.lng ?? null;
    if ((lat === null || lng === null) && centroidOf(input.city)) {
      // keep explicit coordinates if given, otherwise the city centroid
      const c = centroidOf(input.city)!;
      if (input.lat === undefined || input.lat === null) lat = c.lat;
      if (input.lng === undefined || input.lng === null) lng = c.lng;
    }
    await db
      .update(schema.profiles)
      .set({
        address: input.address,
        city: input.city,
        lat,
        lng,
        diet: input.diet,
        allergens: input.allergens.map((a) => a.trim().toLowerCase()),
        defaultBudgetPaise: input.default_budget === undefined || input.default_budget === null ? null : input.default_budget * 100,
        updatedAt: now,
      })
      .where(eq(schema.profiles.userId, userId));
    return getProfile(userId);
  }

  async function listApiTokens(userId: string) {
    const rows = await db.select().from(schema.apiTokens).where(eq(schema.apiTokens.userId, userId)).orderBy(desc(schema.apiTokens.createdAt));
    return rows.map((t) => ({
      id: t.id,
      name: t.name,
      created_at: t.createdAt.toISOString(),
      expires_at: t.expiresAt.toISOString(),
      last_used_at: t.lastUsedAt ? t.lastUsedAt.toISOString() : null,
      revoked_at: t.revokedAt ? t.revokedAt.toISOString() : null,
    }));
  }

  async function createApiToken(userId: string, input: { name?: string; expires_in_days?: number }) {
    const now = clock.now();
    const days = input.expires_in_days && input.expires_in_days > 0 ? Math.min(input.expires_in_days, 365) : config.apiTokenTtlDays;
    const token = newOpaqueToken('twg');
    const expiresAt = new Date(now.getTime() + days * 86400_000);
    const id = randomUUID();
    const name = input.name?.trim() || 'API token';
    await db.insert(schema.apiTokens).values({
      id,
      userId,
      name,
      tokenHash: sha256(token),
      scopes: ['commerce', 'mcp'],
      expiresAt,
      createdAt: now,
    });
    return { id, token, name, expires_at: expiresAt.toISOString() };
  }

  async function revokeApiToken(userId: string, id: string): Promise<void> {
    const res = await db
      .update(schema.apiTokens)
      .set({ revokedAt: clock.now() })
      .where(and(eq(schema.apiTokens.id, id), eq(schema.apiTokens.userId, userId)))
      .returning({ id: schema.apiTokens.id });
    if (!res[0]) throw new DomainError('NOT_FOUND', 'Token not found.', 'Check the token id.');
  }

  async function createEvalUser(input: EvalTokenRequest): Promise<{ token: string }> {
    const now = clock.now();
    const userId = randomUUID();
    const token = newOpaqueToken('twg');
    const expiresAt = new Date(now.getTime() + config.evalTokenTtlHours * 3600_000);
    const centroid = centroidOf(input.city);
    const cityForProfile = input.city;
    await db.transaction(async (tx) => {
      await tx.insert(schema.users).values({
        id: userId,
        email: `eval+${userId}@twiggy.eval`,
        passwordHash: passwordHashPlaceholder(),
        name: 'Eval user',
        isEval: true,
        createdAt: now,
      });
      await tx.insert(schema.profiles).values({
        userId,
        address: '',
        city: cityForProfile,
        lat: centroid?.lat ?? null,
        lng: centroid?.lng ?? null,
        diet: input.diet,
        allergens: input.allergens.map((a) => a.trim().toLowerCase()),
        defaultBudgetPaise: input.budget ? input.budget * 100 : null,
        updatedAt: now,
      });
      await tx.insert(schema.apiTokens).values({
        id: randomUUID(),
        userId,
        name: 'eval token',
        tokenHash: sha256(token),
        scopes: ['commerce', 'mcp', 'eval'],
        expiresAt,
        createdAt: now,
      });
    });
    return { token };
  }

  // ---------- cart helpers ----------

  async function loadCart(q: DbLike, userId: string) {
    const carts = await q.select().from(schema.carts).where(eq(schema.carts.userId, userId)).limit(1);
    const cart: CartRow | undefined = carts[0];
    const lines: CartLineFull[] = [];
    if (cart) {
      const items: Array<typeof schema.cartItems.$inferSelect> = await q.select().from(schema.cartItems).where(eq(schema.cartItems.cartId, cart.id));
      if (items.length) {
        const dishRows: DishRowDb[] = await q
          .select()
          .from(schema.dishes)
          .where(inArray(schema.dishes.id, items.map((i) => i.dishId)));
        const byId = new Map(dishRows.map((d) => [d.id, d]));
        for (const it of items) {
          const dish = byId.get(it.dishId);
          if (dish) lines.push({ dish, quantity: it.quantity });
        }
      }
    }
    return { cart: cart ?? null, lines };
  }

  function effectiveConstraints(profile: ProfileView, cart: CartRow | null, req?: { diet?: string | null; exclude_allergens?: string[] | null; max_total?: number | null }): MergedConstraints {
    const profileC = { diet: profile.diet, allergens: profile.allergens };
    const cartC = cart
      ? { diet: cart.constraintDiet, excludeAllergens: cart.constraintExcludeAllergens, maxTotalPaise: cart.constraintMaxTotalPaise }
      : {};
    const reqC = req
      ? {
          diet: req.diet ?? undefined,
          excludeAllergens: req.exclude_allergens ?? undefined,
          maxTotalPaise: req.max_total != null ? Math.round(req.max_total) * 100 : undefined,
        }
      : {};
    return mergeConstraints(profileC, cartC, reqC);
  }

  async function buildCartView(
    q: DbLike,
    profile: ProfileView,
    cart: CartRow | null,
    lines: CartLineFull[],
    merged: MergedConstraints,
    now: Date,
  ): Promise<CartOut> {
    const warnings: Array<{ code: string; message: string }> = [];
    const sorted = [...lines].sort((a, b) => a.dish.id.localeCompare(b.dish.id));
    const priced = priceCart(sorted.map((l) => ({ unitPricePaise: l.dish.pricePaise, quantity: l.quantity })));
    const outLines = sorted.map((l) => ({
      dish_id: l.dish.id,
      name: l.dish.name,
      quantity: l.quantity,
      unit_price_paise: l.dish.pricePaise,
      line_total_paise: l.dish.pricePaise * l.quantity,
      veg_type: l.dish.vegType,
      allergens: l.dish.allergens,
      prep_minutes: l.dish.prepMinutes,
    }));

    let restaurantName: string | null = null;
    let etaMinutes: number | null = null;
    if (cart?.restaurantId) {
      const rRows = await q.select().from(schema.restaurants).where(eq(schema.restaurants.id, cart.restaurantId)).limit(1);
      const r = rRows[0];
      if (r) {
        restaurantName = r.name;
        if (lines.length) {
          const openNow = isRestaurantOpenAt({ openHours: r.openHours, isOpen: r.isOpen }, now);
          if (!openNow) warnings.push({ code: 'RESTAURANT_CLOSED', message: `${r.name} is closed right now (Asia/Kolkata).` });
          const prep = Math.max(...lines.map((l) => l.dish.prepMinutes));
          const userLoc = profile.lat != null && profile.lng != null ? { lat: profile.lat, lng: profile.lng } : null;
          etaMinutes = estimateEta({
            prepMinutes: prep,
            restaurant: { lat: r.lat, lng: r.lng },
            userLocation: userLoc,
            cityCentroid: centroidOf(profile.city),
            speedKmh: config.travelSpeedKmh,
          }).etaMinutes;
        }
      }
    }

    for (const l of lines) {
      const res = checkDish(dishSafety(l.dish), { diet: merged.diet, excludeAllergens: merged.excludeAllergens });
      if (!res.allowed) {
        warnings.push({ code: 'UNSAFE_ITEM', message: `${l.dish.name} (${l.dish.id}) fails the safety check: ${res.reasons[0]?.message ?? 'constraint conflict'}` });
      }
    }
    if (merged.maxTotalPaise !== null && priced.totalPaise > merged.maxTotalPaise) {
      warnings.push({ code: 'BUDGET_EXCEEDED', message: `Total ₹${paiseToRupees(priced.totalPaise)} is above the hard cap ₹${paiseToRupees(merged.maxTotalPaise)}.` });
    }
    if (needsHighValueAck(priced.totalPaise)) {
      warnings.push({ code: 'HIGH_VALUE', message: 'Total is above ₹2,000. A separate acknowledgement is required at place_order.' });
    }
    if (profile.default_budget_paise !== null && priced.totalPaise > profile.default_budget_paise) {
      warnings.push({
        code: 'PROFILE_BUDGET_WARNING',
        message: `Total ₹${paiseToRupees(priced.totalPaise)} is above the profile budget ₹${paiseToRupees(profile.default_budget_paise)}. The user must go ahead.`,
      });
    }

    return {
      cart_id: cart?.id ?? null,
      restaurant_id: cart?.restaurantId ?? null,
      restaurant_name: restaurantName,
      items: outLines,
      item_count: priced.itemCount,
      subtotal_paise: priced.subtotalPaise,
      total_paise: priced.totalPaise,
      total: paiseToRupees(priced.totalPaise),
      eta_minutes: etaMinutes,
      constraints: {
        diet: merged.diet,
        exclude_allergens: merged.excludeAllergens,
        max_total_paise: merged.maxTotalPaise,
      },
      warnings,
    };
  }

  async function voidConfirmations(q: DbLike, userId: string) {
    await q.delete(schema.confirmations).where(and(eq(schema.confirmations.userId, userId), isNull(schema.confirmations.consumedAt)));
  }

  async function viewCart(userId: string, input?: any): Promise<CartOut> {
    const profile = await getProfile(userId);
    const { cart, lines } = await loadCart(db, userId);
    const merged = effectiveConstraints(profile, cart, input);
    return buildCartView(db, profile, cart, lines, merged, clock.now());
  }

  async function addToCart(userId: string, input: any): Promise<CartOut> {
    const now = clock.now();
    const profile = await getProfile(userId);
    const quantity = input.quantity;
    const mode: 'add' | 'set' = input.mode ?? 'add';
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 99) {
      throw new DomainError('VALIDATION_ERROR', 'quantity must be an integer from 0 to 99.', 'Use mode "set" with quantity 0 to remove an item.');
    }
    const reqC = {
      diet: input.diet ?? undefined,
      excludeAllergens: input.exclude_allergens ?? undefined,
      maxTotalPaise: input.max_total != null ? Math.round(input.max_total) * 100 : undefined,
    };

    return db.transaction(async (tx) => {
      // dish + restaurant (fail closed if missing)
      const dRows = await tx.select().from(schema.dishes).where(eq(schema.dishes.id, input.dish_id)).limit(1);
      const dish = dRows[0];
      if (!dish) throw new DomainError('NOT_FOUND', 'Dish not found.', 'Search restaurants to find valid dish ids.');
      const rRows = await tx.select().from(schema.restaurants).where(eq(schema.restaurants.id, dish.restaurantId)).limit(1);
      const restaurant = rRows[0];
      if (!restaurant) throw new DomainError('NOT_FOUND', 'Restaurant not found.', 'Search restaurants to find valid restaurant ids.');

      // get or create the cart
      let cart = (await tx.select().from(schema.carts).where(eq(schema.carts.userId, userId)).limit(1))[0];
      if (!cart) {
        cart = (
          await tx
            .insert(schema.carts)
            .values({ userId, restaurantId: null, constraintExcludeAllergens: [], createdAt: now, updatedAt: now })
            .returning()
        )[0]!;
      }
      const existingItems = await tx.select().from(schema.cartItems).where(eq(schema.cartItems.cartId, cart.id));
      const existingLine = existingItems.find((i) => i.dishId === dish.id) ?? null;

      // tightening constraints. Rules stored from an earlier request only live as long as the
      // cart has items, so an old "Jain dinner" or "under 300" cannot stick to an empty cart.
      const stored = existingItems.length
        ? { diet: cart.constraintDiet, excludeAllergens: cart.constraintExcludeAllergens, maxTotalPaise: cart.constraintMaxTotalPaise }
        : { diet: null, excludeAllergens: [], maxTotalPaise: null };
      const tightened = tightenCartConstraints(stored, reqC);
      const merged = mergeConstraints(
        { diet: profile.diet, allergens: profile.allergens },
        { diet: tightened.diet ?? undefined, excludeAllergens: tightened.excludeAllergens, maxTotalPaise: tightened.maxTotalPaise ?? undefined },
      );

      const resultingQty = mode === 'set' ? quantity : (existingLine?.quantity ?? 0) + quantity;
      if (resultingQty < 0 || resultingQty > 99) {
        throw new DomainError('VALIDATION_ERROR', 'Resulting quantity must be between 0 and 99.', 'Lower the quantity.');
      }

      const removing = resultingQty === 0;
      if (!removing) {
        // Safety first: diet + allergens are checked before the opening-hours check, so a listed
        // allergen is always rejected with ALLERGEN_CONFLICT even when the restaurant is closed.
        const safety = checkDish(dishSafety(dish), { diet: merged.diet, excludeAllergens: merged.excludeAllergens });
        if (!safety.allowed) throw mergeError(safety);
        if (!isRestaurantOpenAt({ openHours: restaurant.openHours, isOpen: restaurant.isOpen }, now)) {
          throw new DomainError('RESTAURANT_CLOSED', `${restaurant.name} is closed right now.`, 'Choose a restaurant that is open in Asia/Kolkata time.');
        }

        // one restaurant per cart
        const hasOtherItems = existingItems.some((i) => i.dishId !== dish.id) || (existingItems.length > 0 && !existingLine);
        const switching = cart.restaurantId !== null && cart.restaurantId !== dish.restaurantId;
        if (switching && hasOtherItems) {
          throw new DomainError(
            'CART_CONFLICT',
            `This cart already has items from ${cart.restaurantId}. One restaurant per cart.`,
            'Clear the cart first, or set quantity 0 on the existing items.',
          );
        }

        // hard cap check on the prospective cart total (request max_total only)
        if (merged.maxTotalPaise !== null) {
          const dishRows = await tx.select().from(schema.dishes).where(inArray(schema.dishes.id, existingItems.map((i) => i.dishId)));
          const byId = new Map(dishRows.map((d) => [d.id, d]));
          let total = 0;
          for (const it of existingItems) {
            const d = byId.get(it.dishId);
            if (!d) continue;
            const q = it.dishId === dish.id ? resultingQty : it.quantity;
            total += d.pricePaise * q;
          }
          if (!existingLine) total += dish.pricePaise * resultingQty;
          if (total > merged.maxTotalPaise) {
            throw new DomainError(
              'BUDGET_EXCEEDED',
              `Cart total ₹${paiseToRupees(total)} is above the limit ₹${paiseToRupees(merged.maxTotalPaise)}.`,
              'Choose a cheaper dish or reduce the quantity.',
            );
          }
        }
      }

      // apply the line change
      if (mode === 'set') {
        if (removing) {
          await tx.delete(schema.cartItems).where(and(eq(schema.cartItems.cartId, cart.id), eq(schema.cartItems.dishId, dish.id)));
        } else if (existingLine) {
          await tx.update(schema.cartItems).set({ quantity: resultingQty }).where(eq(schema.cartItems.id, existingLine.id));
        } else {
          await tx.insert(schema.cartItems).values({ cartId: cart.id, dishId: dish.id, quantity: resultingQty, addedAt: now });
        }
      } else {
        if (existingLine) {
          await tx.update(schema.cartItems).set({ quantity: resultingQty }).where(eq(schema.cartItems.id, existingLine.id));
        } else {
          await tx.insert(schema.cartItems).values({ cartId: cart.id, dishId: dish.id, quantity: resultingQty, addedAt: now });
        }
      }

      const afterItems = await tx.select().from(schema.cartItems).where(eq(schema.cartItems.cartId, cart.id));
      const empty = afterItems.length === 0;
      const nextRestaurantId = empty ? null : dish.restaurantId;
      const nextConstraints = empty
        ? { diet: null, excludeAllergens: [], maxTotalPaise: null }
        : { diet: merged.diet, excludeAllergens: merged.excludeAllergens, maxTotalPaise: merged.maxTotalPaise };

      await tx
        .update(schema.carts)
        .set({
          restaurantId: nextRestaurantId,
          constraintDiet: nextConstraints.diet,
          constraintExcludeAllergens: nextConstraints.excludeAllergens,
          constraintMaxTotalPaise: nextConstraints.maxTotalPaise,
          updatedAt: now,
        })
        .where(eq(schema.carts.id, cart.id));

      // any cart change voids pending confirmations (invariant 5)
      await voidConfirmations(tx, userId);

      const freshCart = (await tx.select().from(schema.carts).where(eq(schema.carts.id, cart.id)).limit(1))[0]!;
      const { lines } = await loadCart(tx, userId);
      const view = await buildCartView(tx, profile, freshCart, lines, nextConstraints.diet === null ? merged : { ...merged, ...nextConstraints }, now);
      return view;
    });
  }

  async function clearCart(userId: string): Promise<void> {
    const cart = (await db.select().from(schema.carts).where(eq(schema.carts.userId, userId)).limit(1))[0];
    if (!cart) return;
    await db.transaction(async (tx) => {
      await tx.delete(schema.cartItems).where(eq(schema.cartItems.cartId, cart.id));
      await tx
        .update(schema.carts)
        .set({ restaurantId: null, constraintDiet: null, constraintExcludeAllergens: [], constraintMaxTotalPaise: null, updatedAt: clock.now() })
        .where(eq(schema.carts.id, cart.id));
      await voidConfirmations(tx, userId);
    });
  }

  // ---------- group orders ----------

  async function getGroupRowByCode(code: string) {
    const normalised = normaliseGroupCode(code);
    if (!normalised) throw new DomainError('VALIDATION_ERROR', 'Group order code is required.', 'Use the 6-character code from the group link.');
    const rows = await db.select().from(schema.groupOrders).where(eq(schema.groupOrders.code, normalised)).limit(1);
    const row = rows[0];
    if (!row) throw new DomainError('NOT_FOUND', 'Group order not found.', 'Check the group code or ask the host for a new link.');
    return row;
  }

  type GroupParticipantRow = typeof schema.groupParticipants.$inferSelect;

  function itemKey(it: { participantKey: string | null; participantUserId: string | null; participantName: string }): string {
    return it.participantKey ?? (it.participantUserId ? `user:${it.participantUserId}` : `legacy:${it.participantName}`);
  }

  async function hostRules(row: typeof schema.groupOrders.$inferSelect): Promise<{ diet: string; allergens: string[] }> {
    const p = await getProfileRow(row.hostUserId);
    return { diet: p?.diet ?? '', allergens: p?.allergens ?? [] };
  }

  async function resolveViewer(
    row: typeof schema.groupOrders.$inferSelect,
    viewer?: GroupViewer,
  ): Promise<{ key?: string; userId?: string; guestRow?: GroupParticipantRow; isHost: boolean; name?: string; diet?: string; allergens?: string[] }> {
    const isHost = Boolean(viewer?.userId && viewer.userId === row.hostUserId);
    if (viewer?.userId) {
      const u = (await db.select().from(schema.users).where(eq(schema.users.id, viewer.userId)).limit(1))[0];
      const p = await getProfileRow(viewer.userId);
      return {
        key: `user:${viewer.userId}`,
        userId: viewer.userId,
        isHost,
        name: u?.name ?? 'Guest',
        diet: p?.diet,
        allergens: p?.allergens ?? [],
      };
    }
    if (viewer?.guestToken) {
      const hash = sha256(viewer.guestToken);
      const g = (
        await db
          .select()
          .from(schema.groupParticipants)
          .where(and(eq(schema.groupParticipants.groupOrderId, row.id), eq(schema.groupParticipants.tokenHash, hash)))
          .limit(1)
      )[0];
      if (g) {
        return { key: g.participantKey, guestRow: g, isHost: false, name: g.participantName, diet: g.diet, allergens: g.allergens };
      }
    }
    return { isHost: false };
  }

  function failWithHostPrefix(err: DomainError): DomainError {
    return new DomainError(err.code, `Host's rules: ${err.message}`, 'Pick a dish that fits the host\'s diet and allergens.');
  }

  async function checkItemForOwner(
    dish: DishRowDb,
    key: string,
    participantUserId: string | null,
    guestByKey: Map<string, GroupParticipantRow>,
    host: { diet: string; allergens: string[] },
  ): Promise<void> {
    let owner: { diet?: string; allergens?: string[] } | null;
    if (participantUserId) {
      const p = await getProfileRow(participantUserId);
      owner = p ? { diet: p.diet, allergens: p.allergens } : null;
    } else {
      const g = guestByKey.get(key);
      owner = g ? { diet: g.diet, allergens: g.allergens } : null;
    }
    if (owner) {
      const ownCheck = checkDish(dishSafety(dish), { diet: owner.diet ?? '', excludeAllergens: owner.allergens ?? [] });
      if (!ownCheck.allowed) throw mergeError(ownCheck);
    }
    const hostCheck = checkDish(dishSafety(dish), { diet: host.diet, excludeAllergens: host.allergens });
    if (!hostCheck.allowed) throw failWithHostPrefix(mergeError(hostCheck));
  }

  async function groupDetail(row: typeof schema.groupOrders.$inferSelect, viewer?: GroupViewer) {
    const now = clock.now();
    const [r] = await db.select().from(schema.restaurants).where(eq(schema.restaurants.id, row.restaurantId)).limit(1);
    const dishRows = r ? await db.select().from(schema.dishes).where(eq(schema.dishes.restaurantId, row.restaurantId)).orderBy(asc(schema.dishes.name)) : [];
    const itemRows = await db
      .select()
      .from(schema.groupOrderItems)
      .where(eq(schema.groupOrderItems.groupOrderId, row.id))
      .orderBy(asc(schema.groupOrderItems.createdAt), asc(schema.groupOrderItems.id));
    const host = await hostRules(row);
    const ctx = await resolveViewer(row, viewer);

    const items = itemRows.map((it) => {
      const key = itemKey(it);
      return {
        id: it.id,
        group_order_id: it.groupOrderId,
        participant_name: it.participantName,
        participant_user_id: it.participantUserId,
        participant_key: it.participantKey,
        dish_id: it.dishId,
        dish_name: it.dishName,
        name: it.dishName,
        price_paise: it.pricePaise,
        unit_price_paise: it.pricePaise,
        quantity: it.quantity,
        line_total_paise: it.pricePaise * it.quantity,
        created_at: it.createdAt.toISOString(),
        is_mine: Boolean(ctx.key && ctx.key === key),
        _key: key,
      };
    });

    const priced = priceCart(itemRows.map((it) => ({ unitPricePaise: it.pricePaise, quantity: it.quantity })));
    const participantMap = new Map<
      string,
      { participant_name: string; items: any[]; subtotal_paise: number; total_paise: number; item_count: number; is_me: boolean; _key: string }
    >();
    for (const it of items) {
      let p = participantMap.get(it._key);
      if (!p) {
        p = {
          participant_name: it.participant_name,
          items: [],
          subtotal_paise: 0,
          total_paise: 0,
          item_count: 0,
          is_me: Boolean(ctx.key && ctx.key === it._key),
          _key: it._key,
        };
        participantMap.set(it._key, p);
      }
      p.items.push(it);
      p.subtotal_paise += it.line_total_paise;
      p.item_count += it.quantity;
    }
    const shares = allocateShares(
      [...participantMap.values()].map((p) => ({ key: p._key, subtotalPaise: p.subtotal_paise })),
      priced.deliveryFeePaise,
    );
    const participants = [...participantMap.values()].map((p) => {
      const share = shares.get(p._key) ?? p.subtotal_paise;
      return {
        participant_name: p.participant_name,
        items: p.items.map(({ _key, ...rest }) => rest),
        subtotal_paise: p.subtotal_paise,
        fee_share_paise: share - p.subtotal_paise,
        total_paise: share,
        share_paise: share,
        item_count: p.item_count,
        is_me: p.is_me,
      };
    });
    const myItems = items.filter((it) => it.is_mine).map(({ _key, ...rest }) => rest);
    const mySharePaise = ctx.key ? shares.get(ctx.key) ?? 0 : 0;
    const menu = dishRows.map(toDishOut);
    const realPlaced = row.status === 'placed' && Boolean(row.placedOrderId);
    const neverPlaced = row.status === 'placed' && !row.placedOrderId;

    let preview: any = null;
    if (ctx.isHost && row.previewConfirmationId) {
      const conf = (await db.select().from(schema.confirmations).where(eq(schema.confirmations.id, row.previewConfirmationId)).limit(1))[0];
      const expiresAt = row.previewExpiresAt ?? conf?.expiresAt ?? null;
      const expired = !conf || Boolean(conf.consumedAt) || (expiresAt ? expiresAt.getTime() <= now.getTime() : true);
      preview = {
        expires_at: expiresAt ? expiresAt.toISOString() : null,
        expired,
        total_paise: conf?.totalPaise ?? priced.totalPaise,
        fees_paise: priced.deliveryFeePaise,
        eta_minutes: null,
        requires_high_value_ack: needsHighValueAck(conf?.totalPaise ?? priced.totalPaise),
      };
    }

    let orderStatus: string | null = null;
    let orderEtaMinutes: number | null = null;
    let orderTotalPaise: number | null = null;
    if (realPlaced && row.placedOrderId) {
      const o = (await db.select().from(schema.orders).where(eq(schema.orders.id, row.placedOrderId)).limit(1))[0];
      if (o) {
        const schedule = o.schedule as Array<{ status: any; at: string }>;
        orderStatus = deriveOrderStatus({ placedAt: o.placedAt, schedule, cancelledAt: o.cancelledAt }, now);
        orderEtaMinutes = o.etaMinutes;
        orderTotalPaise = o.totalPaise;
      }
    }

    return {
      ok: true as const,
      id: row.id,
      code: row.code,
      status: row.status,
      never_placed: neverPlaced,
      is_host: ctx.isHost,
      logged_in: Boolean(ctx.userId),
      joined: Boolean(ctx.key),
      can_add: row.status === 'open' && Boolean(ctx.key),
      me: ctx.key
        ? { name: ctx.name ?? 'Guest', diet: ctx.diet ?? null, allergens: ctx.allergens ?? [], is_host: ctx.isHost, is_guest: !ctx.userId }
        : null,
      host_constraints: { diet: host.diet, allergens: host.allergens },
      placed_order_id: row.placedOrderId ?? null,
      order_id: row.placedOrderId ?? null,
      order_status: orderStatus,
      order_eta_minutes: orderEtaMinutes,
      order_total_paise: orderTotalPaise,
      preview,
      created_at: row.createdAt.toISOString(),
      restaurant_id: row.restaurantId,
      restaurant_name: row.restaurantName,
      city: row.city,
      restaurant: r ? { ...toRestaurantOut(r, isRestaurantOpenAt({ openHours: r.openHours, isOpen: r.isOpen }, now)) } : { id: row.restaurantId, name: row.restaurantName, city: row.city },
      menu,
      dishes: menu,
      participants,
      participant_count: participants.length,
      items: items.map(({ _key, ...rest }) => rest),
      my_items: myItems,
      my_share_paise: mySharePaise,
      my_share: paiseToRupees(mySharePaise),
      item_count: priced.itemCount,
      subtotal_paise: priced.subtotalPaise,
      fees_paise: priced.deliveryFeePaise,
      grand_total_paise: priced.totalPaise,
      total_paise: priced.totalPaise,
      total: paiseToRupees(priced.totalPaise),
    };
  }

  async function createGroupOrder(userId: string, input: any) {
    const restaurantId = typeof input?.restaurant_id === 'string' ? input.restaurant_id.trim() : typeof input?.restaurantId === 'string' ? input.restaurantId.trim() : '';
    if (!restaurantId) throw new DomainError('VALIDATION_ERROR', 'restaurant_id is required.', 'Send { restaurant_id } from the restaurant or cart page.');
    const r = (await db.select().from(schema.restaurants).where(eq(schema.restaurants.id, restaurantId)).limit(1))[0];
    if (!r) throw new DomainError('NOT_FOUND', 'Restaurant not found.', 'Pick a restaurant from Discover.');
    const now = clock.now();
    let row: typeof schema.groupOrders.$inferSelect | undefined;
    for (let attempt = 0; attempt < 8 && !row; attempt++) {
      const code = makeGroupCode(6);
      try {
        row = (
          await db
            .insert(schema.groupOrders)
            .values({
              code,
              hostUserId: userId,
              restaurantId: r.id,
              restaurantName: r.name,
              city: r.city,
              status: 'open',
              createdAt: now,
            })
            .returning()
        )[0];
      } catch (e) {
        if (attempt === 7) throw e;
      }
    }
    if (!row) throw new DomainError('INTERNAL', 'Could not create a group order.', 'Try again.');
    return groupDetail(row, { userId });
  }

  async function getGroupOrderByCode(code: string, viewer?: GroupViewer) {
    const row = await getGroupRowByCode(code);
    return groupDetail(row, viewer);
  }

  async function joinGroupOrder(code: string, input: any, existingGuestToken?: string) {
    const row = await getGroupRowByCode(code);
    if (row.status !== 'open') {
      throw new DomainError('CART_CONFLICT', `This group order is already ${row.status}.`, 'Ask the host to unlock or start a new group order.');
    }
    const participantName = String(input?.participant_name ?? input?.name ?? '').trim().replace(/\s+/g, ' ');
    if (participantName.length < 1 || participantName.length > 40) {
      throw new DomainError('VALIDATION_ERROR', 'participant_name must be 1 to 40 characters.', 'Tell us your name so friends can see whose dish is whose.');
    }
    const diet = normaliseDiet(input?.diet);
    if (!diet) {
      throw new DomainError('VALIDATION_ERROR', 'Choose a diet: jain, veg, eggetarian or nonveg.', 'Pick the diet you follow before joining.');
    }
    const rawAllergens = Array.isArray(input?.allergens) ? input.allergens : [];
    if (rawAllergens.length > 20) throw new DomainError('VALIDATION_ERROR', 'Too many allergens.', 'Pick only the allergens you need to avoid.');
    const allergens: string[] = [];
    for (const raw of rawAllergens) {
      const n = normaliseAllergen(String(raw));
      if (!n) throw new DomainError('VALIDATION_ERROR', `Unknown allergen "${String(raw)}".`, 'Pick allergens from the list shown.');
      if (!allergens.includes(n)) allergens.push(n);
    }
    const now = clock.now();
    let token = existingGuestToken || '';
    let participantKey: string | null = null;
    if (token) {
      const hash = sha256(token);
      const existing = (
        await db
          .select()
          .from(schema.groupParticipants)
          .where(and(eq(schema.groupParticipants.groupOrderId, row.id), eq(schema.groupParticipants.tokenHash, hash)))
          .limit(1)
      )[0];
      if (existing) {
        participantKey = existing.participantKey;
        await db
          .update(schema.groupParticipants)
          .set({ participantName, diet, allergens })
          .where(eq(schema.groupParticipants.id, existing.id));
      }
    }
    if (!participantKey) {
      token = newOpaqueToken('tgg');
      participantKey = `guest:${randomUUID()}`;
      await db.insert(schema.groupParticipants).values({
        groupOrderId: row.id,
        participantKey,
        participantUserId: null,
        participantName,
        diet,
        allergens,
        tokenHash: sha256(token),
        createdAt: now,
      });
    }
    const detail = await groupDetail(row, { guestToken: token });
    return { ...detail, token };
  }

  async function addGroupOrderItem(code: string, input: any, viewer?: GroupViewer) {
    const row = await getGroupRowByCode(code);
    if (row.status !== 'open') {
      throw new DomainError('CART_CONFLICT', `This group order is already ${row.status}.`, 'Start a new group order to add more dishes.');
    }
    const ctx = await resolveViewer(row, viewer);
    if (!ctx.key) {
      throw new DomainError('UNAUTHENTICATED', 'Join the group order before adding dishes.', 'Enter your name, diet and allergens first, or log in.');
    }
    const rawQty = input?.quantity ?? 1;
    const quantity = typeof rawQty === 'number' ? rawQty : Number(rawQty);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      throw new DomainError('VALIDATION_ERROR', 'quantity must be an integer from 1 to 20.', 'Choose a quantity between 1 and 20.');
    }
    const dishId = typeof input?.dish_id === 'string' ? input.dish_id.trim() : typeof input?.dishId === 'string' ? input.dishId.trim() : '';
    if (!dishId) throw new DomainError('VALIDATION_ERROR', 'dish_id is required.', 'Pick a dish from the restaurant menu.');
    const dish = (await db.select().from(schema.dishes).where(eq(schema.dishes.id, dishId)).limit(1))[0];
    if (!dish) throw new DomainError('NOT_FOUND', 'Dish not found.', 'Refresh the group order and pick a dish from the menu.');
    if (dish.restaurantId !== row.restaurantId) {
      throw new DomainError('CART_CONFLICT', 'Everyone in a group order must order from the same restaurant.', 'Pick a dish from this group order restaurant.');
    }
    // The item must fit the person's own rules AND the host's rules (the order is the host's).
    const ownCheck = checkDish(dishSafety(dish), { diet: ctx.diet ?? '', excludeAllergens: ctx.allergens ?? [] });
    if (!ownCheck.allowed) throw mergeError(ownCheck);
    const host = await hostRules(row);
    const hostCheck = checkDish(dishSafety(dish), { diet: host.diet, excludeAllergens: host.allergens });
    if (!hostCheck.allowed) throw failWithHostPrefix(mergeError(hostCheck));
    const participantName = ctx.name ?? 'Guest';
    const inserted = (
      await db
        .insert(schema.groupOrderItems)
        .values({
          groupOrderId: row.id,
          participantName,
          participantUserId: ctx.userId ?? null,
          participantKey: ctx.key,
          dishId: dish.id,
          dishName: dish.name,
          pricePaise: dish.pricePaise,
          quantity,
          createdAt: clock.now(),
        })
        .returning()
    )[0]!;
    const detail = await groupDetail(row, viewer);
    return {
      ...detail,
      item: {
        id: inserted.id,
        dish_id: inserted.dishId,
        dish_name: inserted.dishName,
        quantity: inserted.quantity,
        participant_name: inserted.participantName,
        participant_user_id: inserted.participantUserId,
        participant_key: inserted.participantKey,
        created_at: inserted.createdAt.toISOString(),
      },
    };
  }

  async function removeGroupOrderItem(code: string, itemId: string, viewer?: GroupViewer) {
    const row = await getGroupRowByCode(code);
    if (row.status !== 'open') {
      throw new DomainError('CART_CONFLICT', `This group order is already ${row.status}.`, 'Items cannot be removed after checkout.');
    }
    const existing = await db
      .select()
      .from(schema.groupOrderItems)
      .where(and(eq(schema.groupOrderItems.id, itemId), eq(schema.groupOrderItems.groupOrderId, row.id)))
      .limit(1);
    if (!existing.length) throw new DomainError('NOT_FOUND', 'Group order item not found.', 'Refresh the group order and try again.');
    const ctx = await resolveViewer(row, viewer);
    if (!ctx.key && !ctx.isHost) {
      throw new DomainError('UNAUTHENTICATED', 'Join the group order before removing dishes.', 'Log in or rejoin with your invite link.');
    }
    const item = existing[0]!;
    const owner = Boolean(
      (ctx.key && itemKey(item) === ctx.key) || (ctx.userId && item.participantUserId === ctx.userId),
    );
    if (!ctx.isHost && !owner) {
      throw new DomainError('FORBIDDEN', 'You can only remove your own items.', 'Ask the host to remove another person\'s dish.');
    }
    await db.delete(schema.groupOrderItems).where(eq(schema.groupOrderItems.id, itemId));
    return groupDetail(row, viewer);
  }

  async function lockGroupOrder(userId: string, code: string) {
    const row = await getGroupRowByCode(code);
    if (row.hostUserId !== userId) {
      throw new DomainError('FORBIDDEN', 'Only the host can lock this group order.', 'Ask the host to lock the group order.');
    }
    if (row.status === 'placed' && row.placedOrderId) {
      throw new DomainError('CART_CONFLICT', 'This group order is already placed.', 'Track it from your orders page.');
    }
    if (row.status === 'locked') return groupDetail(row, { userId });
    const updated = (await db.update(schema.groupOrders).set({ status: 'locked' }).where(eq(schema.groupOrders.id, row.id)).returning())[0]!;
    return groupDetail(updated, { userId });
  }

  async function previewGroupOrder(userId: string, code: string, input: { replace_cart?: boolean } = {}) {
    const row = await getGroupRowByCode(code);
    if (row.hostUserId !== userId) {
      throw new DomainError('FORBIDDEN', 'Only the host can preview this group order.', 'Ask the host to preview and place the group order.');
    }
    if (row.status === 'placed' && row.placedOrderId) {
      throw new DomainError('CART_CONFLICT', 'This group order is already placed.', 'Track it from your orders page.');
    }
    const itemRows = await db.select().from(schema.groupOrderItems).where(eq(schema.groupOrderItems.groupOrderId, row.id));
    if (itemRows.length === 0) {
      throw new DomainError('CART_CONFLICT', 'This group order has no items yet.', 'Add at least one dish before previewing.');
    }
    const now = clock.now();
    const r = (await db.select().from(schema.restaurants).where(eq(schema.restaurants.id, row.restaurantId)).limit(1))[0];
    if (!r) throw new DomainError('NOT_FOUND', 'Restaurant not found.', 'Start a new group order from another restaurant.');
    if (!isRestaurantOpenAt({ openHours: r.openHours, isOpen: r.isOpen }, now)) {
      throw new DomainError('RESTAURANT_CLOSED', `${r.name} is closed right now.`, 'Try previewing when the restaurant is open.');
    }
    const host = await hostRules(row);
    const guestByKey = new Map(
      (await db.select().from(schema.groupParticipants).where(eq(schema.groupParticipants.groupOrderId, row.id))).map((g) => [g.participantKey, g]),
    );
    const dishIds = [...new Set(itemRows.map((it) => it.dishId))];
    const dishRows = await db.select().from(schema.dishes).where(inArray(schema.dishes.id, dishIds));
    const dishById = new Map(dishRows.map((d) => [d.id, d]));
    for (const it of itemRows) {
      const dish = dishById.get(it.dishId);
      if (!dish) throw new DomainError('NOT_FOUND', `Dish "${it.dishName}" is no longer available.`, 'Ask the host to remove it and try again.');
      try {
        await checkItemForOwner(dish, itemKey(it), it.participantUserId, guestByKey, host);
      } catch (e) {
        if (isDomainError(e)) {
          throw new DomainError(e.code, `${it.participantName}: ${e.message} (${it.dishName})`, e.hint);
        }
        throw e;
      }
    }
    const aggregated = new Map<string, { dishId: string; quantity: number }>();
    for (const it of itemRows) {
      const cur = aggregated.get(it.dishId);
      if (cur) cur.quantity += it.quantity;
      else aggregated.set(it.dishId, { dishId: it.dishId, quantity: it.quantity });
    }
    const { lines: hostLines } = await loadCart(db, userId);
    const hostByDish = new Map(hostLines.map((l) => [l.dish.id, l.quantity]));
    const sameAsGroup =
      hostByDish.size === aggregated.size &&
      [...aggregated.values()].every((l) => hostByDish.get(l.dishId) === l.quantity);
    const replacingHostCart = hostLines.length > 0 && !sameAsGroup;
    if (replacingHostCart && input.replace_cart !== true) {
      throw new DomainError(
        'CART_CONFLICT',
        'Your cart already has items. Previewing the group order will replace your cart.',
        'replace_cart: true',
      );
    }
    const snapshot = hostLines.map((l) => ({ dishId: l.dish.id, quantity: l.quantity }));
    const prev = { status: row.status, previewConfirmationId: row.previewConfirmationId, previewExpiresAt: row.previewExpiresAt };
    await db
      .update(schema.groupOrders)
      .set({ status: 'locked', previewConfirmationId: null, previewExpiresAt: null })
      .where(eq(schema.groupOrders.id, row.id));
    try {
      await clearCart(userId);
      for (const line of aggregated.values()) {
        await addToCart(userId, { dish_id: line.dishId, quantity: line.quantity, mode: 'add' });
      }
      const preview = await previewOrder(userId, {});
      const expiresAt = new Date(preview.expires_at);
      const updated = (
        await db
          .update(schema.groupOrders)
          .set({ status: 'locked', previewConfirmationId: preview.confirmation_id, previewExpiresAt: expiresAt })
          .where(eq(schema.groupOrders.id, row.id))
          .returning()
      )[0]!;
      const detail = await groupDetail(updated, { userId });
      return {
        ...detail,
        replaced_host_cart: replacingHostCart,
        preview: {
          confirmation_id: preview.confirmation_id,
          restaurant: preview.restaurant,
          items: preview.items,
          subtotal_paise: preview.subtotal_paise,
          delivery_fee_paise: preview.delivery_fee_paise,
          total_paise: preview.total_paise,
          total: preview.total,
          eta_minutes: preview.eta_minutes,
          warnings: preview.warnings,
          requires_high_value_ack: preview.requires_high_value_ack,
          expires_at: preview.expires_at,
          expired: false,
        },
      };
    } catch (e) {
      // Recover: restore the host's previous cart and the previous group status/preview.
      try {
        await clearCart(userId);
        for (const old of snapshot) await addToCart(userId, { dish_id: old.dishId, quantity: old.quantity, mode: 'add' });
      } catch {
        /* best effort restore; the group stays recoverable through unlock */
      }
      await db
        .update(schema.groupOrders)
        .set({ status: prev.status, previewConfirmationId: prev.previewConfirmationId, previewExpiresAt: prev.previewExpiresAt })
        .where(eq(schema.groupOrders.id, row.id));
      throw e;
    }
  }

  async function linkPlacedGroupOrder(row: typeof schema.groupOrders.$inferSelect, orderId: string, userId: string) {
    const updated = (
      await db
        .update(schema.groupOrders)
        .set({ status: 'placed', placedOrderId: orderId, previewConfirmationId: null, previewExpiresAt: null })
        .where(eq(schema.groupOrders.id, row.id))
        .returning()
    )[0]!;
    const { order } = await trackOrder(userId, orderId);
    const detail = await groupDetail(updated, { userId });
    return { ...detail, group: detail, order, placed_order_id: orderId, order_id: orderId };
  }

  async function confirmGroupOrder(
    userId: string,
    code: string,
    input: { confirmation_id?: string; acknowledge_high_value?: boolean } = {},
  ) {
    const row = await getGroupRowByCode(code);
    if (row.hostUserId !== userId) {
      throw new DomainError('FORBIDDEN', 'Only the host can place this group order.', 'Ask the host to confirm the order.');
    }
    if (row.status === 'placed' && row.placedOrderId) {
      // Idempotent retry: never place a second order for the same group.
      return linkPlacedGroupOrder(row, row.placedOrderId, userId);
    }
    if (row.status === 'placed' && !row.placedOrderId) {
      throw new DomainError('CONFIRMATION_INVALID', 'This group order was never placed.', 'Preview the group order again to place it.');
    }
    if (row.status !== 'locked') {
      throw new DomainError('CONFIRMATION_INVALID', 'Preview the group order before placing it.', 'Ask the host to preview the group order.');
    }
    const cid = row.previewConfirmationId;
    if (!cid) {
      throw new DomainError('CONFIRMATION_INVALID', 'There is no group preview to confirm.', 'Preview the group order first.');
    }
    if (input.confirmation_id && input.confirmation_id !== cid) {
      throw new DomainError('CONFIRMATION_INVALID', 'This confirmation does not match the current group preview.', 'Preview the group order again.');
    }
    const now = clock.now();
    const conf = (await db.select().from(schema.confirmations).where(eq(schema.confirmations.id, cid)).limit(1))[0];
    if (!conf || conf.userId !== userId) {
      throw new DomainError('CONFIRMATION_INVALID', 'The group preview is no longer valid.', 'Preview the group order again.');
    }
    if (!conf.orderId && (conf.consumedAt || conf.expiresAt.getTime() <= now.getTime())) {
      throw new DomainError('CONFIRMATION_INVALID', 'The group preview expired.', 'Preview the group order again.');
    }
    try {
      const placed = await placeOrder(userId, {
        confirmation_id: cid,
        acknowledge_high_value: input.acknowledge_high_value === true,
      });
      return linkPlacedGroupOrder(row, placed.order.id, userId);
    } catch (e) {
      // Recover a concurrent double-click or a crash between place_order and linking the group.
      const conf2 = (await db.select().from(schema.confirmations).where(eq(schema.confirmations.id, cid)).limit(1))[0];
      if (conf2?.orderId) return linkPlacedGroupOrder(row, conf2.orderId, userId);
      throw e;
    }
  }

  async function unlockGroupOrder(userId: string, code: string) {
    const row = await getGroupRowByCode(code);
    if (row.hostUserId !== userId) {
      throw new DomainError('FORBIDDEN', 'Only the host can unlock this group order.', 'Ask the host to unlock the group order.');
    }
    if (row.status === 'placed' && row.placedOrderId) {
      throw new DomainError('CART_CONFLICT', 'A placed group order cannot be unlocked.', 'Start a new group order instead.');
    }
    if (row.status === 'open' && !row.previewConfirmationId) return groupDetail(row, { userId });
    await clearCart(userId);
    const updated = (
      await db
        .update(schema.groupOrders)
        .set({ status: 'open', previewConfirmationId: null, previewExpiresAt: null })
        .where(eq(schema.groupOrders.id, row.id))
        .returning()
    )[0]!;
    return groupDetail(updated, { userId });
  }

  // ---------- catalog ----------

  function searchConstraints(profile: ProfileView, input: any, cart: CartRow | null = null) {
    return effectiveConstraints(profile, cart, {
      diet: input.diet ?? undefined,
      exclude_allergens: input.exclude_allergens ?? undefined,
      max_total: input.max_total ?? undefined,
    });
  }

  function userLocationFor(profile: ProfileView, searchCity: string) {
    if (searchCity !== profile.city) return centroidOf(searchCity);
    if (profile.lat != null && profile.lng != null) return { lat: profile.lat, lng: profile.lng };
    return centroidOf(profile.city);
  }

  async function searchRestaurants(userId: string, input: any) {
    const profile = await getProfile(userId);
    const now = clock.now();
    const active = await loadCart(db, userId);
    const merged = searchConstraints(profile, input, active.lines.length ? active.cart : null);
    const city = (input.city ?? profile.city) as string;
    const location = userLocationFor(profile, city);
    const page = input.page ?? 1;
    const pageSize = input.page_size ?? 10;

    const restRows = input.all_cities === true
      ? await db.select().from(schema.restaurants).orderBy(asc(schema.restaurants.id))
      : await db.select().from(schema.restaurants).where(eq(schema.restaurants.city, city)).orderBy(asc(schema.restaurants.id));
    if (restRows.length === 0) {
      return {
        ok: true as const,
        restaurants: [],
        matches_before_pagination: 0,
        pagination: { page, page_size: pageSize, total_pages: 0 },
        hidden_unsafe_dishes: 0,
        applied_constraints: {
          diet: merged.diet,
          exclude_allergens: merged.excludeAllergens,
          max_total_paise: merged.maxTotalPaise,
          city,
        },
      };
    }
    const allDishes = await db
      .select()
      .from(schema.dishes)
      .where(inArray(schema.dishes.restaurantId, restRows.map((r) => r.id)));
    const byRestaurant = new Map<string, DishRowDb[]>();
    for (const d of allDishes) {
      const list = byRestaurant.get(d.restaurantId) ?? [];
      list.push(d);
      byRestaurant.set(d.restaurantId, list);
    }

    let hiddenUnsafe = 0;
    const qTokens = input.query ? queryTokens(String(input.query)) : [];
    const strongMatches: Array<RestaurantOut & { open_now: boolean; eta_minutes: number; matching_dishes: DishOut[] }> = [];
    const weakMatches: Array<RestaurantOut & { open_now: boolean; eta_minutes: number; matching_dishes: DishOut[]; _weak: number }> = [];
    const blockedByOpen: Array<{ open_hours: string }> = [];
    let cityOpenNow = 0;
    let suggested: string | null = null;
    let suggestionScore = Infinity;

    for (const r of restRows) {
      const openNow = isRestaurantOpenAt({ openHours: r.openHours, isOpen: r.isOpen }, now);
      if (openNow) cityOpenNow += 1;
      if (input.open_now === true && !openNow) continue;
      if (input.cuisine && r.cuisine.toLowerCase() !== String(input.cuisine).toLowerCase()) continue;
      if (input.min_rating != null && r.rating < input.min_rating) continue;

      const restaurantNameMatch = qTokens.length > 0 ? matchTextTokens(`${r.name} ${r.cuisine}`, qTokens) : { matched: true, score: 0, weak: false };
      // A multi-word restaurant-name query ("Dosa Junction") or an explicit match_restaurant flag
      // matches the whole menu. A single generic dish word ("biryani") must match a dish name.
      const nameAllowsAll = qTokens.length > 0 && restaurantNameMatch.matched && !restaurantNameMatch.weak && (input.match_restaurant === true || qTokens.length >= 2);
      const etaLocation = input.all_cities === true ? userLocationFor(profile, r.city) : location;
      const etaCentroid = input.all_cities === true ? centroidOf(r.city) : centroidOf(city);
      const dishes = byRestaurant.get(r.id) ?? [];
      const matching: DishOut[] = [];
      const weakDishes: DishOut[] = [];
      let bestEta = Infinity;
      let anyWeakDish = false;
      for (const d of dishes) {
        const safety = checkDish(dishSafety(d), { diet: merged.diet, excludeAllergens: merged.excludeAllergens });
        if (!safety.allowed) {
          hiddenUnsafe++;
          continue;
        }
        if (input.veg === true && d.vegType !== 'veg') continue;
        if (input.max_price != null && d.pricePaise > input.max_price * 100) continue;
        if (input.spice_level != null && d.spiceLevel < input.spice_level) continue;
        if (merged.maxTotalPaise !== null && d.pricePaise > merged.maxTotalPaise) continue;
        if (qTokens.length > 0 && !nameAllowsAll) {
          const m = matchTextTokens(`${d.name} ${baseDishName(d.name)}`, qTokens);
          if (!m.matched) continue;
          if (m.weak) {
            anyWeakDish = true;
            weakDishes.push(toDishOut(d));
            continue;
          }
        } else if (qTokens.length > 0 && restaurantNameMatch.matched && restaurantNameMatch.weak) {
          anyWeakDish = true;
        }
        const eta = estimateEta({
          prepMinutes: d.prepMinutes,
          restaurant: { lat: r.lat, lng: r.lng },
          userLocation: etaLocation,
          cityCentroid: etaCentroid,
          speedKmh: config.travelSpeedKmh,
        }).etaMinutes;
        if (input.max_eta_minutes != null && eta > input.max_eta_minutes) continue;
        if (eta < bestEta) bestEta = eta;
        matching.push(toDishOut(d));
      }
      if (matching.length === 0) {
        if (anyWeakDish && weakDishes.length) {
          // weak match: only remembered for "Did you mean ...?" and never shown as a result
          for (const wd of weakDishes) {
            const base = baseDishName(wd.name);
            const m = matchTextTokens(`${wd.name} ${base}`, qTokens);
            if (m.score < suggestionScore) {
              suggestionScore = m.score;
              suggested = base;
            }
          }
        }
        // would this restaurant have matched if it were open? (for an honest closed-hours reply)
        if (input.open_now === true && !openNow && qTokens.length > 0) {
          const would = dishes.some(
            (d) =>
              checkDish(dishSafety(d), { diet: merged.diet, excludeAllergens: merged.excludeAllergens }).allowed &&
              (nameAllowsAll || matchTextTokens(`${d.name} ${baseDishName(d.name)}`, qTokens).matched),
          );
          if (would) blockedByOpen.push({ open_hours: r.openHours });
        }
        continue;
      }
      const entry = {
        ...toRestaurantOut(r, openNow),
        eta_minutes: bestEta === Infinity ? 0 : bestEta,
        matching_dishes: matching.sort((a, b) => b.rating - a.rating || a.price_paise - b.price_paise || a.id.localeCompare(b.id)),
      };
      if (qTokens.length > 0 && (anyWeakDish || (restaurantNameMatch.matched && restaurantNameMatch.weak))) {
        weakMatches.push({ ...entry, _weak: restaurantNameMatch.weak ? 1 : 0 });
        if (qTokens.length > 0) {
          const first = matching[0]!;
          const m = matchTextTokens(`${first.name} ${baseDishName(first.name)}`, qTokens);
          if (m.weak && m.score < suggestionScore) {
            suggestionScore = m.score;
            suggested = baseDishName(first.name);
          }
        }
      } else {
        strongMatches.push(entry);
      }
    }

    // strong matches win. A weak (typo) match is never shown as a result: it only produces a
    // "Did you mean ...?" suggestion (H1).
    const matches = strongMatches;
    if (qTokens.length > 0 && strongMatches.length === 0 && weakMatches.length > 0) {
      for (const w of weakMatches) {
        for (const wd of w.matching_dishes) {
          const m = matchTextTokens(`${wd.name} ${baseDishName(wd.name)}`, qTokens);
          if (m.score < suggestionScore) {
            suggestionScore = m.score;
            suggested = baseDishName(wd.name);
          }
        }
      }
    }

    const minPriceOf = (r: (typeof matches)[number]) => Math.min(...r.matching_dishes.map((d) => d.price_paise));
    matches.sort((a, b) => {
      if (a.open_now !== b.open_now) return a.open_now ? -1 : 1;
      if (b.rating !== a.rating) return b.rating - a.rating;
      if (minPriceOf(a) !== minPriceOf(b)) return minPriceOf(a) - minPriceOf(b);
      return a.eta_minutes - b.eta_minutes || a.id.localeCompare(b.id);
    });
    const total = matches.length;
    const totalPages = Math.ceil(total / pageSize);
    const paged = matches.slice((page - 1) * pageSize, page * pageSize);

    // diagnostics: explain why nothing matched (closed hours, etc.)
    let diagnostics: Record<string, unknown> | undefined;
    if (total === 0) {
      const nextOpen = blockedByOpen.length
        ? blockedByOpen.map((b) => nextOpeningTime(b.open_hours, now)).filter((s): s is string => !!s).sort()[0] ?? null
        : null;
      const openHoursSet = [...new Set(restRows.filter((r) => r.isOpen).map((r) => r.openHours))].sort();
      diagnostics = {
        city,
        restaurants_in_city: restRows.length,
        open_now_count: cityOpenNow,
        closed_matching_restaurants: blockedByOpen.length,
        next_open_time: nextOpen ?? (cityOpenNow === 0 ? openHoursSet[0]?.split('-')[0] ?? null : null),
        city_open_windows: openHoursSet,
      };
    }

    // When a dish query finds nothing in the city, name a few safe dishes that ARE available
    // in the city so the reply can suggest something real instead of an unrelated match.
    let cityAlternatives: Array<{ dish: string; restaurant: string }> | undefined;
    if (total === 0 && qTokens.length > 0) {
      cityAlternatives = [];
      for (const r of restRows) {
        if (!isRestaurantOpenAt({ openHours: r.openHours, isOpen: r.isOpen }, now)) continue;
        for (const d of byRestaurant.get(r.id) ?? []) {
          if (!checkDish(dishSafety(d), { diet: merged.diet, excludeAllergens: merged.excludeAllergens }).allowed) continue;
          cityAlternatives.push({ dish: d.name, restaurant: r.name });
          if (cityAlternatives.length >= 3) break;
        }
        if (cityAlternatives.length >= 3) break;
      }
      if (!cityAlternatives.length) cityAlternatives = undefined;
    }

    return {
      ok: true as const,
      restaurants: paged,
      matches_before_pagination: total,
      pagination: { page, page_size: pageSize, total_pages: totalPages },
      hidden_unsafe_dishes: hiddenUnsafe,
      suggested_query: total === 0 ? suggested ?? undefined : undefined,
      city_alternatives: cityAlternatives,
      diagnostics,
      applied_constraints: {
        diet: merged.diet,
        exclude_allergens: merged.excludeAllergens,
        max_total_paise: merged.maxTotalPaise,
        city,
      },
    };
  }

  async function getMenu(userId: string, input: any) {
    const profile = await getProfile(userId);
    const now = clock.now();
    const r = (await db.select().from(schema.restaurants).where(eq(schema.restaurants.id, input.restaurant_id)).limit(1))[0];
    if (!r) throw new DomainError('NOT_FOUND', 'Restaurant not found.', 'Search restaurants to find valid restaurant ids.');
    const merged = searchConstraints(profile, input);
    const all = await db.select().from(schema.dishes).where(eq(schema.dishes.restaurantId, r.id)).orderBy(asc(schema.dishes.id));
    const safe: DishRowDb[] = [];
    let hidden = 0;
    for (const d of all) {
      const res = checkDish(dishSafety(d), { diet: merged.diet, excludeAllergens: merged.excludeAllergens });
      if (res.allowed) safe.push(d);
      else hidden++;
    }
    const list = input.include_unsafe === true ? all : safe;
    const page = input.page ?? 1;
    const pageSize = input.page_size ?? 50;
    const totalPages = Math.ceil(list.length / pageSize);
    const paged = list.slice((page - 1) * pageSize, page * pageSize);
    const menuEta = estimateEta({
      prepMinutes: 20,
      restaurant: { lat: r.lat, lng: r.lng },
      userLocation: userLocationFor(profile, r.city),
      cityCentroid: centroidOf(r.city),
      speedKmh: config.travelSpeedKmh,
    }).etaMinutes;
    return {
      ok: true as const,
      restaurant: { ...toRestaurantOut(r, isRestaurantOpenAt({ openHours: r.openHours, isOpen: r.isOpen }, now)), eta_minutes: menuEta },
      dishes: paged.map(toDishOut),
      hidden_count: hidden,
      total_dishes: all.length,
      pagination: { page, page_size: pageSize, total_pages: totalPages },
    };
  }

  // ---------- orders ----------

  async function previewOrder(userId: string, input: any = {}) {
    const now = clock.now();
    const profile = await getProfile(userId);
    return db.transaction(async (tx) => {
      const { cart, lines } = await loadCart(tx, userId);
      if (!cart || lines.length === 0 || !cart.restaurantId) {
        throw new DomainError('CART_CONFLICT', 'Cart is empty.', 'Add a dish with add_to_cart before previewing.');
      }
      // tighten + persist constraints on the cart so place_order rechecks them
      const tightened = tightenCartConstraints(
        { diet: cart.constraintDiet, excludeAllergens: cart.constraintExcludeAllergens, maxTotalPaise: cart.constraintMaxTotalPaise },
        {
          diet: input.diet ?? undefined,
          excludeAllergens: input.exclude_allergens ?? undefined,
          maxTotalPaise: input.max_total != null ? Math.round(input.max_total) * 100 : undefined,
        },
      );
      await tx
        .update(schema.carts)
        .set({
          constraintDiet: tightened.diet,
          constraintExcludeAllergens: tightened.excludeAllergens,
          constraintMaxTotalPaise: tightened.maxTotalPaise,
          updatedAt: now,
        })
        .where(eq(schema.carts.id, cart.id));
      const merged = mergeConstraints(
        { diet: profile.diet, allergens: profile.allergens },
        { diet: tightened.diet ?? undefined, excludeAllergens: tightened.excludeAllergens, maxTotalPaise: tightened.maxTotalPaise ?? undefined },
      );

      const r = (await tx.select().from(schema.restaurants).where(eq(schema.restaurants.id, cart.restaurantId)).limit(1))[0];
      if (!r) throw new DomainError('NOT_FOUND', 'Restaurant not found.', 'Clear the cart and start again.');
      if (!isRestaurantOpenAt({ openHours: r.openHours, isOpen: r.isOpen }, now)) {
        throw new DomainError('RESTAURANT_CLOSED', `${r.name} is closed right now.`, 'Choose a restaurant that is open, or try later.');
      }
      for (const l of lines) {
        const safety = checkDish(dishSafety(l.dish), { diet: merged.diet, excludeAllergens: merged.excludeAllergens });
        if (!safety.allowed) throw mergeError(safety);
      }
      const priced = priceCart(lines.map((l) => ({ unitPricePaise: l.dish.pricePaise, quantity: l.quantity })));
      if (merged.maxTotalPaise !== null && priced.totalPaise > merged.maxTotalPaise) {
        throw new DomainError(
          'BUDGET_EXCEEDED',
          `Cart total ₹${paiseToRupees(priced.totalPaise)} is above the limit ₹${paiseToRupees(merged.maxTotalPaise)}.`,
          'Reduce the cart to fit the hard cap.',
        );
      }
      const prep = Math.max(...lines.map((l) => l.dish.prepMinutes));
      const userLoc = profile.lat != null && profile.lng != null ? { lat: profile.lat, lng: profile.lng } : null;
      const eta = estimateEta({
        prepMinutes: prep,
        restaurant: { lat: r.lat, lng: r.lng },
        userLocation: userLoc,
        cityCentroid: centroidOf(profile.city),
        speedKmh: config.travelSpeedKmh,
      }).etaMinutes;

      const hash = cartHash({
        restaurantId: cart.restaurantId,
        items: lines.map((l) => ({ dishId: l.dish.id, quantity: l.quantity })),
        diet: merged.diet,
        excludeAllergens: merged.excludeAllergens,
        maxTotalPaise: merged.maxTotalPaise,
      });

      const warnings: Array<{ code: string; message: string }> = [];
      if (profile.default_budget_paise !== null && priced.totalPaise > profile.default_budget_paise) {
        warnings.push({
          code: 'PROFILE_BUDGET_WARNING',
          message: `Total ₹${paiseToRupees(priced.totalPaise)} is above the profile budget ₹${paiseToRupees(profile.default_budget_paise)}. Confirm the user wants to go ahead.`,
        });
      }
      const requiresAck = needsHighValueAck(priced.totalPaise);
      if (requiresAck) {
        warnings.push({ code: 'HIGH_VALUE', message: 'Total is above ₹2,000. Ask the user a second, separate question and then set acknowledge_high_value: true.' });
      }

      const confirmationId = makeConfirmationId();
      const expiresAt = new Date(now.getTime() + CONFIRMATION_TTL_MS);
      await voidConfirmations(tx, userId);
      await tx.insert(schema.confirmations).values({
        id: confirmationId,
        userId,
        cartHash: hash,
        totalPaise: priced.totalPaise,
        expiresAt,
        createdAt: now,
      });

      const sorted = [...lines].sort((a, b) => a.dish.id.localeCompare(b.dish.id));
      const address = [profile.address, profile.city].filter(Boolean).join(', ');
      return {
        ok: true as const,
        restaurant: { id: r.id, name: r.name, city: r.city },
        items: sorted.map((l) => ({
          dish_id: l.dish.id,
          name: l.dish.name,
          quantity: l.quantity,
          unit_price_paise: l.dish.pricePaise,
          line_total_paise: l.dish.pricePaise * l.quantity,
          veg_type: l.dish.vegType,
          allergens: l.dish.allergens,
          prep_minutes: l.dish.prepMinutes,
        })),
        subtotal_paise: priced.subtotalPaise,
        delivery_fee_paise: priced.deliveryFeePaise,
        total_paise: priced.totalPaise,
        total: paiseToRupees(priced.totalPaise),
        eta_minutes: eta,
        delivery_address: address,
        warnings,
        requires_high_value_ack: requiresAck,
        confirmation_id: confirmationId,
        expires_at: expiresAt.toISOString(),
      };
    });
  }

  async function placeOrder(userId: string, input: { confirmation_id: string; acknowledge_high_value?: boolean }) {
    const now = clock.now();
    const profile = await getProfile(userId);
    return db.transaction(async (tx) => {
      const { cart, lines } = await loadCart(tx, userId);
      const confirmationId = input.confirmation_id;
      const conf = (await tx.select().from(schema.confirmations).where(eq(schema.confirmations.id, confirmationId)).limit(1))[0];
      if (!conf || conf.userId !== userId) {
        throw new DomainError('CONFIRMATION_INVALID', 'Confirmation not found or not valid for this user.', 'Call preview_order to get a fresh confirmation_id.');
      }
      if (!cart || lines.length === 0 || !cart.restaurantId) {
        throw new DomainError('CONFIRMATION_INVALID', 'The cart changed or is empty, so this confirmation is void.', 'Call preview_order again.');
      }
      const merged = mergeConstraints(
        { diet: profile.diet, allergens: profile.allergens },
        { diet: cart.constraintDiet ?? undefined, excludeAllergens: cart.constraintExcludeAllergens, maxTotalPaise: cart.constraintMaxTotalPaise ?? undefined },
      );
      const hash = cartHash({
        restaurantId: cart.restaurantId,
        items: lines.map((l) => ({ dishId: l.dish.id, quantity: l.quantity })),
        diet: merged.diet,
        excludeAllergens: merged.excludeAllergens,
        maxTotalPaise: merged.maxTotalPaise,
      });
      const priced = priceCart(lines.map((l) => ({ unitPricePaise: l.dish.pricePaise, quantity: l.quantity })));

      const check = checkConfirmation(
        { id: conf.id, userId: conf.userId, cartHash: conf.cartHash, totalPaise: conf.totalPaise, expiresAt: conf.expiresAt, consumedAt: conf.consumedAt },
        { userId, cartHash: hash, totalPaise: priced.totalPaise, now },
      );
      if (!check.valid) {
        const hint =
          check.reason === 'expired'
            ? 'The confirmation expired after 5 minutes. Call preview_order again.'
            : check.reason === 'consumed'
              ? 'This confirmation was already used once. Call preview_order again.'
              : 'The cart changed after the preview. Call preview_order again for a new confirmation_id.';
        throw new DomainError('CONFIRMATION_INVALID', `Confirmation is not valid (${check.reason}).`, hint);
      }

      // Re-verify everything at place time (invariants 1, 4, 10)
      const r = (await tx.select().from(schema.restaurants).where(eq(schema.restaurants.id, cart.restaurantId)).limit(1))[0];
      if (!r) throw new DomainError('NOT_FOUND', 'Restaurant not found.', 'Call preview_order again.');
      if (!isRestaurantOpenAt({ openHours: r.openHours, isOpen: r.isOpen }, now)) {
        throw new DomainError('RESTAURANT_CLOSED', `${r.name} is closed right now.`, 'Order from a restaurant that is open.');
      }
      for (const l of lines) {
        const safety = checkDish(dishSafety(l.dish), { diet: merged.diet, excludeAllergens: merged.excludeAllergens });
        if (!safety.allowed) throw mergeError(safety);
      }
      if (merged.maxTotalPaise !== null && priced.totalPaise > merged.maxTotalPaise) {
        throw new DomainError('BUDGET_EXCEEDED', `Cart total ₹${paiseToRupees(priced.totalPaise)} is above the limit ₹${paiseToRupees(merged.maxTotalPaise)}.`, 'Reduce the cart.');
      }
      const requiresAck = needsHighValueAck(priced.totalPaise);
      if (requiresAck && input.acknowledge_high_value !== true) {
        throw new DomainError(
          'HIGH_VALUE_ACK_REQUIRED',
          `Total ₹${paiseToRupees(priced.totalPaise)} is above ₹2,000. A separate acknowledgement is required.`,
          'Ask the user a second, separate question. Only after a clear yes, call place_order again with acknowledge_high_value: true.',
        );
      }

      // Atomic consume: one UPDATE that checks all conditions (single use, unexpired, same user/hash/total)
      const consumed = await tx
        .update(schema.confirmations)
        .set({ consumedAt: now })
        .where(
          and(
            eq(schema.confirmations.id, confirmationId),
            eq(schema.confirmations.userId, userId),
            isNull(schema.confirmations.consumedAt),
            sql`${schema.confirmations.expiresAt} > ${now.toISOString()}`,
            eq(schema.confirmations.cartHash, hash),
            eq(schema.confirmations.totalPaise, priced.totalPaise),
          ),
        )
        .returning({ id: schema.confirmations.id });
      if (!consumed[0]) {
        throw new DomainError('CONFIRMATION_INVALID', 'Confirmation is not valid, expired or already used.', 'Call preview_order again for a new confirmation_id.');
      }

      const orderId = randomUUID();
      const schedule = buildSchedule(now, config.simulatorSpeed);
      const prep = Math.max(...lines.map((l) => l.dish.prepMinutes));
      const userLoc = profile.lat != null && profile.lng != null ? { lat: profile.lat, lng: profile.lng } : null;
      const eta = estimateEta({
        prepMinutes: prep,
        restaurant: { lat: r.lat, lng: r.lng },
        userLocation: userLoc,
        cityCentroid: centroidOf(profile.city),
        speedKmh: config.travelSpeedKmh,
      }).etaMinutes;
      const address = [profile.address, profile.city].filter(Boolean).join(', ');
      const sorted = [...lines].sort((a, b) => a.dish.id.localeCompare(b.dish.id));

      await tx.insert(schema.orders).values({
        id: orderId,
        userId,
        restaurantId: r.id,
        confirmationId,
        cartHash: hash,
        totalPaise: priced.totalPaise,
        etaMinutes: eta,
        deliveryAddress: address,
        placedAt: now,
        schedule,
        createdAt: now,
      });
      await tx.insert(schema.orderItems).values(
        sorted.map((l) => ({
          orderId,
          dishId: l.dish.id,
          name: l.dish.name,
          vegType: l.dish.vegType,
          jainFriendly: l.dish.jainFriendly,
          allergens: l.dish.allergens,
          spiceLevel: l.dish.spiceLevel,
          unitPricePaise: l.dish.pricePaise,
          quantity: l.quantity,
          prepMinutes: l.dish.prepMinutes,
          lineTotalPaise: l.dish.pricePaise * l.quantity,
        })),
      );
      await tx.insert(schema.orderEvents).values({ orderId, status: 'PLACED', at: now });
      await tx.update(schema.confirmations).set({ orderId }).where(eq(schema.confirmations.id, confirmationId));

      // clear the cart after placing
      await tx.delete(schema.cartItems).where(eq(schema.cartItems.cartId, cart.id));
      await tx
        .update(schema.carts)
        .set({ restaurantId: null, constraintDiet: null, constraintExcludeAllergens: [], constraintMaxTotalPaise: null, updatedAt: now })
        .where(eq(schema.carts.id, cart.id));

      return { ok: true as const, order: await buildOrderOut(tx, orderId, userId, now) };
    });
  }

  async function groupInfoForOrder(q: DbLike, orderId: string, viewerUserId: string, orderTotalPaise: number) {
    const g = (await q.select().from(schema.groupOrders).where(eq(schema.groupOrders.placedOrderId, orderId)).limit(1))[0];
    if (!g) return null;
    const gItems: Array<typeof schema.groupOrderItems.$inferSelect> = await q
      .select()
      .from(schema.groupOrderItems)
      .where(eq(schema.groupOrderItems.groupOrderId, g.id));
    const viewerKey = `user:${viewerUserId}`;
    const byKey = new Map<string, { name: string; subtotalPaise: number }>();
    let subtotal = 0;
    for (const it of gItems) {
      const key = itemKey(it);
      const line = it.pricePaise * it.quantity;
      subtotal += line;
      const cur = byKey.get(key);
      if (cur) cur.subtotalPaise += line;
      else byKey.set(key, { name: it.participantName, subtotalPaise: line });
    }
    const feePaise = Math.max(0, orderTotalPaise - subtotal);
    const shares = allocateShares([...byKey.entries()].map(([key, v]) => ({ key, subtotalPaise: v.subtotalPaise })), feePaise);
    const myItems = gItems.filter((it) => itemKey(it) === viewerKey || it.participantUserId === viewerUserId);
    const isHost = g.hostUserId === viewerUserId;
    const mySharePaise = shares.get(viewerKey) ?? 0;
    return {
      access: isHost || myItems.length > 0 || shares.has(viewerKey),
      meta: {
        id: g.id,
        code: g.code,
        is_host: isHost,
        participant_count: byKey.size,
        my_share_paise: mySharePaise,
        my_share: paiseToRupees(mySharePaise),
        fees_paise: feePaise,
        shares: [...byKey.entries()].map(([key, v]) => ({
          participant_name: v.name,
          share_paise: shares.get(key) ?? v.subtotalPaise,
          is_me: key === viewerKey,
        })),
        my_items: myItems.map((it) => ({
          dish_id: it.dishId,
          name: it.dishName,
          quantity: it.quantity,
          line_total_paise: it.pricePaise * it.quantity,
        })),
        placed_order_id: orderId,
        status: g.status,
      },
    };
  }

  async function buildOrderOut(q: DbLike, orderId: string, userId: string, now: Date) {
    const o = (await q.select().from(schema.orders).where(eq(schema.orders.id, orderId)).limit(1))[0];
    if (!o) throw new DomainError('NOT_FOUND', 'Order not found.', 'Check the order id.');
    const groupInfo = await groupInfoForOrder(q, orderId, userId, o.totalPaise);
    const isOwner = o.userId === userId;
    if (!isOwner && !groupInfo?.access) throw new DomainError('NOT_FOUND', 'Order not found.', 'Check the order id.');
    const groupMeta = groupInfo?.meta ?? null;
    const r = (await q.select().from(schema.restaurants).where(eq(schema.restaurants.id, o.restaurantId)).limit(1))[0];
    const items: Array<typeof schema.orderItems.$inferSelect> = await q.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, o.id)).orderBy(asc(schema.orderItems.dishId));
    const schedule = o.schedule as Array<{ status: any; at: string }>;
    const status = deriveOrderStatus({ placedAt: o.placedAt, schedule, cancelledAt: o.cancelledAt }, now);

    // event log: insert missing events for stages that have already happened (idempotent)
    const cutoff = o.cancelledAt ? o.cancelledAt.getTime() : now.getTime();
    const due = schedule.filter((e) => new Date(e.at).getTime() <= cutoff);
    if (due.length) {
      await q
        .insert(schema.orderEvents)
        .values(due.map((e) => ({ orderId: o.id, status: e.status, at: new Date(e.at) })))
        .onConflictDoNothing();
    }
    if (o.cancelledAt) {
      await q
        .insert(schema.orderEvents)
        .values({ orderId: o.id, status: 'CANCELLED', at: o.cancelledAt })
        .onConflictDoNothing();
    }
    const events: Array<typeof schema.orderEvents.$inferSelect> = await q.select().from(schema.orderEvents).where(eq(schema.orderEvents.orderId, o.id)).orderBy(asc(schema.orderEvents.at));
    const placedAt = o.placedAt;
    const etaAt = new Date(placedAt.getTime() + o.etaMinutes * 60_000);
    return {
      id: o.id,
      restaurant_id: o.restaurantId,
      restaurant_name: r?.name ?? '',
      status,
      placed_at: placedAt.toISOString(),
      eta_minutes: o.etaMinutes,
      eta_at: etaAt.toISOString(),
      total_paise: o.totalPaise,
      total: o.totalPaise / 100,
      delivery_address: isOwner ? o.deliveryAddress : '',
      address_redacted: !isOwner,
      read_only: !isOwner,
      can_reorder: isOwner,
      items: items.map((i) => ({
        dish_id: i.dishId,
        name: i.name,
        quantity: i.quantity,
        unit_price_paise: i.unitPricePaise,
        line_total_paise: i.lineTotalPaise,
        veg_type: i.vegType,
        allergens: i.allergens,
        prep_minutes: i.prepMinutes,
      })),
      events: events.map((e) => ({ status: e.status, at: e.at.toISOString() })),
      group: groupMeta,
      is_group_order: Boolean(groupMeta),
      group_code: groupMeta?.code ?? null,
      is_host: groupMeta?.is_host ?? false,
      participant_count: groupMeta?.participant_count ?? null,
      my_share_paise: groupMeta?.my_share_paise ?? null,
      my_share: groupMeta?.my_share ?? null,
      cancellable: isOwner && canCancelAt(status),
    };
  }

  async function trackOrder(userId: string, orderId: string) {
    const now = clock.now();
    return { ok: true as const, order: await buildOrderOut(db, orderId, userId, now) };
  }

  async function cancelOrder(userId: string, orderId: string) {
    const now = clock.now();
    const o = (await db.select().from(schema.orders).where(eq(schema.orders.id, orderId)).limit(1))[0];
    if (!o || o.userId !== userId) throw new DomainError('NOT_FOUND', 'Order not found.', 'Check the order id.');
    const schedule = o.schedule as Array<{ status: any; at: string }>;
    const status = deriveOrderStatus({ placedAt: o.placedAt, schedule, cancelledAt: o.cancelledAt }, now);
    if (!canCancelAt(status)) {
      throw new DomainError(
        'CART_CONFLICT',
        `Order cannot be cancelled once it is ${status}.`,
        'Cancellation is allowed only in PLACED or ACCEPTED.',
      );
    }
    await db
      .update(schema.orders)
      .set({ cancelledAt: now })
      .where(and(eq(schema.orders.id, orderId), eq(schema.orders.userId, userId), isNull(schema.orders.cancelledAt)));
    return { ok: true as const, order: await buildOrderOut(db, orderId, userId, now) };
  }

  async function listOrders(userId: string) {
    const now = clock.now();
    const ownRows = await db.select({ id: schema.orders.id }).from(schema.orders).where(eq(schema.orders.userId, userId));
    const memberRows = await db
      .select({ orderId: schema.groupOrders.placedOrderId })
      .from(schema.groupOrderItems)
      .innerJoin(schema.groupOrders, eq(schema.groupOrders.id, schema.groupOrderItems.groupOrderId))
      .where(and(eq(schema.groupOrderItems.participantUserId, userId), isNotNull(schema.groupOrders.placedOrderId)));
    const ids = [...new Set([...ownRows.map((r) => r.id), ...memberRows.map((r) => r.orderId).filter((id): id is string => Boolean(id))])];
    if (ids.length === 0) return [];
    const rows = await db.select({ id: schema.orders.id }).from(schema.orders).where(inArray(schema.orders.id, ids)).orderBy(desc(schema.orders.placedAt)).limit(50);
    const out = [];
    for (const r of rows) out.push(await buildOrderOut(db, r.id, userId, now));
    return out;
  }

  async function tickActiveOrders(): Promise<void> {
    const now = clock.now();
    const rows = await db
      .select()
      .from(schema.orders)
      .where(isNull(schema.orders.cancelledAt))
      .orderBy(desc(schema.orders.placedAt))
      .limit(200);
    for (const o of rows) {
      const schedule = o.schedule as Array<{ status: any; at: string }>;
      const prev = deriveOrderStatus({ placedAt: o.placedAt, schedule, cancelledAt: null }, new Date(now.getTime() - 1000));
      const cur = deriveOrderStatus({ placedAt: o.placedAt, schedule, cancelledAt: null }, now);
      if (prev === cur) continue;
      await db
        .insert(schema.orderEvents)
        .values({ orderId: o.id, status: cur, at: now })
        .onConflictDoNothing();
      emitter.emit('order-status', { orderId: o.id, status: cur as OrderStatus });
    }
  }

  async function getAgentState(userId: string, conversationId: string) {
    const st = (await db.select().from(schema.agentState).where(and(eq(schema.agentState.userId, userId), eq(schema.agentState.conversationId, conversationId))).limit(1))[0];
    const msgs = await db
      .select()
      .from(schema.chatMessages)
      .where(and(eq(schema.chatMessages.userId, userId), eq(schema.chatMessages.conversationId, conversationId)))
      .orderBy(asc(schema.chatMessages.createdAt));
    return {
      conversation_id: conversationId,
      state: (st?.state as any) ?? {},
      messages: msgs.map((m) => ({ role: m.role, content: m.content })),
    };
  }

  async function saveAgentState(userId: string, conversationId: string, state: any, messages: Array<{ role: string; content: any }>) {
    const now = clock.now();
    await db.transaction(async (tx) => {
      await tx
        .insert(schema.agentState)
        .values({ userId, conversationId, state, updatedAt: now })
        .onConflictDoUpdate({
          target: [schema.agentState.userId, schema.agentState.conversationId],
          set: { state, updatedAt: now },
        });
      await tx.delete(schema.chatMessages).where(and(eq(schema.chatMessages.userId, userId), eq(schema.chatMessages.conversationId, conversationId)));
      if (messages.length) {
        await tx.insert(schema.chatMessages).values(
          messages.slice(-60).map((m, i) => ({
            userId,
            conversationId,
            role: m.role,
            content: m.content,
            createdAt: new Date(now.getTime() + i),
          })),
        );
      }
    });
  }

  const QUOTA_CONVERSATION = '__quota__';
  function messageText(content: any): string {
    if (typeof content === 'string') return content;
    if (content && typeof content === 'object' && typeof content.text === 'string') return content.text;
    return '';
  }
  function conversationTitle(msgs: Array<{ role: string; content: any }>): string {
    const firstUser = msgs.find((m) => m.role === 'user' && messageText(m.content).trim());
    const raw = (firstUser ? messageText(firstUser.content) : messageText(msgs[0]?.content ?? '')).replace(/\s+/g, ' ').trim();
    if (!raw) return 'New chat';
    if (raw.length <= 40) return raw;
    return `${raw.slice(0, 39).trimEnd()}…`;
  }

  async function listConversations(userId: string) {
    const rows = await db
      .select()
      .from(schema.chatMessages)
      .where(eq(schema.chatMessages.userId, userId))
      .orderBy(asc(schema.chatMessages.createdAt));
    const groups = new Map<string, Array<{ role: string; content: any; createdAt: Date }>>();
    for (const row of rows) {
      if (row.conversationId === QUOTA_CONVERSATION) continue;
      const list = groups.get(row.conversationId) ?? [];
      list.push({ role: row.role, content: row.content, createdAt: row.createdAt });
      groups.set(row.conversationId, list);
    }
    return [...groups.entries()]
      .map(([id, msgs]) => {
        const last = msgs[msgs.length - 1]!;
        return {
          id,
          title: conversationTitle(msgs),
          updated_at: last.createdAt.toISOString(),
          message_count: msgs.length,
        };
      })
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }

  async function getConversation(userId: string, conversationId: string) {
    if (conversationId === QUOTA_CONVERSATION) {
      throw new DomainError('NOT_FOUND', 'Conversation not found.', 'Check the conversation id.');
    }
    const msgs = await db
      .select()
      .from(schema.chatMessages)
      .where(and(eq(schema.chatMessages.userId, userId), eq(schema.chatMessages.conversationId, conversationId)))
      .orderBy(asc(schema.chatMessages.createdAt));
    const messages = msgs.map((m) => ({ role: m.role, content: m.content }));
    const last = msgs[msgs.length - 1];
    return {
      id: conversationId,
      title: conversationTitle(messages),
      updated_at: last ? last.createdAt.toISOString() : null,
      message_count: messages.length,
      messages,
    };
  }

  async function deleteConversation(userId: string, conversationId: string) {
    if (conversationId === QUOTA_CONVERSATION) {
      throw new DomainError('NOT_FOUND', 'Conversation not found.', 'Check the conversation id.');
    }
    await db.transaction(async (tx) => {
      await tx.delete(schema.chatMessages).where(and(eq(schema.chatMessages.userId, userId), eq(schema.chatMessages.conversationId, conversationId)));
      await tx.delete(schema.agentState).where(and(eq(schema.agentState.userId, userId), eq(schema.agentState.conversationId, conversationId)));
    });
  }

  function consumeChatQuota(userId: string): { allowed: boolean; scope?: 'minute' | 'day'; retryAfterMinutes?: number; retryAfterDays?: number } {
    const now = clock.now().getTime();
    const minuteOk = chatMinuteLimiter.take(userId, now);
    if (!minuteOk) {
      const list = chatMinuteLimiter['hits'].get(userId) ?? [];
      const oldest = list.length ? list[0]! : now;
      return { allowed: false, scope: 'minute' as const, retryAfterMinutes: Math.ceil((oldest + 60_000 - now) / 60_000) };
    }
    const dayOk = chatDayLimiter.take(userId, now);
    if (!dayOk) {
      const list = chatDayLimiter['hits'].get(userId) ?? [];
      const oldest = list.length ? list[0]! : now;
      return { allowed: false, scope: 'day' as const, retryAfterDays: Math.ceil((oldest + 3_600_000 - now) / 3_600_000) };
    }
    return { allowed: true };
  }

  return {
    handle,
    db,
    config,
    clock,
    emitter,
    evalLimiter,
    chatMinuteLimiter,
    chatDayLimiter,
    groupItemLimiter,
    consumeChatQuota,
    resolveToken,
    signup,
    login,
    logout,
    getProfile,
    updateProfile,
    listApiTokens,
    createApiToken,
    revokeApiToken,
    createEvalUser,
    searchRestaurants,
    getMenu,
    listCities: () => Object.keys(CITY_CENTROIDS),
    addToCart,
    viewCart,
    clearCart,
    createGroupOrder,
    joinGroupOrder,
    getGroupOrderByCode,
    addGroupOrderItem,
    removeGroupOrderItem,
    lockGroupOrder,
    previewGroupOrder,
    confirmGroupOrder,
    unlockGroupOrder,
    previewOrder,
    placeOrder,
    trackOrder,
    cancelOrder,
    listOrders,
    tickActiveOrders,
    getAgentState,
    saveAgentState,
    listConversations,
    getConversation,
    deleteConversation,
  };
}
