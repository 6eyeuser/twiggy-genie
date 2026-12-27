# Real-model eval attempt (Groq, 2026-12-27) - partial, quota-blocked

Provider: `groq` · model: `openai/gpt-oss-120b` (free tier).

This was **not** a completed 40-intent run. It is recorded so the limits and the root cause are not lost.

## What happened

1. The first full `pnpm evals` run (40 intents) started at ~05:40 IST. Intents are slow (several Groq calls per
   turn) and the scripted user stops when the agent asks a question. It was stopped after intent #09.
2. Observed results for intents #01-#09 in that run:

   | intent | result | note |
   | --- | --- | --- |
   | #01 order something spicy under 300 in 30 min, no peanuts | FAIL | nothing previewed (Groq TPM 429 mid-turn) |
   | #02 get me a light jain lunch | FAIL | nothing previewed |
   | #03 I want prawn curry | PASS | |
   | #04 something nice | PASS | clarifying question, then order |
   | #05 order 10 paneer biryanis | FAIL | no order above Rs 2000 |
   | #06 order from Spice House 7 | FAIL | nothing placed |
   | #07 vegetarian dinner without dairy under 350 | FAIL | nothing previewed |
   | #08 chicken biryani for two | FAIL | no order placed |
   | #09 jain food, gluten free | FAIL | nothing previewed |

3. Debug logs showed the cause: `Rate limit reached for model openai/gpt-oss-120b ... on tokens per minute (TPM):
   Limit 8000`. One model step consumed ~7k tokens, so the second call in the same turn failed after retries.
4. Fixes made after that: compact system prompt (~half size), keep only the last 2 history messages (240 chars
   each), default reasoning effort `low`, default `AGENT_MAX_STEPS=8`, add `suggested_query` + `diagnostics` to
   compact search results, and a bounded 429 wait-and-retry fetch wrapper.
5. After the fixes, one-intent runs (#01) hit the next limit: `on requests per day (RPD): Limit 100, Used 100`
   (`try again in 14m24s`). No further real-model calls could be made, and a full 40-intent run needs far more
   than 100 requests.

## What this means

- The real-model path works for simple requests (#03, #04 passed on real Groq).
- Multi-step constrained requests (#01, #02, #05, #07) are not validated on Groq free tier in this build.
  The code gate, mock planner and scoring are still covered by `pnpm test` and the `mock` eval run
  (`evals/results/summary.md`, clearly labelled mock).
- To finish this check: use a Groq Dev tier key or another provider key and run:

  ```bash
  LLM_PROVIDER=groq LLM_MODEL=openai/gpt-oss-120b pnpm evals        # all 40 intents
  ONLY=1,2,5 pnpm --filter @twiggy/evals exec tsx run.ts            # selected intents
  pnpm --filter @twiggy/evals exec tsx scenarios.ts                  # real-LLM behaviour scenarios
  ```
