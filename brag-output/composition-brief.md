# Hyperframes Composition Brief: Twiggy Genie

## Objective
Create a 35-second, high-impact launch-style brag video for Twiggy Genie — a plain-language food-ordering assistant over 120 restaurants and 3,000 dishes.

## Output
- Composition directory: `brag-output/composition/`
- Rendered video: `brag-output/brag.mp4`
- Poster: `brag-output/brag.jpg`
- Share copy: `brag-output/share-copy.txt`
- Format: landscape — 1920x1080 at 30fps
- Duration: 35s (user requested 30–40s)

## Source Material
- Project root: repo root (Twiggy Genie monorepo)
- Primary files read: `README.md`, `docs/WALKTHROUGH.md`, `apps/web/src/app/globals.css`, `apps/web/src/app/chat/ChatClient.tsx`, `apps/web/src/app/orders/[id]/OrderDetailClient.tsx`, `packages/core/src/status.ts`, `apps/web/src/components/Genie.tsx`, `docs/screenshots/*`
- Product name: Twiggy Genie
- Tagline / strongest claim: "Tell me the craving. I'll find the meal." / "Genie places an order only after you confirm."
- Key UI or visual moment to recreate: chat with plain-language query, result cards and "unsafe dishes hidden for you"; order preview card with "Yes, place it" button; live order stepper (Placed → Accepted → Preparing → Out for delivery → Delivered)
- Copy that must appear verbatim (grounded):
  - "veg dinner under ₹350, no peanuts, in Mumbai" (README example)
  - "unsafe dishes hidden for you" (chat UI)
  - "Yes, place it" / "Confirm again (above ₹2,000)" (chat preview UI)
  - "Placed", "Accepted", "Preparing", "Out for delivery", "Delivered" (order statuses)
  - "120 restaurants", "3,000 dishes", "8 MCP tools", "Book and Scroll menu" (README)
  - "Tell me the craving" / "I'll find the meal." (chat empty state + footer)
  - "twiggy-genie-nine-sandy.vercel.app" (README deployment)
- Sample dish names and prices in the recreated UI are fictional stand-ins (Veg Dum Biryani ₹231, Paneer Tikka Bowl ₹189, Dal Khichdi ₹149, Masala Cafe 68). No real users, addresses, emails or database rows.

