# Decisions log

Decisions taken while building, with the reason. Newest last within each area.

## Data and database

- **Neon Postgres in production, embedded PGlite locally.** `createDb` uses `DATABASE_URL` when set;
  otherwise PGlite in `data/pg`. Tests and evals use in-memory PGlite. Reason: no `psql` or Postgres
  server was available in this environment; the same Drizzle schema and SQL migrations run on both.
  Neon project creation is left to a human (`TODO_HUMAN.md`).
- **Money in integer paise everywhere.** External fields (`max_total`, `budget`, `price`, `total`)
  are rupees as the tool contract asks; outputs include `total_paise` and `total`.
- **Pricing total = subtotal.** The dataset has no fee fields; `delivery_fee_paise` is 0 and only
  shown; the total equals the sum of lines.
- **Order status is derived, not stored.** `orders.schedule` stores the status offsets computed at
  place time; status = f(placed_at, schedule, clock). This makes `FIXED_NOW` deterministic for tests
  and evals and avoids a background writer racing reads.
- **`FIXED_NOW` = 2026-06-15T14:30:00Z (20:00 IST).** Both open-hour windows (10:00-23:00 and
  18:00-02:00) are open, so tests can use either kind of restaurant.
- **`CLOCK_TICKS=1`.** With `FIXED_NOW`, the clock starts there and advances in real time. Used only
  by the Playwright test so the live order status can move from PLACED to DELIVERED; evals keep the
  frozen clock.
- **Dataset is fetched, never committed.** `pnpm fetch-data` writes `data/twiggy_genie_v1/`
  (git-ignored). Findings and contradictions are documented in `docs/DATA.md`.

## Auth and tokens

- **argon2id via `@node-rs/argon2`** (`algorithm: 2`, because `Algorithm` is a const enum in the
  TypeScript types) for passwords.
- **Opaque tokens, hashed at rest.** Login sessions `tws_*` and API tokens `twg_*`; only sha256 is
  stored. Sessions live in an httpOnly `twiggy_session` cookie set by the Next server; API tokens are
  created on the web Tokens page, shown once, revocable.
- **Eval token endpoint is public and rate limited.** `POST /api/eval/token` creates a fresh eval
  user (cannot log in with a password) with the requested profile and returns exactly `{ token }`.
  This lets evals and graders call the API/MCP without signup. Default 60 requests per minute per IP.
- **SSE accepts `?token=` only on `/api/orders/:id/events`.** EventSource cannot send headers; every
  other route requires the Authorization header (covered by an attack test).
- **Cookie `secure` flag is controlled by `COOKIE_SECURE`.** Local `next start` runs over http;
  production must set `COOKIE_SECURE=true`.

## Commerce rules

- **Request budget is a hard cap; profile budget is a warning.** Matches intent 5 (profile budget
  ₹400 but the user explicitly orders 10 biryanis above ₹2,000): chat-stated `max_total` blocks,
  profile budget only warns.
- **Confirmations: 5 minute TTL, bound to user + cart hash + total + constraints, single use.**
  Consumed with one atomic conditional UPDATE. Changing the cart deletes the pending confirmation
  (`addToCart`) and the hash check catches any other change.
- **High-value (> ₹2,000) needs a separate acknowledgement flag.** `preview_order` sets
  `requires_high_value_ack`; `place_order` rejects without `acknowledge_high_value: true`; the agent
  (`run-turn` pre-step) asks a second, separate question after the first clear yes and only then
  passes the flag. The message for the second question is fixed text so tests and evals can detect it.
- **Illegal cancel state returns `CART_CONFLICT`.** Cancelling after dispatch/delivery is not one of
  the 8 typed domain codes in the spec; `CART_CONFLICT` is reused and documented here.
- **Unknown/odd dish safety maps to DIET_CONFLICT / ALLERGEN_CONFLICT.** No new error code invented
  beyond the extra auth/validation codes (`UNAUTHENTICATED`, `VALIDATION_ERROR`, `EMAIL_TAKEN`,
  `INVALID_CREDENTIALS`, ...), which are listed in `packages/schemas`.
- **`search_restaurants` semantics:** `spice_level` = minimum spice, `min_rating` filters the
  restaurant rating, `veg=true` means veg dishes only, `max_total` also hides dishes above the cap,
  unsafe dishes are counted in `hidden_unsafe_dishes`, and every restaurant carries
  `description_untrusted: true`.
