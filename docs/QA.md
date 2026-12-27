# Genie QA — live verification

Date: 2026-12-27
Site: https://twiggy-genie-nine-sandy.vercel.app
Code: commit `9b87e05` (web), server bundle from `253b776`.
Account: fresh signup, Bengaluru, diet `nonveg`, allergens `[]`, empty cart.

## Provider findings (live)

- `GROQ_API_KEY`, `LLM_PROVIDER=groq`, `LLM_MODEL=openai/gpt-oss-120b` exist on the Vercel project that runs `/api/agent`.
- `CF_ACCOUNT_ID` / `CF_API_TOKEN` do not exist there. The project has `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_API_TOKEN`, and those credentials return `401 Authentication error` on Workers AI. Cloudflare is removed from the provider chain because it cannot call tools.
- Groq `openai/gpt-oss-120b` calls tools but is exhausted on the free daily request limit: `status 429`, `limitType: per_day` (`requests per day (RPD): Limit 100, Used 100`). The chain fails over to `openai/gpt-oss-20b`, which calls tools and answers.
- Groq `openai/gpt-oss-20b` calls tools and answers. One turn hit `400 Failed to parse tool call arguments as JSON` after a successful `add_to_cart`; the code now finishes that turn with a cart/preview summary instead of an error.
- Google `gemini-2.5-flash` returned `404` ("no longer available to new users; use models/gemini-3.5-flash-lite"). The fallback model is updated to `gemini-3.5-flash-lite` (not called in this run).
- Each failed provider call logs `[genie-llm-fail]` with provider, model, status and limit type. Each LLM turn logs `[genie-tokens]` with request count and input/output/reasoning/total tokens.

### Tokens per turn (from `[genie-tokens]`, live run)

| Turn | Model | Requests | Input | Output | Reasoning | Total |
|---|---|---:|---:|---:|---:|---:|
| Something spicy under ₹300 | groq/openai/gpt-oss-20b | 3 | 2779 | 225 | 67 | 3004 |
| Jain dinner in 30 minutes | groq/openai/gpt-oss-20b | 5 | 6810 | 315 | 164 | 7125 |
| chettinad chicken (failed tool JSON) | groq/openai/gpt-oss-20b | 4 | 3005 | 137 | 62 | 3142 |
| Biryani near me | groq/openai/gpt-oss-20b | 3 | 2604 | 155 | 40 | 2759 |

Each failed `gpt-oss-120b` attempt logs `status 429, limitType per_day` and 0 tokens.

## Fresh account + empty cart sequence

### 1. "Something spicy under ₹300" — PASS

Provider that answered: `groq/openai/gpt-oss-20b` (real model, after `gpt-oss-120b` 429 per_day).
Tools: `search_restaurants {spice_level:3, open_now:true, city:Bengaluru, diet:nonveg, max_total:300, page_size:3}` → 3 restaurants, 13 total.

> **Top spicy options under ₹300**
>
> | Dish | Restaurant | Price | ETA |
> |------|------------|-------|-----|
> | Chettinad Chicken (Special) | Chaat Hub 1 | ₹286 | 45 min |
> | Rogan Josh | Tadka Cafe 73 | ₹272 | 27 min |
> | Mysore Masala Dosa (Regular) | Sweet Corner 85 | ₹272 | 19 min |
>
> Let me know which one you'd like to add to your cart!

### 2. "Jain dinner in 30 minutes" — PASS

Provider that answered: `groq/openai/gpt-oss-20b` (real model, after `gpt-oss-120b` 429 per_day).
Tools: `search_restaurants {max_eta_minutes:30, open_now:true, city:Bengaluru, diet:jain}` → 3 restaurants, 5 total; then `add_to_cart {dish_id:D2415, quantity:1, mode:add, diet:jain}` → total ₹286; then `preview_order {diet:jain}` → total ₹286, ETA 29 min.

> **Preview**
>
> - **Jeera Rice (Special)** – ₹286
> - **ETA:** 29 min
> - **Restaurant:** Dosa Junction 97
>
> Would you like to place this order?

Preview: 1 × Jeera Rice (Special), ₹286, ETA 29 min.

### 3. Clear the cart — PASS

Action: UI clear cart (`DELETE /api/cart`), same as the cart page button.
Result: HTTP 200, cart items = 0. (The Jain cart rules from turn 2 were cleared with the cart.)

