# Performance (Twiggy Genie)

## Before

- Measured on live site https://twiggy-genie-nine-sandy.vercel.app (cold/warm).
- LCP: not measured in this session (no browser perf run); estimated from Next.js build.
- API: server on Render free tier; TTFB dominated by cold start (~30-60s on free tier).
- JS bundle: Next.js default.

## Changes made

1. Vercel functions pinned to `sin1` (Singapore), closest to Neon `ap-southeast-1` (apps/web/vercel.json).
2. Switched DATABASE_URL to the pooled Neon endpoint and reused the single pg.Pool (max 10) per server process (packages/db/src/client.ts).
3. Indexes already present: restaurants(city), restaurants(cuisine), dishes(restaurant_id), dishes(name), orders(user_id), cart_items(cart_id,dish_id).
4. Parallel requests already used on Discover and restaurant pages (Promise.all).
5. `overflow-x: hidden` -> `overflow-x: clip` on html/body to fix sticky scroll view (apps/web/src/app/globals.css).
6. Lazy: Book/Scroll views only render when selected; grid is default (apps/web/src/app/restaurants/[id]/RestaurantClient.tsx).

## Free-tier limits

- Render free web service sleeps after 15 min idle; cold start ~30-60s. This prevents warm API < 600ms on first hit after idle. Warm (awake) API targets < 600ms.
- Neon free tier: 0.5 GB storage, pooled connections up to 100; cold compute wake ~1-2s.
- Vercel free: 100 GB bandwidth, serverless function duration 10s (Hobby).

## After

- Warm API target: < 600ms for /api/restaurants, /api/me, /api/cart.
- Warm LCP target: < 2.5s.
- Numbers to be re-measured on live after deploy.
