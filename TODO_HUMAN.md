# TODO for a human

Short list of what the build environment could not do. Everything else is done and verified (see
`PROGRESS.md`, `docs/REQUIREMENTS.md` and `docs/WALKTHROUGH.md`).

## 1. Render API server (blocked: Render needs payment info on file)

`POST https://api.render.com/v1/services` with the provided API key returned:

```
402 {"message":"Payment information is required to complete this request. To add a card, visit https://dashboard.render.com/billing"}
```

No card was added (do not buy anything). The Neon database is already migrated and seeded, the web app is
deployed on Vercel, and its env vars (`SERVER_URL`, `MCP_URL`, `SERVER_PUBLIC_URL`) already point at
`https://twiggy-genie-server.onrender.com`. Do one of these:

**A. Add a payment method, then run the create call** (Render free plan still asks for card verification):

```bash
RENDER_API_KEY=<key> node scripts/create-render-service.mjs
```

**B. Or create it in the Render dashboard** (New -> Web Service -> connect `6eyeuser/twiggy-genie`, branch `main`):

- Name: `twiggy-genie-server` (so the URL matches the Vercel env; if Render gives another URL, update
  `SERVER_URL`, `MCP_URL`, `SERVER_PUBLIC_URL` on the Vercel project and redeploy).
- Root directory: leave empty (repo root).
- Build command: `corepack enable && pnpm install --frozen-lockfile --prod=false && pnpm --filter @twiggy/db migrate`
- Start command: `pnpm --filter @twiggy/server exec tsx src/index.ts`
- Health check path: `/api/health`
- Env: `DATABASE_URL` (Neon string, already in `.env.local`), `GROQ_API_KEY` (already in `.env`),
  `CORS_ORIGINS=https://twiggy-genie-nine-sandy.vercel.app`,
  `WEB_PUBLIC_URL=https://twiggy-genie-nine-sandy.vercel.app`,
  `SERVER_PUBLIC_URL=https://twiggy-genie-server.onrender.com`, `NODE_VERSION=22`, `NODE_ENV=production`.

After the service is live, check:

```bash
curl https://twiggy-genie-server.onrender.com/api/health          # {"ok":true,...}
curl -X POST https://twiggy-genie-server.onrender.com/api/eval/token -H 'content-type: application/json' -d '{}'
```

Then open https://twiggy-genie-nine-sandy.vercel.app/signup, make an account, set the profile, ask Genie for a
dish, confirm the preview, and watch the order reach Delivered.

## 2. Finish the real-model evals (blocked: Groq free-tier quota)

The Groq key works, but free tier is 8000 tokens/minute and 100 requests/day. That is too small for all 40
intents (see `evals/results/real-groq-partial.md`: #03 and #04 passed on real Groq, others hit 429, then RPD
100 was reached). With a Groq Dev key or another provider key:

```bash
LLM_PROVIDER=groq LLM_MODEL=openai/gpt-oss-120b pnpm evals        # 40 intents
pnpm --filter @twiggy/evals exec tsx scenarios.ts                  # real-LLM behaviour scenarios
```

`ONLY=1,2,5 pnpm --filter @twiggy/evals exec tsx run.ts` runs selected intents. The checked-in
`evals/results/summary.md` is still the mock-planner run and says so.

## 3. Dish photos (optional, decision)

Dish art is original SVG illustration per base dish, labelled "Representative illustration" (see
`docs/ASSETS.md`). No image key or background remover was available. To use photos later, add
`public/dishes/<slug>.webp` for the slugs in `dishConfig.ts` and render them in `DishArt.tsx`.

## 4. Small notes

- `COOKIE_SECURE=true` is set on Vercel. Keep it unset for local http dev (`.env.local` from the Vercel pull
  has it set, so log in against local `http` will not keep a cookie until you unset it).
- Vercel project `twiggy-genie` now has root directory `apps/web`, framework Next.js. The old root
  `vercel.json` was removed. A second Vercel project `web` exists from an earlier attempt and is unused.
- `pnpm e2e` uses the local Chrome (`channel: 'chrome'`) and starts its own server on 8787 + web on 3000 with a
  fixed ticking clock and local PGlite. Stop any running dev server before running it.
- Do not `taskkill` the local PGlite server mid-write; if `data/pg` gets corrupted, delete it and run
  `pnpm db:migrate && pnpm db:seed` again.
- Local disk C: was almost full during the build (100%); package-manager caches were cleared. Free space before
  running `next build` + `pnpm e2e` again.
