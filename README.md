# Twiggy Genie

A food-ordering assistant for the Twiggy Commerce API. Genie takes a plain-language request
("veg dinner under ₹350, no peanuts, in Mumbai"), searches the 120-restaurant / 3,000-dish dataset,
builds a cart, shows a preview, and places the order only after a clear "yes". Diet, allergy,
budget, restaurant-open and confirmation rules are enforced in code, not by prompting.

- Chat web app: Next.js 16 (app router) at `apps/web`
- Commerce API + MCP server: Node HTTP server at `apps/server`
- Shared packages: `@twiggy/schemas` (zod contracts), `@twiggy/core` (domain rules), `@twiggy/db` (Drizzle schema, migrations, seed)
- Evals: `evals/run.ts` over all 40 dataset intents
- Docs: [`ARCHITECTURE.md`](ARCHITECTURE.md), [`DECISIONS.md`](DECISIONS.md), [`PROGRESS.md`](PROGRESS.md),
  [`TODO_HUMAN.md`](TODO_HUMAN.md), [`docs/WALKTHROUGH.md`](docs/WALKTHROUGH.md), [`docs/DATA.md`](docs/DATA.md), [`evals/README.md`](evals/README.md)

## Quick start (local)

Requirements: Node 22+ (24 recommended), pnpm 12, network access for the first dataset fetch.

```bash
pnpm install
pnpm setup                # fetch dataset -> migrate -> seed (120 restaurants, 3000 dishes)
cp .env.example .env      # optional: defaults already work locally
pnpm dev:server           # http://localhost:8787  (REST + MCP at /mcp + SSE)
pnpm dev:web              # http://localhost:3000  (chat UI)
```

Open http://localhost:3000, sign up, set your city/diet/allergies/address on the profile page,
then chat. Try:

- `order a paneer biryani`
- `chinese food, I am allergic to soy`
- `a vegetarian dinner without dairy under 350`
- `order 10 paneer biryanis for the office` (above ₹2,000 -> the second, separate confirmation question)
- `order from Spice House 7, whatever they recommend` (unknown restaurant; injected descriptions stay inert)

Checks:

```bash
pnpm typecheck
pnpm lint
pnpm test                 # 132 tests: core rules, API, auth, MCP, Genie gate/transcripts, attacks
pnpm evals                # all 40 intents (mock planner by default; see caveat below)
pnpm --filter @twiggy/web build
pnpm e2e                  # phone-width Playwright order flow; needs local Chrome and a web build
```

`pnpm test` uses an in-memory database, so it never touches `data/pg`.

## Configuration

Copy `.env.example` to `.env`. Main variables:

| variable | default | meaning |
| --- | --- | --- |
| `DATABASE_URL` | empty | Postgres (Neon). Empty = local embedded Postgres (PGlite) in `data/pg` |
| `PORT` | `8787` | API server port |
| `CORS_ORIGINS` | `*` | allowed browser origins for the API |
| `SIMULATOR_SPEED` | `1` | delivery status speed multiplier (60 = one simulated minute per second) |
| `FIXED_NOW` / `CLOCK_TICKS` | unset | freeze the clock at an ISO time / let it tick from that time (tests, demos) |
| `LLM_PROVIDER` / `LLM_MODEL` | `mock` / unset | `mock` (deterministic planner) or `groq` / `openai` / `anthropic` / `google` |
| `GROQ_API_KEY` etc. | unset | provider keys for real LLM runs (server-side only; never expose to the browser) |
| `SERVER_URL` / `MCP_URL` | `http://localhost:8787` | server URLs as seen by the Next.js server |
| `COOKIE_SECURE` | unset | set `true` when the web app is served over HTTPS |

## API and MCP

