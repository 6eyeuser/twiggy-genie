import http from 'node:http';
import {
  evalTokenRequestSchema,
  loginSchema,
  profileInputSchema,
  signupSchema,
  type AppError,
  type ErrorCode,
} from '@twiggy/schemas';
import { DomainError, isDomainError } from '@twiggy/core';
import { createMcpHttpHandler } from './mcp';
import type { AuthUser, GroupViewer, Services } from './services';

function chatMinuteLimiterHitsRemaining(limiter: any, key: string): number {
  const hits = limiter.hits?.get(key) ?? [];
  const now = Date.now();
  const inWindow = hits.filter((t: number) => now - t < 60_000);
  return Math.max(0, limiter.limit - inWindow.length);
}

function chatDayLimiterHitsRemaining(limiter: any, key: string): number {
  const hits = limiter.hits?.get(key) ?? [];
  const now = Date.now();
  const inWindow = hits.filter((t: number) => now - t < 3_600_000);
  return Math.max(0, limiter.limit - inWindow.length);
}

const STATUS_BY_CODE: Partial<Record<ErrorCode, number>> = {
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  EMAIL_TAKEN: 409,
  ALLERGEN_CONFLICT: 409,
  DIET_CONFLICT: 409,
  RESTAURANT_CLOSED: 409,
  BUDGET_EXCEEDED: 409,
  CART_CONFLICT: 409,
  CONFIRMATION_INVALID: 409,
  HIGH_VALUE_ACK_REQUIRED: 409,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

const MAX_BODY = 256 * 1024;

function corsHeaders(req: http.IncomingMessage, services: Services): Record<string, string> {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  const allowed = services.config.corsOrigins;
  const allowOrigin = allowed.includes('*') ? origin || '*' : allowed.includes(origin) ? origin : allowed[0] ?? '';
  return {
    'access-control-allow-origin': allowOrigin,
    'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'access-control-allow-headers': 'Authorization,Content-Type,Accept,Mcp-Protocol-Version,Mcp-Session-Id,Last-Event-ID',
    'access-control-expose-headers': 'Mcp-Session-Id,Mcp-Protocol-Version',
    'access-control-max-age': '600',
    vary: 'Origin',
  };
}

function sendJson(req: http.IncomingMessage, res: http.ServerResponse, services: Services, status: number, body: unknown) {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...corsHeaders(req, services) });
  res.end(text);
}

function sendError(req: http.IncomingMessage, res: http.ServerResponse, services: Services, err: DomainError) {
  const payload: { error: AppError } = { error: { code: err.code, message: err.message, hint: err.hint } };
  sendJson(req, res, services, STATUS_BY_CODE[err.code] ?? 500, payload);
}

async function readJson(req: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    size += buf.length;
    if (size > MAX_BODY) throw new DomainError('VALIDATION_ERROR', 'Request body is too large.', 'Send a smaller JSON body.');
    chunks.push(buf);
  }
  if (chunks.length === 0) return {};
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new DomainError('VALIDATION_ERROR', 'Body is not valid JSON.', 'Send a JSON object.');
  }
}

function parseWith<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: Array<{ path: PropertyKey[]; message: string }> } } }, body: unknown): T {
  const res = schema.safeParse(body);
  if (!res.success) {
    const msg = res.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ');
    throw new DomainError('VALIDATION_ERROR', `Invalid input: ${msg}`, 'Fix the fields listed in the message.');
  }
  return res.data;
}

function bearer(req: http.IncomingMessage): string | null {
  const h = req.headers.authorization;
  if (typeof h !== 'string') return null;
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m?.[1]?.trim() || null;
}

