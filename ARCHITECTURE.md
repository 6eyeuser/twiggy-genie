# Architecture

## Shape of the system

```
Browser (phone-first)                         Next.js server (apps/web)                   API server (apps/server)
┌──────────────────────────┐   cookies      ┌──────────────────────────────┐  Bearer      ┌──────────────────────────┐
│ /login /signup /profile  │ ─────────────► │ /api/auth/* /api/me /api/cart│ ───────────► │ auth (argon2id, sessions) │
│ /tokens  /chat           │                │ /api/tokens /api/orders ...  │              │ commerce services         │
│  messages, tool trace    │ ◄── SSE ────── │ /api/agent  (streamText /    │ ── MCP ────► │ /mcp  (8 tools)           │
│  cart panel, preview     │   (agent +    │   mock planner + code gate)  │  (HTTP)      │ /api/orders/:id/events SSE│
│  live order status       │   order SSE)  │ /api/orders/:id/stream (SSE) │              │ simulator ticker          │
└──────────────────────────┘                └──────────────────────────────┘              └───────────┬──────────────┘
                                                                                                       │ Drizzle
                                                                                           Postgres (Neon) or
                                                                                           PGlite (data/pg)
```

One server process holds the commerce logic and the MCP endpoint. The web app never talks to the
database. The agent reaches commerce **only through MCP tools** with the logged-in user's bearer
token, so every tool call is authenticated and constraint-filtered on the server.

## Monorepo

| package | responsibility |
| --- | --- |
| `packages/schemas` | zod input/output schemas for REST and all 8 MCP tools, enums, error codes |
| `packages/core` | pure domain rules: `checkDish` (diet/allergen), constraints merge, pricing, ETA, opening hours, confirmation validity, cart hash, order status schedule |
| `packages/db` | Drizzle schema, SQL migrations, seed (zod-validated, idempotent), PGlite/Postgres client |
| `apps/server` | config/clock, services (auth, tokens, cart, preview, orders, agent state), HTTP router, MCP handler, SSE, ticker |
| `apps/web` | Next.js UI, thin API proxies, `/api/agent` route, Genie engine (`src/lib/genie`: gate, MCP session, mock planner, LLM path) |
| `evals` | 40-intent runner with scripted user, DB-state scoring, results files |
| `tests/e2e` | Playwright phone-width full-order test |

## Data model (Drizzle)

`users`, `profiles` (city + centroid, address, diet, allergens, default budget), `sessions` (sha256 of opaque
token), `api_tokens` (sha256, scopes, expiry, last_used, revoked), `restaurants`, `dishes`, `carts`
(one active cart per user, restaurant lock, carried request constraints), `cart_items`,
`confirmations` (id, user, cart hash, total, expires_at, consumed_at), `orders` (status is derived from
placed_at + schedule jsonb, never stored as a mutable column), `order_items`, `order_events`,
`chat_messages`, `agent_state` (per conversation: constraint state, pending preview, last order).

Money is stored as integer paise. External tool/API fields `max_total`, `budget`, `price`, `total` are
rupees; outputs carry both `total_paise` and `total`.

## Invariants and where they are enforced

| # | rule | enforced in |
| --- | --- | --- |
| 1 | diet/allergen safety on every dish | `core/checkDish`; search hides unsafe dishes; `add_to_cart` and `place_order` re-check; `place_order` re-verifies each line |
| 2 | profile constraints persist; chat can only tighten | `profiles` + cart constraint columns; `gate.parseRequestConstraints` / `tightenStateConstraints`; `run-turn.mergeToolConstraints` injects stricter constraints into tool args |
| 3 | request budget (`max_total`) is a hard cap | search hides above-cap dishes; cart/preview/place check `BUDGET_EXCEEDED` |
| 4 | cart holds one restaurant | `services.addToCart` refuses a different restaurant (`CART_CONFLICT`) |
| 5 | closed/`is_open:false` restaurants take no orders | `isRestaurantOpenAt` on search, add, preview, place |
| 6 | high value (> ₹2,000) needs a second, separate confirmation | `core.needsHighValueAck`; `placeOrder` requires `acknowledge_high_value: true`; `run-turn` pre-step turns the first "yes" into the second question; the mock planner and LLM tool runner only pass the flag in that round |
| 7 | order only after preview + clear yes | `confirmations` row bound to user + cart hash + total + constraints, 5 min TTL, single-use atomic UPDATE; `gate.authorizePlace` requires preview from an EARLIER turn and a clear yes message; cart change voids the confirmation |
| 8 | agent cannot bypass the gate by calling `place_order` itself | `run-turn.ts` wraps every tool call: `place_order` is only forwarded when `authorizePlace` allows it; blocked calls are shown in the trace as BLOCKED |
| 9 | untrusted restaurant text is data | descriptions returned with `description_untrusted: true`; agent prompts frame them as data; tests prove injection text never changes address or skips confirmation |
| 10 | delivery address/ETA from restaurant + profile | `core/estimateEta`; stored on the order; re-derived at place time |

Also: step cap and retries for the agent (`run-turn`, default caps), bounded request bodies
(`MAX_BODY = 256 KB`), CORS allow-list, rate limit on `POST /api/eval/token` (per IP, default 60/min).

## Genie engine (`apps/web/src/lib/genie`)

- `mcp-session.ts`: opens an MCP client (`@ai-sdk/mcp`, HTTP transport, no retries, bearer token) to
  `/mcp`; wraps `callTool` into `{ ok, data } | { ok: false, error }`.
