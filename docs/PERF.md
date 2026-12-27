# Performance (Twiggy Genie)

## Region config

- `apps/web/vercel.json` sets `"regions": ["sin1"]`.
- There is **no root `vercel.json`**, so there is no region conflict.
- `sin1` (Singapore) is the closest Vercel region to the Neon `ap-southeast-1` database.

## Changes made in this pass

1. **Parallel data loads (no waterfall)**
   - `/discover`: `/api/me` and `/api/orders` now run in one `Promise.all` instead of one after the other.
   - `/api/agent`: quota, profile (`/api/me`) and saved chat state now run in one `Promise.all` before a turn starts.
   - `/restaurants/[id]` already loaded menu + profile + cart in one `Promise.all`.
2. **No N+1 catalog queries**
   - Restaurant search reads the city's restaurants and all their dishes with 2 queries, then filters in memory. It does not query per restaurant.
   - `getMenu` reads the restaurant and its dishes with 2 queries.
3. **Caching policy**
   - Public `GET /api/cities`: `Cache-Control: public, s-maxage=3600, stale-while-revalidate=86400`.
   - Public `GET /api/suggestions`: `Cache-Control: public, s-maxage=30, stale-while-revalidate=60`.
   - `GET /api/restaurants` and `GET /api/restaurants/[id]/menu`: `Cache-Control: private, no-store`. These responses are filtered by the logged-in user's diet and allergens, so a shared CDN cache would leak or show wrong dishes.
   - Cart, orders, profile and agent routes stay `no-store`.
4. **Genie latency**
   - A 429 no longer waits 5-15 s on one provider. `backoffFetch()` does 0 retries by default and the SDK retry count defaults to 0, so the provider chain fails over immediately.
   - A failed chain now goes to the local planner instead of showing an error bubble.

## Measured timings

Environment: Windows, local production build (`pnpm --filter @twiggy/web build` + `next start`), local API server, authenticated test user, city Mumbai. Values are `time_starttransfer` from `curl` (seconds).

| Route | Cold (first hit) | Warm run 1 | Warm run 2 |
| --- | --- | --- | --- |
| `/discover` | 0.026 | 0.013 | 0.013 |
| `/restaurants/R001` | 0.048 | 0.012 | 0.011 |
| `/chat` | 0.035 | 0.011 | 0.011 |
| `/api/restaurants?city=Mumbai` | 0.035 | 0.015 | 0.014 |

Before this pass the same catalogue API had the same 2 batched queries, but `/discover` did two serial client fetches and `/api/agent` did three serial fetches. The local numbers are already far inside the targets; the remaining live-site cost is the network hop and the Render free-tier cold start.

## Free-tier limits

- Render free web service sleeps after 15 min idle; cold start is roughly 30-60 s. This prevents a warm API under 600 ms on the first hit after idle.
- Neon free tier: pooled connections, cold compute wake about 1-2 s.
- Vercel Hobby: 100 GB bandwidth, 10 s serverless function duration.

## Targets

- Warm API (local/live while awake): under 600 ms. Measured local warm: 11-15 ms.
- Warm LCP: under 2.5 s. Page HTML TTFB is 11-13 ms local; LCP was not measured with a browser in this session.
- Live-site numbers still need a post-deploy measurement.
