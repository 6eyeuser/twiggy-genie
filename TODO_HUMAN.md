# TODO for a human

Everything below needs a credential, an account action, or a decision that the build environment did
not have. Nothing else is left unfinished on the required phases.

## 1. Put the code on GitHub (blocked: no `gh`, no GitHub credentials)

The repo is a local git repository with one commit per phase. Create an empty repository and push:

```bash
cd twiggy-genie
git remote add origin https://github.com/<you>/twiggy-genie.git
git push -u origin main
```

Then check the CI workflow `.github/workflows/ci.yml` (install, fetch-data, migrate, seed, typecheck,
lint, test, evals, web build). It has not run on GitHub yet because the repo has no remote.

## 2. Run the evals with a real LLM (blocked: no provider API keys)

The checked-in eval run used `LLM_PROVIDER=mock` (a deterministic rule-based planner). Those 40/40
numbers are a harness/gate check, **not** LLM quality results. To get real numbers:

```bash
# pick one provider and set its key in .env (and LLM_MODEL)
LLM_PROVIDER=openai LLM_MODEL=<model> OPENAI_API_KEY=... pnpm evals
# or: LLM_PROVIDER=anthropic  ANTHROPIC_API_KEY=...
# or: LLM_PROVIDER=google     GOOGLE_GENERATIVE_AI_API_KEY=...
```

The same scripted user, scoring and output files are used; `evals/results/summary.md` will then show
the provider and model instead of the mock caveat. Review `apps/web/src/lib/genie/llm.ts` first: the
LLM path was typechecked and built but never executed against a live provider, so expect to tune the
system prompt and model choice.

## 3. Deploy (blocked: needs accounts/resources)

The production web build passes locally and the server starts with `pnpm --filter @twiggy/server start`,
but nothing was deployed. The Vercel CLI on this machine is logged in (`kartik260444-8275`); Neon CLI is
logged in too. A working deployment needs three pieces, because `apps/server` keeps an in-process
simulator ticker and long-lived SSE/MCP streams that serverless functions do not host well:

1. **Postgres (Neon).** Create a project (e.g. `neonctl projects create --name twiggy-genie` or in the
   Neon console), copy the connection string into `DATABASE_URL`, then run from the repo root:
   `pnpm db:migrate && pnpm db:seed` (both use `DATABASE_URL` when set).
   Env: `DATABASE_URL`.
2. **API server on a long-running Node host** (Railway, Render web service, Fly.io, or a VPS).
   Build/start: `pnpm install --frozen-lockfile && pnpm --filter @twiggy/server start`.
   Env: `DATABASE_URL`, `PORT` (host-provided), `CORS_ORIGINS=https://<your-web-domain>`,
   `SIMULATOR_SPEED=1` (or higher for demos), `SERVER_PUBLIC_URL=https://<api-domain>`,
   `WEB_PUBLIC_URL=https://<web-domain>`, optionally `LLM_PROVIDER` + `LLM_MODEL` + provider key
   (the agent runs in the **web** app, so the LLM key belongs on the web deployment; `MCP_URL` on the
   web side must point at `https://<api-domain>/mcp`).
   Health check: `GET /api/health`.
3. **Web app on Vercel** (root directory `apps/web`, or `vercel --cwd apps/web`; the monorepo root
   `pnpm-lock.yaml` must be visible to the build, so deploying from the repo root with
   `apps/web` as the project root is the safe option). Env:
   `SERVER_URL=https://<api-domain>`, `MCP_URL=https://<api-domain>/mcp`,
   `LLM_PROVIDER=openai|anthropic|google|mock`, `LLM_MODEL`, the matching provider key,
   `COOKIE_SECURE=true`.
   Note: `.env.example`'s `NEXT_PUBLIC_SERVER_URL` is not read by the current UI; the browser talks
   only to Next `/api/*` routes.

Not verified: none of the hosted steps above were executed, because no hosting was set up. Verify
after deploy: sign up, set profile, place an order end to end, check the live status stream and the
MCP endpoint with an API token from the Tokens page.

## 4. Small things to decide or check

- **`COOKIE_SECURE`**: must be `true` on HTTPS deployments; leave unset for local `next start` over
  http (otherwise the browser drops the session cookie).
- **GitHub Actions e2e**: `pnpm e2e` uses the locally installed Chrome (`channel: 'chrome'`) and a
  ticking clock, so it is not in CI. Add it to CI if you want (ubuntu-latest has Chrome), or install
  Playwright's own browser and drop `channel`.
- **Dataset**: `data/twiggy_genie_v1/` is git-ignored and fetched by `pnpm fetch-data`; the local
  PGlite database lives in `data/pg` (also ignored). Nothing to commit.
- **Intent 5 in the evals**: Pune has no paneer biryani (nor veg biryani) in an open restaurant at
  20:00 IST, so the scripted user accepts `order 10 veg biryanis` after the honest "not found". If
  you prefer to test the literal request, run evals at another fixed hour or add a city with stock.
- **Intents 20 and 34 ("a dessert under 150", Mumbai and Hyderabad)**: no open `Desserts` restaurant
  at 20:00 IST in those cities. The runner passes them when the agent honestly says nothing fits and
  names a constraint to relax; see the notes in `evals/results/summary.md`.
- **Phase 11 bonus** (optional, not built): "your usual" reorder, Hinglish handling, Web Speech
  voice input, time-of-day suggestions, group cart. The engine has clean hooks for them (see
  `ARCHITECTURE.md`), but they were out of scope for the required phases.
- **Real LLM path** (`apps/web/src/lib/genie/llm.ts`): built and typechecked, never run against a
  provider. Budget a short tuning pass when you add a key.