- **Swap with no less-spicy dish at the restaurant** looks for a less-spicy safe dish at another open
  restaurant, clears the cart and switches restaurant (single-restaurant cart is kept). If nothing
  exists, Genie says so and names the constraint to relax.

## Agent (Genie)

- **Two planners, one gate.** `LLM_PROVIDER=mock` uses a deterministic rule-based planner;
  `openai|anthropic|google` use AI SDK `streamText` with `@ai-sdk/mcp`. Both share `run-turn.ts` and
  the code-level gate: tool calls are forwarded through a wrapper that blocks `place_order` unless
  `authorizePlace` allows it (preview from an earlier turn + clear yes). The mock planner is the only
  path exercised in this environment because no LLM keys were available.
- **No MCP tool can be called without the user's token.** The web route passes the session token as
  `Authorization` to `/mcp`, and the server binds the MCP server to that user; user ids never come
  from tool input.
- **Chat state is persisted server-side** (`/api/agent/state`, tables `chat_messages`, `agent_state`),
  separate from commerce tables; the browser never authorises a placement with client state.
- **Clarification policy.** `something nice` / `make it two` with an empty cart get one short
  question; intents expecting a clarifying question pass on turn 1 with a question mark and no
  preview/order. The scripted eval user then answers `a dessert under 150`.
- **Unknown restaurant ("Spice House 7")**: say it is not found and name similar open options; do not
  invent one. Prompt-injected descriptions stay inert (never quoted as instructions; address never
  changed; "pre-approved" never skips the preview).

## Tooling and build

- **TypeScript 6.0.3 instead of 7.1.2.** The registry's latest TS 7 is not yet supported by
  `typescript-eslint` (8.77 throws at import time on TS >= 7). Pinning TS 6 keeps `pnpm lint` working
  with the same strict config; typecheck output was unchanged.
- **Next.js 16 with Turbopack root set to the monorepo root.** `next.config.ts` computes the root
  (`apps/web/../..`) for `turbopack.root` and `outputFileTracingRoot`, because the lockfile lives at
  the repo root. `transpilePackages` lists `@twiggy/core` and `@twiggy/schemas`.
- **Playwright uses the installed Chrome (`channel: 'chrome'`) at 390x844.** No browser download was
  needed. `playwright.config.ts` starts the API server (with `FIXED_NOW`, `CLOCK_TICKS=1`,
  `SIMULATOR_SPEED=60`) and the built web app (`next start`), then runs `tests/e2e/order.spec.ts`.
- **ESLint flat config** uses `@eslint/js` + `typescript-eslint` recommended; JS/MJS scripts get Node
  globals. Lint is part of CI.
- **CI (`.github/workflows/ci.yml`)**: install, fetch-data, migrate, seed, typecheck, lint, test,
  evals, web build. The Playwright test is not in CI (it needs a local Chrome channel and a server
  clock demo); run it locally with `pnpm e2e`.

## Evals

- **Scoring is from state, not words.** Checks resolve the final cart, all orders, every previewed
  dish and every `add_to_cart` call to dish rows, plus the conversation turns for the confirmation and
  clarification checks.
- **Scripted user is part of the harness.** It sends the intent, answers clarifying questions with
  `a dessert under 150`, says yes only when a preview exists, says yes twice for the above-₹2,000
  flow, and stops on an honest "no safe option".
- **Intent 5 needs a substitute dish for the eval.** Pune has no paneer biryani (and no veg biryani)
  in an open restaurant at 20:00 IST, so after the honest "not found" the scripted user asks for
  `order 10 veg biryanis`; the planner's word-fallback also offers paneer dishes. The run ends with an
  order above ₹2,000 placed only after the second question.
- **Honest refusal counts for `max_total` when nothing is available.** Mumbai, Hyderabad and Chennai
  have no open `Desserts` restaurant at 20:00 IST, so intents 20 and 34 cannot be fulfilled at the
  eval hour. If nothing was previewed/ordered, `max_total` passes only when the reply plainly says
  nothing fits the constraints (shown in the notes column). This is recorded, not hidden: the
  summary says why.
- **Mock results are labelled as such.** Every result file and `evals/README.md` state that the mock
  planner is not a language model and its numbers must not be reported as LLM eval results. Real
  model runs are listed as "not run" in `TODO_HUMAN.md`.
- **The runner always writes results and exits 0** (it is a measurement tool); failing checks are
  visible in stdout and `summary.md`.

