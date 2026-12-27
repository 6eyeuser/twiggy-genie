# Final build requirements audit (2026-12-27)

Short audit of the "Twiggy Genie: final build" spec, Parts 1-9. Each line says what exists and how it was
checked. Anything not done is listed in `TODO_HUMAN.md`.

## Part 1 - bug fixes and real chat

| requirement | state | evidence |
| --- | --- | --- |
| root `.env` read by next dev (GROQ + LLM_MODEL) | done | `apps/web/next.config.ts` loads root `.env` with dotenv; `pnpm evals` loads it in `evals/run.ts` |
| `LLM_PROVIDER=groq`, `LLM_MODEL=openai/gpt-oss-120b`, mock is tests-only | done | `apps/web/src/app/api/agent/route.ts` defaults to groq when `GROQ_API_KEY` is set; mock planner is used only when explicitly set (tests, e2e) |
| visible "demo mode" notice when mock/no key | done | `mode` event from `run-turn`; `ChatClient` shows a yellow notice and a banner; tested in build and visible in screenshots when provider=mock |
| Delhi not-found bug: closed hours, query parsing, stale constraints, honest reasons | done | `searchRestaurants` returns `diagnostics` (city count, open_now_count, closed_matching_restaurants, next_open_time); `diagnostics` is passed to the model; constraints reset for independent requests, follow-ups only tighten |
| header: server-resolved auth, one state, no flicker, protected routes, logged-in users away from /login,/signup | done | `layout.tsx` resolves `me` + cart count on the server; `middleware.ts` redirects; `/` redirects; e2e checks avatar and no Login link |
| chat create/edit/track/cancel via MCP; cancel asks once; only PLACED/ACCEPTED | done | `run-turn.ts` deterministic cancel flow + gate in `callTool`; unit tests in `apps/web/test`; e2e cancels through UI in order detail |
| 429 retry-after + "busy, try again"; never retry place_order blindly | done | agent route returns 429 + retry-after; ChatClient shows "Genie is busy ... try again in N minutes"; Groq fetch wrapper waits on 429 (bounded) and still reports busy if it fails; `place_order` is gated and not retried by the loop |
| Appendix H: fuzzy/Hinglish search, "Did you mean X?", result cards from tool data with Add calling add_to_cart, follow-ups, cart conflict, scope guard | done | `packages/core/src/search.ts` + `services.ts`; `cards` event; Add button calls `/api/cart/items` directly with a "Replace cart?" modal; scope guard in `scope.ts` and prompt; tests in `apps/server/test` and `packages/core/test` |

Real-model chat run: **partial**. See `evals/results/real-groq-partial.md` and `TODO_HUMAN.md`.

## Part 2 - design system, mascot, styleguide

- Tokens in `apps/web/src/app/globals.css`: paper `#FFF6E5`, ink `#080808`, red `#F32920`, yellow `#FFBF32`,
  violet `#7B3FE4`, pink `#FF7AB6`; Anton + Archivo via Fontsource; 3px borders, 6/4/2px hard shadows,
  radius 16/12/full; type scale 14/16/20/28/40/64 (64->40 mobile); space 4/8/12/16/24/32/48/64; 1200px content.
- Genie mascot (`components/Genie.tsx`) with poses idle, waving, thinking, happy, sorry.
- `/styleguide` dev-only page (404 in production).
- Auth layout 55% animation / 45% form (max 420px), 180px banner on mobile, login loop ~8s with reactions
  (look right, cover eyes, peek, shake, leave, shrug), signup 3 steps "Build your thali" with progress.
- Old dark-theme components were deleted.

## Part 3 - pages

All pages exist and were loaded in a real browser (Chrome via Playwright):
`/login`, `/signup`, `/discover`, `/restaurants/[id]`, `/restaurants/[id]/dishes/[dishId]`, `/cart`,
`/orders`, `/orders/[id]` (SSE), `/chat`, `/profile`, `/tokens`, `/styleguide`, `/credits`.
Screenshots: `docs/screenshots/` at 1440x900 and 375x812 / 390x844.

## Part 4 - Book and Scroll menu views

- Book: cover, contents, category spreads (4 dishes per page), colour tabs on the right edge, 3D page turn, drag
  to turn, zoom, Fan view, arrow keys, Escape, returning from a dish reopens the same spread (localStorage, safe
  under React strict mode hydration).
- Scroll: pinned stage with vertical scroll mapped to horizontal movement, one dish per 60vh, art then name then
  details animation, progress bar, category jump chips, Back to top, mobile horizontal snap swipe, reduced-motion
  plain list.
- Safe-only toggle with hidden count on both views; locked dishes show the reason and cannot be added.

## Part 5 - dish art and dish pages

- 46 base dishes have one reviewed config each (`lib/dishConfig.ts`): category, build animation, stage colour,
  one honest line, decorative parts.
- Dish pages: 60% story / 40% sticky buy panel, scroll-built stage with parts + steam, 5 story beats, variant
  chips, quantity, add / order now, related dishes, mobile add bar. Label says **"Representative illustration"**.
- Deviation: assets are original SVG illustrations drawn in code (`DishArt.tsx`), not WebP photos. See
  `docs/ASSETS.md`.

## Part 6 - audit and evals

- This file. Real Groq evals were started but hit the free-tier limits (TPM 8000 and RPD 100). Partial result and
  root cause are recorded in `evals/results/real-groq-partial.md`.

## Part 7 - quality, tests, screenshots

- `pnpm typecheck` pass, `pnpm lint` clean, `pnpm test` 146 passed (11 files), `pnpm --filter @twiggy/web build`
  pass, `pnpm e2e` 3 passed (40.1 s) in one run: order flow at phone width, menu book/scroll/dish, reduced motion.
- Two review rounds were done on the live UI screenshots: first round fixed the auth scene SVG transforms, the
  chat layout CSS, the unstyled default text input, missing menu ETA, and Discover's URL replace race; second
  round fixed chat result suggestion noise (`suggested_query` only when 0 results), the chat confirm message
  (clear yes must be a plain yes), and book state persistence.
- Screenshots in `docs/screenshots/`.

## Part 8 - deploy

- Neon: migrated (14 tables) and seeded (120 restaurants, 3000 dishes) on the `DATABASE_URL` from `.env.local`.
- Vercel: web app deployed at https://twiggy-genie-nine-sandy.vercel.app (login/signup 200, private routes 307).
- Render: **blocked**. `POST /v1/services` with the provided API key returns HTTP 402 "Payment information is
  required" for this account. The Vercel env (`SERVER_URL`, `MCP_URL`, `SERVER_PUBLIC_URL`) already points at
  `https://twiggy-genie-server.onrender.com`, so creating the service with that name completes the link.
  Steps are in `TODO_HUMAN.md`.

## Part 9 - docs, secret scan, push

- Docs updated: `README.md`, `ARCHITECTURE.md`, `docs/WALKTHROUGH.md`, `PROGRESS.md`, `TODO_HUMAN.md`,
  `docs/ASSETS.md`, `docs/REQUIREMENTS.md`, `evals/results/real-groq-partial.md`.
- Secret scan over tracked files (`git grep` for `rnd_`, `gsk_`, `npg_`, `sk-`, `AKIA`, credentials in URLs):
  no matches. `.env*` files stay git-ignored.
- Pushed to `origin main` (`6eyeuser/twiggy-genie`).