## Creative Direction
- Tone preset: cinematic
- Creative direction: high-impact launch in the site's real "funky comic food festival" design system
- Interpretation: cream paper ground (#FFF6E5), ink-black type and 3px ink borders (#080808), hard offset shadows, red/yellow/violet/pink accents, white cards with 16px radius, pill chips and stickers, snappy spring entrances, kinetic Anton headlines, fast zoom-pans, 3D tilts and light-sweep cuts. Fast motion with settled holds for every readable line.
- Angle: plain words in, real food out, only after you say yes.
- Hook: "TELL ME THE CRAVING." slams onto yellow with comic colour bars in the first 0.3s.
- Outro: Genie mascot + "TWIGGY GENIE" logotype + "Tell me the craving. I'll find the meal." + CTA URL.
- Avoid:
  - Generic SaaS language
  - Any palette outside the site's tokens (no neon green, no dark glass theme)
  - Watermarks, clutter, abstract filler visuals

## Visual Identity (extracted from site tokens)
- Background: #FFF6E5 (--paper); cards and panels #FFFFFF; ink #080808 (--ink)
- Accents: red #F32920, yellow #FFBF32, violet #7B3FE4, pink #FF7AB6, white #FFFFFF; success #0A7A2F
- Secondary text: #3A322B / #4A4038; muted track #D8CFC0
- Borders/shadows: 3px solid #080808; card radius 16px; pill chips 999px; hard offset shadows 4px–12px 0 #080808
- Display font: Anton (copied from project build to `assets/fonts/anton-latin.woff2`)
- Body font: Archivo (copied from project build to `assets/fonts/archivo-latin.woff2`)
- Visual references: Genie mascot SVG from `apps/web/src/components/Genie.tsx`; chat result card layout, preview card, order stepper; halftone dot pattern; sticker rotation -1.5deg

## Storyboard
Use `brag-output/brag-plan.md` as the creative contract. Scene summary:
1. Hook — 4.0s — "TELL ME THE CRAVING." kinetic slam + sub-line
2. Ask Genie — 7.0s — typed query, 3 dish result cards, hidden-count pill, callout "DIET. ALLERGY. BUDGET. CHECKED IN CODE."
3. The Gate — 7.0s — preview card, rejected "yes but make it two", click "Yes, place it" → ORDER PLACED, chip "Above ₹2,000? Genie asks again.", callout "IT ONLY PLACES THE ORDER ON A CLEAR YES."
4. Live tracking — 7.0s — 5-step status stepper animating, "● Live", callout "FROM 'PLACED' TO 'DELIVERED', LIVE.", label "Live status over SSE"
5. Rapid highlights — 5.5s — 120 RESTAURANTS / 3,000 DISHES / 8 MCP TOOLS / BOOK AND SCROLL MENU
6. Outro — 4.5s — Genie mascot, TWIGGY GENIE logotype, tagline, CTA pill, "Order only after you say yes."

## Audio
- Audio role: cinematic support + dense rhythmic layer
- Audio arc: driving bed from 0s, synthesized swell into scene 2, whooshes on cuts, clicks/ticks on interactions, sub-bass hit on the final logo, music fade-out
- Music: `assets/music/happy-beats-business-moves-vol-10-by-ende-dot-app.mp3`
- Music treatment: volume ~0.32, start 0, fade-out over last ~1.4s; sub-bass hit lands with the logo
- Music cue guidance: bundled preset `happy-beats-business-moves-vol-10-by-ende-dot-app.music-cues.json` (0–25s), detect 25–35s cues at composition time via `npx hyperframes beats`. Lock major reveals near strong cues (4.1s, 15.82s, 20.19s) within ±0.15s; snap sequential cards/steps to nearby beats within ±0.10s.
- Audio-reactive treatment: subtle; music RMS modulates the radial glow and light overlay on the main cards. Precompute RMS at build time (FFmpeg decode → inline array) so the timeline stays seek-safe.
- Audio-coupled moments:
  - Scene 1 — headline word slams: glitch/impact accents
  - Scene 2 — typing: keypress ticks; dish cards: arrival ticks; hidden counter: soft ping
  - Scene 3 — button click, reject buzz, confirm ding
  - Scene 4 — per-step ticks, Delivered chime
  - Scene 5 — impact hit per fact card, whoosh between cuts
  - Scene 6 — rising swell, sub-bass hit + bell on logo
- SFX selection guidance: bundled low-risk picks from `assets/sfx/` plus FFmpeg-synthesized whoosh, swell and sub-bass hit in `assets/audio/`. Exact filenames, timestamps, density and volume chosen by Hyperframes after the visuals exist.
- SFX analysis guidance: `<brag-skill>/assets/sfx/sfx-analysis.md` — prefer low HF risk for repeated clicks/ticks.
- Audio files already copied to `brag-output/composition/assets/sfx/` and `assets/music/`.

## Hyperframes Instructions
- Follow the `hyperframes` contract, `references/format.md`, `references/motion.md`, `references/look.md`, `hyperframes-registry`, `media-use`, `hyperframes-cli`.
- Skip the generic `hyperframes` storyline step, `SPEC.md`, `usage/history/feedback/REVIEW.md`; `check` is the gate.
- Use the LOOK line: "Cream paper #FFF6E5 ground with white cards, 3px #080808 ink borders, hard offset shadows, red #F32920 / yellow #FFBF32 / violet #7B3FE4 accents, Anton display + Archivo body, 3D-tilted UI cards and light-sweep cuts; banned: dark neon theme, glassmorphism, gradients, SaaS blobs, watermark."
- Keep all text readable; readable lines settle for ≥0.8s (short labels) / ≥0.3s per word (sentences).
- Run `npx hyperframes check --json` until zero errors (including contrast), then render delivery quality to `brag-output/brag.mp4`.
- Local only: no remote/publish calls.