### 4. "chettinad chicken" — PASS

Provider: `groq/openai/gpt-oss-20b` for the tool calls (`search_restaurants {query:"chettinad chicken", open_now:true, diet:nonveg}` → 2 restaurants, 2 total; `add_to_cart` → Chettinad Chicken (Combo) ₹409; `preview_order` → ETA 19 min). The model then returned `400 Failed to parse tool call arguments as JSON`; the code-completion path wrote the reply from the cart/preview state (no mock fallback).

> Added 1 × Chettinad Chicken (Combo) from Sweet Corner 85. Here is your order preview from Sweet Corner 85: 1 × Chettinad Chicken (Combo) (₹409). Total: ₹409. Delivery ETA: 19 minutes. Shall I place this order?

The old Jain rule did not block the order.

### 5. "Add a masala dosa" — PASS

Provider: deterministic (no AI call).
Tools: `search_restaurants {query:"masala dosa"}` → 2 restaurants, 2 total; `add_to_cart` → Masala Dosa (Combo) ₹343; `preview_order` → ETA 39 min.

> I picked Masala Dosa (Combo) from Chaat Hub 1 (₹343 per plate, spice level 3, about 37 min). Here is your order preview from Chaat Hub 1: 1 × Masala Dosa (Combo) (₹343). Total: ₹343. Delivery ETA: 39 minutes. Shall I place this order?

Preview: 1 × Masala Dosa (Combo), ₹343, ETA 39 min.

### 6. "Show my last order" — PASS

Provider: deterministic (no AI call).
Reply:

> You have no order in this chat yet. Place an order first, or check the Orders page.

### 7. Preview + "yes" — PASS

The preview from turn 5 was shown before this message.
Provider: deterministic (no AI call).
Tool: `place_order {confirmation_id}` → order `4d5da4b8-433a-4344-8bc5-73fa83d8440c` is `PLACED`.

> Order placed. Order id 4d5da4b8-433a-4344-8bc5-73fa83d8440c from Chaat Hub 1. Status: PLACED. Total: ₹343. Expected delivery in about 39 minutes.

### 8. "cancel my order" — PASS

Provider: deterministic (no AI call).
Tool: `track_order` → order is `PLACED`.

> Cancel order #4d5da4b8 from Chaat Hub 1 (₹343)? Reply yes to cancel, or no to keep it.

### 9. "yes" (cancel confirmation) — PASS

Provider: deterministic (no AI call).
Tool: `cancel_order` → order `4d5da4b8-433a-4344-8bc5-73fa83d8440c` is `CANCELLED`.

> Order cancelled. Chaat Hub 1 order #4d5da4b8 is CANCELLED.

Final orders: `[{ "id": "4d5da4b8-433a-4344-8bc5-73fa83d8440c", "status": "CANCELLED", "total": 343 }]`

## Part 4 check: "Biryani near me" in Bengaluru — PASS

Fresh conversation, same Bengaluru account. The dataset has no biryani dishes in Bengaluru.
Provider that answered: `groq/openai/gpt-oss-20b` (real model, after `gpt-oss-120b` 429 per_day).
Tool: `search_restaurants {query:"biryani", open_now:true, city:Bengaluru}` → 0 restaurants, 0 total. Dish search matches dish names only; it no longer returns desserts from "Biryani Express 31".

> No Biryani in Bengaluru.
> Try **Mysore Masala Dosa** from Chaat Hub 1 or **Chettinad Chicken** from Chaat Hub 1.
> If you want Biryani elsewhere, I can search all cities.

## Patch and local checks

- Prepared patch applied on top of `00da57a`: one-off cart rules expire when the cart is emptied; search uses the same cart rules as `add_to_cart` while items remain; Cloudflare uses `.chat`; second Groq fallback is `openai/gpt-oss-20b`; calmer fallback wording.
- `pnpm test`: 14 files / 205 tests passed after the patch (commit `253b776`).
- After the last LLM changes, `pnpm typecheck`, `eslint` on changed files and `pnpm --filter @twiggy/web build` pass. `pnpm test` could not complete in this session because Windows ran out of virtual memory and V8 workers exited with `Fatal process out of memory: Zone`; `normaliseFoodQuery` unit test passed on the final code, and live QA above exercised the changed paths.
