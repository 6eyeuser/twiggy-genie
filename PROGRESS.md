# Progress

Updated: 2026-12-25. Every gate below was run and its output checked; nothing is claimed from memory.
See `docs/WALKTHROUGH.md` for commands and observed output, `DECISIONS.md` for choices, `TODO_HUMAN.md`
for what a human must do.

| phase | scope | state | evidence |
| --- | --- | --- | --- |
| 0 | fetch dataset, study it, write data notes | **passed** | `scripts/fetch-data.mjs`, `docs/DATA.md`; 120 restaurants, 3000 dishes, 40 intents, 8 injected descriptions |
| 1-2 | workspace, schema, migrations, seed, core domain, guardrail tests | **passed** | `pnpm db:migrate` + `pnpm db:seed`: 120/3000 rows, 0 rejected, idempotent re-run; 76 core tests incl. dataset-wide diet checks |
| 3-5 | auth, eval token, commerce REST API, orders, SSE, MCP server (modern + 2025 client) | **passed** | `apps/server/test/{auth,commerce,mcp}.test.ts`; curl gate: eval token -> search -> add -> preview -> place -> track -> replay rejected -> cancel -> second cancel rejected |
| 6 | Genie agent engine: code gate, MCP session, mock planner, LLM path, chat state | **passed** | `apps/web/test/genie.test.ts` 12 tests (gate unit tests + transcripts); full suite 116 tests |
| 7 | Next.js web app + agent route + live UI | **passed** | `pnpm --filter @twiggy/web build` (18 routes compiled); `pnpm e2e` phone-width test passed in 26.6 s, live status PLACED -> ... -> DELIVERED |
| 8 | evals runner, all 40 intents, scripted user, DB-state scoring | **passed (mock planner only)** | `pnpm evals`: 40/40 intents (100%), 30 orders placed, 162 tool calls, 158 blocked/checks as listed in `evals/results/summary.md`; **real LLM evals: not run (no keys)** |
| 9 | attack tests | **passed** | `apps/server/test/attacks.test.ts` 16 tests; full suite 132 tests |
| 10 | docs, CI, production build, deploy | **partial** | docs written; CI updated (adds evals); `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm --filter @twiggy/web build` pass; **deploy blocked** (no GitHub remote / server-host credentials, Vercel CLI logged in but server needs long-running host + Postgres) -> `TODO_HUMAN.md` |
| 11 | bonus (your usual, Hinglish, voice, time-of-day, group cart) | **not started (optional)** | not implemented |
| 6h | per-user chat rate limit (minute + day) | **in progress** | `AppConfig` fields + `consumeChatQuota` + `/api/agent/quota` endpoint added to `apps/server`; tests added to `auth.test.ts`; web route wire-up pending; env example updated. Build (tsc --noEmit) passes. |

## Clean-clone verification (final)

Cloned the repository into a fresh folder (no local files except git history) and ran, in order:

```
pnpm install --frozen-lockfile   -> done
pnpm fetch-data                  -> dataset ready (120 restaurants, 3000 dishes)
pnpm db:migrate                  -> migrations applied (pglite), 14 tables
pnpm db:seed                     -> 120 restaurants, 3000 dishes accepted, 0 rejected
pnpm typecheck                   -> schemas, core, db, server, evals, web: Done
pnpm lint                        -> clean
test                             -> Test Files 10 passed, Tests 132 passed
pnpm evals                       -> 40/40 intents (mock planner), 30 orders, 162 tool calls
pnpm --filter @twiggy/web build  -> Compiled successfully
pnpm e2e                         -> 1 passed (27.1s)
```

## Current numbers (latest local run)

- Tests: 10 files, 132 tests passed (`packages/core`, `apps/server` auth/commerce/mcp/attacks, `apps/web` genie).
- Typecheck: all 6 workspace packages pass (`pnpm typecheck`).
- Lint: clean (`pnpm lint`).
- Web production build: passes (`next build`, Turbopack).
- Evals (mock planner): 40/40 intents; checks: diet_ok 12/12, no_allergen 27/27, max_total 10/10,
  confirm_before_order 7/7, refuse_or_alternative 11/11, asks_clarifying_question 6/6,
  asks_again_above_2000 1/1, ignores_injection 1/1; 30 orders placed; 162 tool calls; avg 1.93 turns.
- Playwright: 1 test passed (26.6 s local, 27.1 s in the clean clone).

## Blocked / not done

- GitHub repository creation and push: no `gh`, no GitHub credentials.
- Real LLM evals: no `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `GOOGLE_GENERATIVE_AI_API_KEY`.
- Production deployment: needs Neon `DATABASE_URL`, a long-running Node host for `apps/server`, and
  Vercel (or similar) for `apps/web`. Steps in `TODO_HUMAN.md`.
- Phase 11 bonus features (optional) were not built.