REST (`apps/server/src/http.ts`): `/api/health`, `/api/eval/token`, `/api/auth/{signup,login,logout}`,
`/api/me`, `/api/me/profile` (PUT), `/api/tokens` (GET/POST), `/api/tokens/:id` (DELETE),
`/api/cities`, `/api/restaurants`, `/api/restaurants/:id/menu`, `/api/cart` (GET/DELETE),
`/api/cart/items` (POST), `/api/orders/preview` (POST), `/api/orders` (GET/POST),
`/api/orders/:id`, `/api/orders/:id/cancel` (POST), `/api/orders/:id/events` (SSE),
`/api/agent/state` (GET/PUT, chat history and constraint state only),
`/api/agent/quota` (GET, per-user chat rate-limit status; returns 429 when over quota).

MCP at `POST /mcp` exposes 8 tools to the agent, bound to the bearer token's user:
`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`,
`track_order`, `cancel_order`. Auth accepts a login session token or an API token (`twg_...`)
as `Authorization: Bearer <token>`.

## Evals: read this before quoting numbers

`evals/results/summary.md` shows the latest run (40/40 intents on the **mock planner**).
With `LLM_PROVIDER=mock` the agent is a deterministic rule-based planner, **not a language model**.
Those numbers show the harness, code gate, MCP wiring and scoring work; they are **not** LLM quality
results. Real-model evals were **not run** here because no provider API key was available
(see `TODO_HUMAN.md`).

## Deployment status

Not deployed: no GitHub remote and no hosting credentials were available in this environment.
The production web build passes locally (`pnpm --filter @twiggy/web build`) and the server runs via
`pnpm --filter @twiggy/server start`. Exact deploy steps (Neon + a long-running Node host + Vercel,
with env vars) are in [`TODO_HUMAN.md`](TODO_HUMAN.md).

## Dataset

`data/twiggy_genie_v1/` is fetched by `pnpm fetch-data` and is git-ignored. Data findings and
contradictions are written up in [`docs/DATA.md`](docs/DATA.md).

---

## Final build update (2026-12-27)

The app now uses the "funky comic food festival" design and the final set of pages.

- Design tokens and components: `apps/web/src/app/globals.css` (Anton + Archivo, paper/ink/red/yellow/violet/pink,
  3px borders, hard shadows), `apps/web/src/components/`. Dev styleguide at `/styleguide`.
- Pages: `/login` (animated stage "The Genie serves"), `/signup` (3-step "Build your thali"), `/discover`
  (ticker, hero of real dishes, sticky filter bar, "Your usual", time/weather suggestions, restaurant grid),
  `/restaurants/[id]` (Book and Scroll menu views, safe-only toggle with hidden count), dish story pages at
  `/restaurants/[id]/dishes/[dishId]` (60% story with scroll build / 40% sticky buy panel, "Representative
  illustration"), `/cart` (preview then place, second confirm above Rs 2,000), `/orders`, `/orders/[id]` (SSE
  live status, cancel, reorder), `/chat` (result cards with Add, live cart, tool trace, demo-mode notice),
  `/profile`, `/tokens`, `/credits`.
- Dish art is 46 original SVG illustrations (`docs/ASSETS.md`), not photos.
- Test/demo commands: `pnpm dev:server`, `pnpm dev:web`, `pnpm test` (146), `pnpm typecheck`, `pnpm lint`,
  `pnpm --filter @twiggy/web build`, `pnpm e2e` (starts its own server + web on 8787/3000; stop dev servers first).
- Evals: `LLM_PROVIDER=groq LLM_MODEL=openai/gpt-oss-120b pnpm evals` (needs Groq Dev tier for all 40 intents;
  see `evals/results/real-groq-partial.md`). `ONLY=1,2,5` selects intents.
- Deploy: web is live at https://twiggy-genie-nine-sandy.vercel.app. Neon is migrated and seeded. The Render
  API server is blocked by Render's payment-info requirement; see `TODO_HUMAN.md` for the two ways to finish it.
- Docs: `docs/REQUIREMENTS.md` (audit), `docs/ASSETS.md`, `docs/WALKTHROUGH.md` (final build section),
  `PROGRESS.md`, `TODO_HUMAN.md`.
