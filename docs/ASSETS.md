# Dish assets and credits

## What ships

- **46 base dishes**, one original vector illustration each, drawn in code in `apps/web/src/components/DishArt.tsx`
  and driven by `apps/web/src/lib/dishConfig.ts`.
- Variants (`Regular`, `Large`, `Special`, `Combo`) reuse the base illustration and show a badge.
- Every dish page labels the art **"Representative illustration"**, so it is never mistaken for a photo of the
  delivered food.
- No photos, no image-generation output, and no third-party images are used.

## Why illustrations instead of WebP photos

The build environment had no image-generation key, no `rembg` and no `ffmpeg`/`magick`. Generating 46 cutout
photos with correct licences was not possible. Rather than fake a photo set, the build uses original SVG art in
the app's own style and records the gap here. Swapping in real photos later only needs a `<img>` in
`DishArt.tsx` keyed by `dishConfig(name).slug` plus `public/dishes/<slug>.webp`.

## Fonts

- **Anton** (display) and **Archivo** (UI), SIL Open Font License, installed from `@fontsource/anton` and
  `@fontsource-variable/archivo`.

## Weather

- Open-Meteo free forecast API (no key, no attribution required; credited on `/credits`).

## Data

- Restaurants, menus, prices, ratings and allergens come from the Twiggy Genie v1 demo dataset. Sample data, not
  live listings.