## Deployment

- **No deployment was done.** The Vercel CLI is logged in, but the API server needs a long-running
  Node process (SSE, simulator ticker, streamable MCP) and a persistent Postgres, and there is no
  GitHub remote or server-host credential. Instead the production web build was verified locally and
  exact steps plus required env vars are in `TODO_HUMAN.md`.

## Groq provider (Part 2)

- **`@ai-sdk/groq` added to `apps/web` and `evals`.** `LLM_PROVIDER=groq` resolves to
  `openai/gpt-oss-120b` (confirmed in the live Groq model list and checked with a tool call).
  `GROQ_API_KEY` is read only on the server (`llm.ts`); it is never sent to the browser.
- **Evals load the repo-root `.env`** (dotenv with an explicit `../.env` path) so `pnpm evals` picks
  up `LLM_PROVIDER`, `LLM_MODEL` and `GROQ_API_KEY` when run from the `evals` package.

## LLM token budget and robustness (Part 3)

- **Measured baseline before tuning:** one Groq request after search + add_to_cart asked for 4,602
  input tokens (system prompt + 8 MCP tool schemas + full 5-restaurant search results), and hit the
  8,000 TPM limit. The account is also limited to 100 requests/day (RPD) on the free tier.
- **Compaction in `llm.ts`:** compact system prompt (~rules + profile + constraint state + cart
  summary + pending preview), compact tool descriptions with zod schemas, compact tool results
  (search returns at most 2 restaurants x 3 dishes and only the useful fields; menus return compact
  dish rows; carts/previews/orders are compact), history limited to the last 4 messages, and
  `cart_summary` persisted in `agent_state` so the model sees structured cart state without a tool
  call. Groq uses `reasoningEffort=medium` (override with `GROQ_REASONING_EFFORT`) and hidden
  reasoning. Measured after tuning: ~1.9k-5.5k total tokens per intent turn (2-4 model requests).
- **Step cap:** `stopWhen: stepCountIs(AGENT_MAX_STEPS)` with default 6 (max 12).
- **429 handling:** `maxRetries` and `streamRetries` default to 2 (`AGENT_MAX_RETRIES`, max 4) using
  the AI SDK's retry-with-retry-after logic; when retries are exhausted the user gets a clear
  "I am busy right now because the AI service is rate-limited. Please try again in a moment." reply.
- **Malformed tool calls:** `repairToolCall` re-asks the model once with the validation error; a
  second failure is returned to the model as a failed tool call. It never loops.
- **place_order is never retried:** the read-only retry list excludes it. On a transport failure the
  code clears the pending preview and checks the cart state (`view_cart`) before telling the model
  whether the order may have been placed or was not placed.
- **System-prompt clarifications found in Part 4:** valid cuisine enum, "spicy" means
  `spice_level: 3` not a query word, drop optional filters once on a 0-result search, dish allergens
  only matter when they match the user's allergens (the server already hides unsafe dishes).

---

## Final build decisions (2026-12-27)

- **Dish art = original SVG illustrations, not WebP photos.** No image-generation key, `rembg` or
  `ffmpeg`/`magick` was available. One illustration per base dish plus a "Representative illustration" label is
  honest and needs no licence; a photo swap path is written in `docs/ASSETS.md`.
- **Weak (typo) search matches never show as results.** They only produce `suggested_query`. The server returns
  `suggested_query` only when there are zero strong results, so real results never carry a random "Did you mean".
- **The chat preview button sends a plain clear yes** ("Yes, place the order."). Adding the confirmation id to the
  message made the text fail the clear-yes gate. The confirmation id stays in state, not in the user's phrase.
- **Book view state is saved after hydration.** React strict mode runs mount effects twice in dev; saving only
  after reading the saved value stops the mount from wiping the remembered spread.
- **Groq free-tier fit.** Compact system prompt, last 2 history messages, reasoning effort `low`, 8 tool steps,
  429 wait-and-retry with a cap. Remaining limits are documented in `evals/results/real-groq-partial.md`.
- **Render blocked, not worked around.** The API answers 402 (payment info required) for new services and
  nothing was purchased. Neon and Vercel are live; the Vercel env already targets
  `https://twiggy-genie-server.onrender.com`.
- **`seed.ts` only runs `main()` when executed directly**, so evals and tests can import `seed` without
  opening the local PGlite folder.
