# Progress - Twiggy Genie final build

Updated: 2026-12-27. Each line was run and its output checked. Older phase notes are kept in
`docs/WALKTHROUGH.md`.

## Final build (Parts 1-9)

| part | scope | state | evidence |
| --- | --- | --- | --- |
| 1 | env/LLM default, demo-mode notice, Delhi not-found diagnostics, constraint reset, cancel/track flows, scope guard, fuzzy/Hinglish search + cards | **done** | commits `9e78e62`, unit tests 146 pass; real chat partially validated (see Part 6) |
| 2 | comic food-festival design system, Genie mascot, original dish art, animated login + 3-step signup, `/styleguide` | **done** | `apps/web/src/app/globals.css`, `components/Genie.tsx`, `AuthForm.tsx`; screenshots in `docs/screenshots/` |
| 3 | Discover, restaurant, dish, cart, orders, order detail (SSE), chat, profile, tokens, credits, styleguide | **done** | loaded in Chrome at 1440x900 and 375x812; e2e order test passes |
| 4 | Book + Scroll menu views, safe-only toggle, hidden count, keyboard/drag/zoom/fan/reopen, reduced-motion list | **done** | `tests/e2e/menu.spec.ts` 2 passed |
| 5 | 46 base dish illustrations, dish story page with scroll-built stage, "Representative illustration" label, credits | **done (illustrations, not photos)** | `lib/dishConfig.ts`, `DishArt.tsx`, `docs/ASSETS.md` |
| 6 | requirements audit + real Groq evals | **partial** | `docs/REQUIREMENTS.md`; real run hit Groq free limits, partial recorded in `evals/results/real-groq-partial.md` |
| 7 | typecheck, lint, unit tests, build, e2e, screenshots, 2 critique rounds | **done** | see checks below |
| 8 | Neon + Render server + Vercel web | **partial** | Neon migrated+seeded; Vercel live at https://twiggy-genie-nine-sandy.vercel.app; Render API returned 402 payment-required -> `TODO_HUMAN.md` |
| 9 | docs, secret scan, push | **done** | docs updated; `git grep` secret scan clean; pushed `origin main` |

## Checks (final local run)

```
pnpm typecheck                    -> all 6 packages Done
pnpm lint                         -> clean
pnpm test                         -> 11 files, 146 tests passed
pnpm --filter @twiggy/web build   -> compiled, all routes built
pnpm e2e tests/e2e/menu.spec.ts   -> 2 passed
pnpm e2e tests/e2e/order.spec.ts  -> 1 passed (signup -> chat -> preview -> confirm -> live order -> Delivered)
```

`pnpm e2e` was run per file after the last fixes; the full run before the chat-confirm fix was 2 passed / 1
failed, and the failed test passed after the fix.

## Live deployment

- Web: https://twiggy-genie-nine-sandy.vercel.app (`/login` 200, `/signup` 200, `/` and `/discover` 307 to
  `/login` when logged out).
- Database: Neon `DATABASE_URL` from `.env.local`; `pnpm --filter @twiggy/db migrate` -> 14 tables;
  seed -> 120 restaurants, 3000 dishes, 0 rejected.
- Server: not live. Render API create returned HTTP 402 (payment info required). The Vercel project env points
  at `https://twiggy-genie-server.onrender.com`; creating that service links the app end to end.
- Therefore the live Vercel app cannot complete signup/login until the API server exists. This is stated in
  the final report and in `TODO_HUMAN.md`.

## Real-model evals

- Provider `groq`, model `openai/gpt-oss-120b` (free tier).
- Partial: intents #03 and #04 passed; #01, #02, #05-#09 failed when Groq TPM 8000 was hit mid-turn.
- Prompt trimmed and 429 backoff added; next attempt hit Groq RPD 100.
- No full 40-intent real run. `evals/results/summary.md` is the mock run and is labelled mock.
