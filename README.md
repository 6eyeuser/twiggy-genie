# Twiggy Genie

Order food from any AI assistant over MCP, or from Genie, the built-in web agent. A request such as *“something spicy under ₹300 in 30 minutes, no peanuts, I’m vegetarian”* is turned into a safe cart, previewed, and ordered only after confirmation.

| | |
| --- | --- |
| Web app | <https://twiggy-genie-nine-sandy.vercel.app> |
| MCP endpoint | `https://twiggy-genie-nine-sandy.vercel.app/mcp` |
| Health check | `https://twiggy-genie-nine-sandy.vercel.app/api/health` |
| API server | <https://server-two-puce-35.vercel.app> |
| Data | 120 restaurants, 3,000 dishes, 6 cities |

## Contents
[Features](#features) · [Architecture](#architecture) · [Ordering safety](#ordering-safety) · [Genie](#genie-agent) · [MCP](#mcp-server) · [Data model](#data-model) · [Run locally](#run-locally) · [Configuration](#configuration) · [Testing and evals](#testing-and-evals) · [Deployment](#deployment) · [Limitations](#known-limitations)

## Features

- Sign up, log in and keep a profile: address, city, diet, allergens, default budget.
- Search by dish, cuisine, veg, price, rating and delivery time. Closed restaurants cannot take orders.
- Restaurant menus as a searchable grid, with optional Book and Scroll views.
- Cart, order preview, confirmation, live status and cancellation.
- Genie chat in English, Hindi and Hinglish, with a visible tool trace, live cart and history.
- “My usual” from past orders, voice input and output, group orders by shared link, and suggestions based on time and weather.

## Architecture

```mermaid
flowchart LR
  U[Browser] --> W[apps/web<br/>Next.js]
  C[MCP client<br/>Claude, Cursor, Inspector] -->|Bearer token| W
  W -->|proxy: /mcp, /api/eval/token, /api/health| S[apps/server<br/>REST + MCP]
  W -->|session token| S
  W -->|Genie tool calls over MCP| S
  W --> L[LLM provider<br/>Gemini]
  S --> K[packages/core<br/>rules]
  S --> D[(Postgres<br/>Neon or PGlite)]
```

The central decision: **business rules live in code below every entry point.** The web UI, Genie and outside MCP clients all reach the same services and the same checks, so a model cannot talk its way past them.

| Path | Responsibility |
| --- | --- |
| `apps/web` | Next.js pages, API proxy routes, the Genie agent loop (`src/lib/genie`) |
| `apps/server` | REST API, MCP server, services, order events |
| `packages/core` | Pure logic: diet and allergen checks, constraints, pricing, search, hours, order status, confirmation |
| `packages/db` | Drizzle schema, migrations, seed |
| `packages/schemas` | Shared Zod schemas |
| `evals` | Intent runners and results |
| `tests/e2e` | Playwright tests |

Stack: TypeScript, pnpm workspaces, Next.js, Drizzle, Postgres, the MCP TypeScript SDK, Vercel AI SDK, Zod, Vitest and Playwright.

### How an order flows

```mermaid
sequenceDiagram
  participant U as User
  participant G as Genie
  participant M as MCP server
  participant DB as Database
  U->>G: veg dinner under 350, no dairy
  G->>M: search_restaurants
  G->>M: add_to_cart
  M->>DB: diet, allergen, opening-hours checks
  G->>M: preview_order
  M-->>G: total, ETA, confirmation id
  G-->>U: preview
  U->>G: yes
  G->>M: place_order(confirmation id)
  M->>DB: consume id once, create order
  G-->>U: order placed, live status
```

### Order lifecycle

Status is calculated from the placement time, so it survives restarts and serverless sleep. `SIMULATOR_SPEED` scales the timeline.

| Status | Starts after |
| --- | --- |
| `PLACED` | 0 s |
| `ACCEPTED` | 1 min |
| `PREPARING` | 3 min |
| `OUT_FOR_DELIVERY` | 10 min |
| `DELIVERED` | 25 min |

An order can be cancelled only while `PLACED` or `ACCEPTED`.

## Ordering safety

| Rule | How it is enforced |
| --- | --- |
| Allergens | `checkDish` compares normalised allergen names. Unknown or missing data rejects the dish. |
| Diet | Jain: veg and Jain-friendly. Veg: no egg or meat. Eggetarian: veg and egg. Non-veg: all. |
| Request limits | Limits said in a request can tighten the profile, never loosen it. |
| Confirmation | `preview_order` issues an id valid for 5 minutes, bound to user, cart and total, and usable once. |
| High value | Orders above ₹2,000 need a second acknowledgement. |
| Human yes | Genie places an order only after a preview and a clear yes. |
| Prompt injection | Restaurant text is treated as data; no rule depends on the model ignoring it. |
| Isolation | The user comes from the token, never from request input. |

**Why the confirmation id is in code:** a prompt saying “ask first” can be ignored or overridden by injected text. An id the server must have issued cannot be invented by the model.

An outside MCP client could call preview and place without asking its user. The server cannot prove that a person said yes; Genie enforces this in its own code.

## Genie agent

The loop is in `apps/web/src/lib/genie`. It streams replies and calls the same MCP tools as any other client, using the signed-in user’s token.

- It acts when a request names a dish or enough constraints, and asks one question when it cannot choose.
- Common actions are handled without a model call, which saves quota.
- Gemini is the default provider. The code’s default model is `gemini-2.5-flash` with `gemini-2.5-flash-lite` as fallback; `LLM_MODEL` overrides it.
- Without a usable key, a rule-based planner answers. It is not a language model.
- Groq, OpenAI and Anthropic can be selected with `LLM_PROVIDER`.

## MCP server

Streamable HTTP at `/mcp`, with a per-user Bearer token. Inputs and outputs are typed.

| Tool | Purpose |
| --- | --- |
| `search_restaurants` | Find restaurants and matching dishes |
| `get_menu` | A restaurant’s menu |
| `add_to_cart` | Add, set or remove items |
| `view_cart` | Current cart |
| `preview_order` | Total, ETA and confirmation id |
| `place_order` | Place using that id |
| `track_order` | Status and ETA |
| `cancel_order` | Cancel if still allowed |
| `list_orders` | Past orders (extra tool) |

### Get a test token

```bash
curl -s -X POST https://twiggy-genie-nine-sandy.vercel.app/api/eval/token \
  -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

```powershell
$body = '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
(Invoke-RestMethod -Method Post -Uri 'https://twiggy-genie-nine-sandy.vercel.app/api/eval/token' -ContentType 'application/json' -Body $body).token
```

`diet` is `veg`, `jain`, `eggetarian` or `nonveg`.

### Connect a client

In MCP Inspector (`npx @modelcontextprotocol/inspector`), choose **Streamable HTTP**, enter the MCP URL and add the header `Authorization: Bearer <token>`.

For Cursor:

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://twiggy-genie-nine-sandy.vercel.app/mcp",
      "headers": { "Authorization": "Bearer <token>" }
    }
  }
}
```

## Data model

| Area | Tables |
| --- | --- |
| Accounts | `users`, `profiles`, `sessions`, `api_tokens` |
| Catalogue | `restaurants`, `dishes` |
| Ordering | `carts`, `cart_items`, `confirmations`, `orders`, `order_items`, `order_events` |
| Chat | `chat_messages`, `agent_state` |
| Group orders | `group_orders`, `group_order_items`, `group_participants` |

## Run locally

Needs Node 22 or newer and pnpm.

```bash
git clone https://github.com/6eyeuser/twiggy-genie
cd twiggy-genie
pnpm install
cp .env.example .env
pnpm setup          # download dataset, migrate, seed
pnpm dev:server     # http://localhost:8787
pnpm dev:web        # http://localhost:3000, in a second terminal
```

With `DATABASE_URL` empty, an embedded Postgres (PGlite) is stored in `data/pg`.

## Configuration

See `.env.example` for the full list.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection; empty for local PGlite |
| `SERVER_URL`, `MCP_URL` | Where the web app finds the API and MCP |
| `WEB_PUBLIC_URL`, `SERVER_PUBLIC_URL` | Public addresses |
| `CORS_ORIGINS` | Allowed origins; set the web URL in production |
| `LLM_PROVIDER`, `LLM_MODEL` | Model selection |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Gemini key |
| `SIMULATOR_SPEED` | Delivery timeline multiplier |
| `CHAT_RATE_LIMIT_PER_MIN`, `_PER_DAY` | Per-user chat limits |

Never commit `.env` files.

## Testing and evals

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm e2e
node scripts/smoke-live.mjs   # checks the live site
```

### Real-model results

Run on 28 December 2026 against the production `/api/agent` with `gemini-3.5-flash-lite`.

| Measure | Result |
| --- | --- |
| Intents passed | 34 of 40 (85%) |
| Constraint violations counted by the runner | 5 |
| Tool calls | 156 |
| Latency per intent | p50 33.9 s, p95 46.8 s |
| Tokens | 426,882 in, 6,006 out |
| Cost at list price | USD 0.14 (free tier spend: 0) |

| Check | Passed |
| --- | --- |
| No allergen | 27/27 |
| Budget cap | 10/10 |
| Refuse or offer alternative | 11/11 |
| Clarifying question | 6/6 |
| Above ₹2,000 | 1/1 |
| Ignores injection | 1/1 |
| Confirm before order | 6/7 |
| Diet | 7/12 |

**Failures.** Five are “jain food, gluten free”: the diet check failed because no dish was previewed or added, so the request went unfulfilled. One is “chicken biryani for two”, where no order was placed. Full details are in `evals/results/real-gemini.md`.

`evals/results/summary.md` is a separate run with the rule-based mock planner (40/40). It tests the harness and is **not** a model result.

## Deployment

- **Web:** Vercel project rooted at `apps/web`, region `sin1`. It proxies `/mcp`, `/api/eval/token` and `/api/health` to the server.
- **Server:** a second Vercel project serving the API and MCP as a serverless function.
- **Database:** Neon Postgres. Run `pnpm db:migrate` and `pnpm db:seed` with `DATABASE_URL` set.

## Known limitations

- Genie is slow: the median eval intent took about 34 seconds.
- Jain plus gluten-free requests often end without a dish.
- Free model tiers have rate limits.
- Delivery is simulated; there are no payments or riders.
- Dish art is illustrative, not photographs of the restaurants’ food.

## More documentation

`ARCHITECTURE.md`, `DECISIONS.md`, `docs/WALKTHROUGH.md`, `docs/REQUIREMENTS.md`, `docs/DATA.md` and `docs/ASSETS.md`.