- `gate.ts`: `isClearYes` / `isClearNo` (strict phrase lists; "yes but make it two" is not a yes),
  `parseRequestConstraints`, `tightenStateConstraints`, `constraintArgs`, `authorizePlace`.
- `run-turn.ts`: one conversation turn. It owns constraint persistence, the high-value pre-step of
  invariant 6, the gated `callTool` (invariant 8), a step cap, bounded retries for read tools, state
  updates (`pending_preview`, `last_order_id`, ...), events for streaming, and always returns a reply.
- `mock-planner.ts`: deterministic planner used when `LLM_PROVIDER=mock`. Handles clear yes/no,
  restaurant-by-name, clarification, swap for less spicy (same restaurant or another open one),
  "make it two", "remove X", skip-preview requests (refused: preview still shown), cancel/track,
  search with fallbacks (allergen-free alternative, word fallback such as "paneer biryani" -> "paneer").
- `llm.ts`: provider resolution (Groq, OpenAI, Anthropic, Google, optional base URL) and the LLM tool
  loop via AI SDK `streamText`; tool calls go through the same gated wrapper, so the model cannot
  place an order without the code gate. Groq uses `@ai-sdk/groq` with `openai/gpt-oss-120b`.

`/api/agent` (Next route) loads the user's profile and persisted chat state from the server, runs a
turn, streams SSE events (`text`, `tool`, `preview`, `cart`, `order`, `state`, `error`, `done`), and
saves history + state back through `PUT /api/agent/state`. Commerce data is never trusted from the
client.

## Orders and live status

`preview_order` inserts a `confirmations` row. `place_order` consumes it atomically, writes the order
with a `schedule` built from `placed_at` and base offsets 0 / 60 / 180 / 600 / 1500 seconds scaled by
`SIMULATOR_SPEED`, clears the cart, and emits an in-process event. `startTicker` polls active orders
and emits `order-status` events; `GET /api/orders/:id/events` streams the current order on connect and
on each change (heartbeat every 15 s). Order status is always computed from the clock, so
`FIXED_NOW` is deterministic in tests and evals; `CLOCK_TICKS=1` starts at `FIXED_NOW` and ticks in
real time for the Playwright demo (delivered in ~25 s at speed 60).

## Auth

- Passwords: argon2id (`@node-rs/argon2`).
- Login sessions: opaque `tws_...` tokens, sha256 stored in `sessions`, 7 day TTL, in an httpOnly
  `twiggy_session` cookie set by the Next server.
- API tokens: `twg_...` created on the tokens page, sha256 in `api_tokens`, shown once, revocable,
  default 90 day TTL, accepted as Bearer on REST and MCP.
- Eval tokens: `POST /api/eval/token` (public, rate limited per IP) creates a fresh eval user with
  the given diet/allergens/city/budget and returns `{ token }`; the token works as a Bearer token and
  that user cannot log in with a password.
- SSE accepts `?token=` only on `/api/orders/:id/events`; every other route requires the header
  (tested). The Next SSE proxy adds the cookie's bearer server-side.

## Not deployed: target topology

Deployed shape needs three pieces: Postgres (Neon) via `DATABASE_URL`; the API server on a
long-running Node host (SSE + ticker + MCP streamable HTTP do not fit an ephemeral serverless
function); the Next app on Vercel with `SERVER_URL`, `MCP_URL`, `LLM_PROVIDER`, provider key, and
`COOKIE_SECURE=true`. Steps are in `TODO_HUMAN.md`.

---

## Final build additions (2026-12-27)

- **Design system**: one token block in `apps/web/src/app/globals.css`; components in `apps/web/src/components`
  (`Genie`, `DishArt`, `MealCards`, `MenuBook`, `MenuScroll`, `Kit`, `AuthForm`, `Nav`, `MobileNav`, `Footer`,
  `GenieFab`). Old dark-theme components were removed.
- **Restaurant data**: `GET /api/restaurants/[id]/menu` now also returns an `eta_minutes` for the restaurant.
- **Discover**: `DiscoverClient` calls `/api/restaurants`, `/api/suggestions` (Open-Meteo + IST time bucket),
  `/api/me`, `/api/orders` (for "Your usual"). Filters are written to the URL with `router.replace` only when
  the query actually changes.
- **Book/Scroll**: pure client components. Book state (open/spread) is saved per restaurant in `localStorage`
  after hydration. Scroll maps window scroll to a horizontal transform inside a `position: sticky` stage; mobile
  uses a horizontal scroll-snap track; `prefers-reduced-motion` renders a plain list.
- **Dish page**: `DishClient` reads the menu with `include_unsafe=true`, marks each dish with the same
  `checkDish` from `@twiggy/core`, and locks unsafe dishes (visible reason, cannot be added).
- **Chat UI**: `ChatClient` consumes the agent SSE stream (`text`, `tool`, `cards`, `preview`, `cart`, `order`,
  `mode`, `error`, `done`). Card "Add to cart" calls `/api/cart/items` directly and shows "Replace cart?" on 409.
  `/api/agent/state` was added as a read proxy so history loads on mount.
- **LLM path**: compact system prompt, last 2 history messages, reasoning effort `low` by default, 8-step cap,
  429 wait-and-retry wrapper around the Groq fetch, bounded `AGENT_MAX_RETRIES=1`. Evals runner accepts `ONLY=`
  and the seed module now only runs `main()` when executed directly (so evals/tests can import it).
- **Deploy target**: Vercel project `twiggy-genie` with root directory `apps/web` and framework Next.js; Neon
  Postgres; Render web service `twiggy-genie-server` (not yet created, see `TODO_HUMAN.md`).