export function createServerApp(services: Services) {
  const mcpNode = createMcpHttpHandler(services);
  const _serverPublicUrl = services.config.serverPublicUrl;

  async function requireUser(req: http.IncomingMessage): Promise<{ user: AuthUser; token: string }> {
    const token = bearer(req);
    if (!token) throw new DomainError('UNAUTHENTICATED', 'Missing bearer token.', 'Send Authorization: Bearer <token>.');
    const user = await services.resolveToken(token);
    if (!user) throw new DomainError('UNAUTHENTICATED', 'Invalid or expired token.', 'Log in again or create a new API token.');
    return { user, token };
  }

  function cookieValue(req: http.IncomingMessage, name: string): string | undefined {
    const raw = req.headers.cookie;
    if (typeof raw !== 'string' || !raw) return undefined;
    for (const part of raw.split(';')) {
      const idx = part.indexOf('=');
      if (idx < 0) continue;
      if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
    }
    return undefined;
  }

  function guestTokenFor(req: http.IncomingMessage, code: string): string | undefined {
    const header = req.headers['x-group-guest-token'];
    const h = Array.isArray(header) ? header[0] : header;
    if (typeof h === 'string' && h.trim()) return h.trim();
    return cookieValue(req, `tg_guest_${String(code ?? '').trim().toUpperCase()}`);
  }

  function clientIp(req: http.IncomingMessage): string {
    const fwd = req.headers['x-forwarded-for'];
    return (typeof fwd === 'string' ? fwd.split(',')[0]?.trim() : '') || req.socket.remoteAddress || 'unknown';
  }

  async function optionalUserId(req: http.IncomingMessage): Promise<string | undefined> {
    const q = bearer(req);
    if (!q) return undefined;
    const u = await services.resolveToken(q).catch(() => null);
    return u?.id;
  }

  async function handleMcp(req: http.IncomingMessage, res: http.ServerResponse) {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders(req, services));
      res.end();
      return;
    }
    const token = bearer(req);
    const user = token ? await services.resolveToken(token) : null;
    if (!user || !token) {
      const err = new DomainError('UNAUTHENTICATED', 'Missing or invalid bearer token.', 'Send Authorization: Bearer <token>.');
      res.setHeader('WWW-Authenticate', 'Bearer realm="twiggy-mcp"');
      sendError(req, res, services, err);
      return;
    }
    (req as any).auth = { token, clientId: user.id, scopes: ['commerce', 'mcp'], extra: { userId: user.id } };
    try {
      await mcpNode(req as any, res as any);
    } catch (e) {
      console.error(JSON.stringify({ level: 'error', msg: 'mcp_request_failed', error: e instanceof Error ? e.message : String(e) }));
      if (!res.headersSent) sendError(req, res, services, new DomainError('INTERNAL', 'MCP request failed.', 'Retry the request.'));
      else res.end();
    }
  }

  async function handleSse(req: http.IncomingMessage, res: http.ServerResponse, url: URL, orderId: string, user: AuthUser) {
    // verify ownership before opening the stream (not found for other users)
    await services.trackOrder(user.id, orderId);
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
      ...corsHeaders(req, services),
    });
    let closed = false;
    const send = async (event: string, data: unknown) => {
      if (closed) return;
      try {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      } catch {
        /* client gone */
      }
    };
    const push = async () => {
      try {
        const { order } = await services.trackOrder(user.id, orderId);
        await send('status', order);
      } catch {
        /* ignore transient errors */
      }
    };
    await push();
    const listener = (evt: { orderId: string; status: string }) => {
      if (evt.orderId === orderId) void push();
    };
    services.emitter.on('order-status', listener);
    const heartbeat = setInterval(() => {
      if (!closed) {
        try {
          res.write(`: ping ${Date.now()}\n\n`);
        } catch {
          /* ignore */
        }
      }
    }, 15000);
    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearInterval(heartbeat);
      services.emitter.off('order-status', listener);
    };
    req.on('close', cleanup);
    res.on('close', cleanup);
    void url;
  }

  async function route(req: http.IncomingMessage, res: http.ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const method = (req.method ?? 'GET').toUpperCase();

    if (path === '/mcp') return handleMcp(req, res);

    if (method === 'OPTIONS') {
      res.writeHead(204, corsHeaders(req, services));
      res.end();
      return;
    }

    // ---- public routes ----
    if (method === 'GET' && path === '/api/health') {
      let dbOk = true;
      try {
        await services.db.execute('select 1' as any);
      } catch {
        dbOk = false;
      }
      sendJson(req, res, services, dbOk ? 200 : 503, {
        ok: dbOk,
        db: services.handle.kind,
        time: services.clock.now().toISOString(),
        version: '1.0.0',
      });
      return;
    }

    if (path === '/api/agent/quota') {
      if (method !== 'GET') throw new DomainError('VALIDATION_ERROR', 'Only GET is allowed on this endpoint.', 'Use GET.');
      const { user } = await requireUser(req);
      const quota = services.consumeChatQuota(user.id);
      if (!quota.allowed) {
        sendJson(req, res, services, 429, {
          error: { code: 'RATE_LIMITED', message: 'Chat rate limit reached for this user.', hint: 'Slow down. You can try again shortly.' },
          retry_after_minutes: quota.retryAfterMinutes ?? undefined,
          retry_after_days: quota.retryAfterDays ?? undefined,
          scope: quota.scope ?? undefined,
        });
        return;
      }
      sendJson(req, res, services, 200, { ok: true, remaining_minute: chatMinuteLimiterHitsRemaining(services.chatMinuteLimiter, user.id), remaining_day: chatDayLimiterHitsRemaining(services.chatDayLimiter, user.id) });
      return;
    }

    if (method === 'POST' && path === '/api/eval/token') {
      const fwd = req.headers['x-forwarded-for'];
      const ip = (typeof fwd === 'string' ? fwd.split(',')[0]?.trim() : '') || req.socket.remoteAddress || 'unknown';
      if (!services.evalLimiter.take(ip, Date.now())) {
        throw new DomainError('RATE_LIMITED', 'Too many eval token requests from this IP.', 'Wait a minute and try again.');
      }
      const body = parseWith(evalTokenRequestSchema, await readJson(req));
      const result = await services.createEvalUser(body);
      sendJson(req, res, services, 200, result);
      return;
    }
    if (method === 'POST' && path === '/api/auth/login') {
      const body = parseWith(loginSchema, await readJson(req));
      const result = await services.login(body.email, body.password);
      sendJson(req, res, services, 200, result);
      return;
    }
    if (method === 'POST' && path === '/api/auth/signup') {
      const body = parseWith(signupSchema, await readJson(req));
      const result = await services.signup(body);
      sendJson(req, res, services, 201, result);
      return;
    }

    // ---- public group order routes (friends join by code without logging in) ----
    {
      const gm = /^\/api\/group-orders\/([^/]+)$/.exec(path);
      if (gm && method === 'GET') {
        const code = decodeURIComponent(gm[1]!);
        const viewer: GroupViewer = {
          userId: await optionalUserId(req),
          guestToken: guestTokenFor(req, code),
        };
        sendJson(req, res, services, 200, await services.getGroupOrderByCode(code, viewer));
        return;
      }
      const gj = /^\/api\/group-orders\/([^/]+)\/join$/.exec(path);
      if (gj && method === 'POST') {
        const code = decodeURIComponent(gj[1]!);
        const body = (await readJson(req)) as any;
        const userId = await optionalUserId(req);
        if (userId) {
          sendJson(req, res, services, 200, await services.getGroupOrderByCode(code, { userId }));
          return;
        }
        const token = guestTokenFor(req, code);
        sendJson(req, res, services, 201, await services.joinGroupOrder(code, body, token));
        return;
      }
      const gi = /^\/api\/group-orders\/([^/]+)\/items$/.exec(path);
      if (gi && method === 'POST') {
        const code = decodeURIComponent(gi[1]!);
        const body = (await readJson(req)) as any;
        const userId = await optionalUserId(req);
        const guestToken = guestTokenFor(req, code);
        const rateKey = `${code}:${userId ?? (guestToken ? `guest:${guestToken}` : `ip:${clientIp(req)}`)}`;
        if (!services.groupItemLimiter.take(rateKey, Date.now())) {
          throw new DomainError('RATE_LIMITED', 'Too many group items added. Slow down.', 'Wait a minute and try again.');
        }
        sendJson(req, res, services, 201, await services.addGroupOrderItem(code, body, { userId, guestToken }));
        return;
      }
      const gd = /^\/api\/group-orders\/([^/]+)\/items\/([^/]+)$/.exec(path);
      if (gd && method === 'DELETE') {
        const code = decodeURIComponent(gd[1]!);
        const viewer: GroupViewer = { userId: await optionalUserId(req), guestToken: guestTokenFor(req, code) };
        sendJson(req, res, services, 200, await services.removeGroupOrderItem(code, decodeURIComponent(gd[2]!), viewer));
        return;
      }
    }

    // ---- authenticated routes ----
    const { user, token } = await requireUser(req);

    if (method === 'POST' && path === '/api/auth/logout') {
      await services.logout(token);
      sendJson(req, res, services, 200, { ok: true });
      return;
    }

    if (method === 'GET' && path === '/api/me') {
      const profile = await services.getProfile(user.id);
      sendJson(req, res, services, 200, { user: { id: user.id, email: user.email, name: user.name }, profile });
      return;
    }
    if (method === 'GET' && path === '/api/agent/bootstrap') {
      const cid = url.searchParams.get('conversation_id') || 'default';
      const quota = services.consumeChatQuota(user.id);
      if (!quota.allowed) {
        sendJson(req, res, services, 429, {
          error: { code: 'RATE_LIMITED', message: 'Chat rate limit reached for this user.', hint: 'Slow down. You can try again shortly.' },
          retry_after_minutes: quota.retryAfterMinutes ?? undefined,
          retry_after_days: quota.retryAfterDays ?? undefined,
          scope: quota.scope ?? undefined,
        });
        return;
      }
      const [profile, conv] = await Promise.all([services.getProfile(user.id), services.getAgentState(user.id, cid)]);
      sendJson(req, res, services, 200, {
        user: { id: user.id, email: user.email, name: user.name },
        profile,
        state: conv,
      });
      return;
    }
    if (method === 'PUT' && path === '/api/me/profile') {
      const body = parseWith(profileInputSchema, await readJson(req));
      const profile = await services.updateProfile(user.id, body);
      sendJson(req, res, services, 200, { profile });
      return;
    }

    if (method === 'GET' && path === '/api/tokens') {
      sendJson(req, res, services, 200, { tokens: await services.listApiTokens(user.id) });
      return;
    }
    if (method === 'POST' && path === '/api/tokens') {
      const raw = (await readJson(req)) as { name?: unknown; expires_in_days?: unknown };
      const name = typeof raw.name === 'string' ? raw.name.slice(0, 80) : undefined;
      const days = typeof raw.expires_in_days === 'number' && Number.isFinite(raw.expires_in_days) ? Math.floor(raw.expires_in_days) : undefined;
      if (days !== undefined && (days < 1 || days > 365)) {
        throw new DomainError('VALIDATION_ERROR', 'expires_in_days must be 1 to 365.', 'Use a value from 1 to 365.');
      }
      sendJson(req, res, services, 201, await services.createApiToken(user.id, { name, expires_in_days: days }));
      return;
    }
    {
      const m = /^\/api\/tokens\/([^/]+)$/.exec(path);
      if (m && method === 'DELETE') {
        await services.revokeApiToken(user.id, decodeURIComponent(m[1]!));
        sendJson(req, res, services, 200, { ok: true });
        return;
      }
    }

    // ---- catalog ----
    if (method === 'GET' && path === '/api/cities') {
      sendJson(req, res, services, 200, { cities: services.listCities() });
      return;
    }
    if (method === 'GET' && path === '/api/restaurants') {
      const q = url.searchParams;
      const numOrUndef = (k: string) => {
        const v = q.get(k);
        if (v === null || v === '') return undefined;
        const n = Number(v);
        if (!Number.isFinite(n)) throw new DomainError('VALIDATION_ERROR', `${k} must be a number.`, 'Fix the query parameter.');
        return n;
      };
      const input: any = {
        query: q.get('query') ?? undefined,
        cuisine: q.get('cuisine') ?? undefined,
        city: q.get('city') ?? undefined,
        veg: q.get('veg') === 'true' ? true : q.get('veg') === 'false' ? false : undefined,
        open_now: q.get('open_now') === 'true' ? true : undefined,
        max_price: numOrUndef('max_price'),
        min_rating: numOrUndef('min_rating'),
        max_eta_minutes: numOrUndef('max_eta_minutes'),
        spice_level: numOrUndef('spice_level'),
        page: numOrUndef('page') ?? 1,
        page_size: numOrUndef('page_size') ?? 10,
        diet: q.get('diet') ?? undefined,
        exclude_allergens: q.get('exclude_allergens') ? q.get('exclude_allergens')!.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
        max_total: numOrUndef('max_total'),
      };
      sendJson(req, res, services, 200, await services.searchRestaurants(user.id, input));
      return;
    }
    {
      const m = /^\/api\/restaurants\/([^/]+)\/menu$/.exec(path);
      if (m && method === 'GET') {
        const q = url.searchParams;
        const input: any = {
          restaurant_id: decodeURIComponent(m[1]!),
          include_unsafe: q.get('include_unsafe') === 'true',
          page: q.get('page') ? Number(q.get('page')) : 1,
          page_size: q.get('page_size') ? Number(q.get('page_size')) : 50,
        };
        sendJson(req, res, services, 200, await services.getMenu(user.id, input));
        return;
      }
    }

    // ---- group orders (host) ----
    if (method === 'POST' && path === '/api/group-orders') {
      const body = (await readJson(req)) as any;
      sendJson(req, res, services, 201, await services.createGroupOrder(user.id, body));
      return;
    }
    {
      const gl = /^\/api\/group-orders\/([^/]+)\/lock$/.exec(path);
      if (gl && method === 'POST') {
        sendJson(req, res, services, 200, await services.lockGroupOrder(user.id, decodeURIComponent(gl[1]!)));
        return;
      }
      const gp = /^\/api\/group-orders\/([^/]+)\/preview$/.exec(path);
      if (gp && method === 'POST') {
        const body = (await readJson(req)) as any;
        sendJson(req, res, services, 200, await services.previewGroupOrder(user.id, decodeURIComponent(gp[1]!), { replace_cart: body?.replace_cart === true }));
        return;
      }
      const gc = /^\/api\/group-orders\/([^/]+)\/confirm$/.exec(path);
      if (gc && method === 'POST') {
        const body = (await readJson(req)) as any;
        sendJson(req, res, services, 200, await services.confirmGroupOrder(user.id, decodeURIComponent(gc[1]!), {
          confirmation_id: typeof body?.confirmation_id === 'string' ? body.confirmation_id : undefined,
          acknowledge_high_value: body?.acknowledge_high_value === true,
        }));
        return;
      }
      const gu = /^\/api\/group-orders\/([^/]+)\/unlock$/.exec(path);
      if (gu && method === 'POST') {
        sendJson(req, res, services, 200, await services.unlockGroupOrder(user.id, decodeURIComponent(gu[1]!)));
        return;
      }
    }

    // ---- cart ----
    if (method === 'GET' && path === '/api/cart') {
      sendJson(req, res, services, 200, { ok: true, cart: await services.viewCart(user.id) });
      return;
    }
    if (method === 'POST' && path === '/api/cart/items') {
      const body = (await readJson(req)) as any;
      const cart = await services.addToCart(user.id, body);
      sendJson(req, res, services, 200, { ok: true, cart });
      return;
    }
    if (method === 'DELETE' && path === '/api/cart') {
      await services.clearCart(user.id);
      sendJson(req, res, services, 200, { ok: true, cart: await services.viewCart(user.id) });
      return;
    }

    // ---- orders ----
    if (method === 'POST' && path === '/api/orders/preview') {
      const body = (await readJson(req)) as any;
      sendJson(req, res, services, 200, await services.previewOrder(user.id, body));
      return;
    }
    if (method === 'POST' && path === '/api/orders') {
      const body = (await readJson(req)) as any;
      if (typeof body?.confirmation_id !== 'string') {
        throw new DomainError('CONFIRMATION_INVALID', 'confirmation_id is required.', 'Call preview_order first.');
      }
      const result = await services.placeOrder(user.id, {
        confirmation_id: body.confirmation_id,
        acknowledge_high_value: body.acknowledge_high_value === true,
      });
      sendJson(req, res, services, 201, result);
      return;
    }
    if (method === 'GET' && path === '/api/orders') {
      sendJson(req, res, services, 200, { orders: await services.listOrders(user.id) });
      return;
    }
    {
      const m = /^\/api\/orders\/([^/]+)\/events$/.exec(path);
      if (m && method === 'GET') {
        // EventSource cannot set headers: allow ?token= for this stream only
        let sseUser = user;
        void sseUser;
        const qt = url.searchParams.get('token');
        if (!bearer(req) && qt) {
          const u = await services.resolveToken(qt);
          if (!u) throw new DomainError('UNAUTHENTICATED', 'Invalid or expired token.', 'Log in again.');
          sseUser = u;
        }
        await handleSse(req, res, url, decodeURIComponent(m[1]!), sseUser);
        return;
      }
      const m2 = /^\/api\/orders\/([^/]+)\/cancel$/.exec(path);
      if (m2 && method === 'POST') {
        sendJson(req, res, services, 200, await services.cancelOrder(user.id, decodeURIComponent(m2[1]!)));
        return;
      }
      const m3 = /^\/api\/orders\/([^/]+)$/.exec(path);
      if (m3 && method === 'GET') {
        sendJson(req, res, services, 200, await services.trackOrder(user.id, decodeURIComponent(m3[1]!)));
        return;
      }
    }

    // ---- genie conversations (history grouped by conversation_id) ----
    if (path === '/api/conversations' && method === 'GET') {
      sendJson(req, res, services, 200, { conversations: await services.listConversations(user.id) });
      return;
    }
    {
      const m = /^\/api\/conversations\/([^/]+)$/.exec(path);
      if (m && method === 'GET') {
        sendJson(req, res, services, 200, await services.getConversation(user.id, decodeURIComponent(m[1]!)));
        return;
      }
      if (m && method === 'DELETE') {
        await services.deleteConversation(user.id, decodeURIComponent(m[1]!));
        sendJson(req, res, services, 200, { ok: true });
        return;
      }
    }

    // ---- genie chat state (not commerce; commerce still goes through MCP) ----
    if (path === '/api/agent/state' && method === 'GET') {
      const cid = url.searchParams.get('conversation_id') || 'default';
      sendJson(req, res, services, 200, await services.getAgentState(user.id, cid));
      return;
    }
    if (path === '/api/agent/state' && method === 'PUT') {
      const body = (await readJson(req)) as any;
      const cid = typeof body?.conversation_id === 'string' && body.conversation_id.trim() ? body.conversation_id.trim().slice(0, 80) : 'default';
      const state = body?.state && typeof body.state === 'object' ? body.state : {};
      const messages = Array.isArray(body?.messages) ? body.messages.filter((m: any) => m && typeof m.role === 'string' && typeof m.content === 'string') : [];
      await services.saveAgentState(user.id, cid, state, messages);
      sendJson(req, res, services, 200, { ok: true });
      return;
    }

    throw new DomainError('NOT_FOUND', 'Route not found.', 'Check the path and method.');
  }

  const server = http.createServer((req, res) => {
    route(req, res).catch((e) => {
      const err: DomainError = isDomainError(e)
        ? e
        : new DomainError('INTERNAL', 'Internal server error.', 'Retry the request. If it repeats, check the server logs.');
      console.error(JSON.stringify({ level: 'error', msg: 'unhandled_route_error', error: e instanceof Error ? e.message : String(e) }));
      if (!res.headersSent) sendError(req, res, services, err);
      else res.end();
    });
  });

  return server;
}

export function startTicker(services: Services) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await services.tickActiveOrders();
    } catch (e) {
      console.error(JSON.stringify({ level: 'error', msg: 'ticker_failed', error: e instanceof Error ? e.message : String(e) }));
    } finally {
      running = false;
    }
  }, 1000);
  timer.unref?.();
  return timer;
}
