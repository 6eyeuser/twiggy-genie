# Brag Plan: Twiggy Genie

## What is this app?
Twiggy Genie is a plain-language food-ordering assistant. You say what you want to eat ("veg dinner under ₹350, no peanuts, in Mumbai"). It searches 120 restaurants and 3,000 dishes, builds a cart, shows a preview, and places the order only after a clear "yes". Diet, allergy, budget, restaurant-open and confirmation rules are enforced in code, not by prompting.

## The angle
"Plain words in. Real food out. Only after you say yes."
The video is a fast, high-energy product film in the site's real "funky comic food festival" design system: cream paper ground (#FFF6E5), ink-black type and 3px ink borders (#080808), hard offset shadows, red (#F32920), yellow (#FFBF32), violet (#7B3FE4) and pink (#FF7AB6) accents, pill chips and stickers, Anton display headings and Archivo body text. Everything it brags about is real: the natural-language query, the safe-dish filter, the strict confirmation gate, the second question above ₹2,000, and the live order tracking. All UI recreations are fictional sample data drawn in the site's own card and chip styles. No real user data, addresses, emails or database rows are shown.

## Hook (first 2-3 seconds)
Yellow hero ground. Comic colour bars sweep in. Giant kinetic Anton headline snaps word by word: "TELL ME THE CRAVING." in ink and red with a hard ink shadow. Sub-line punches in: "Twiggy Genie turns plain words into a real order."

## Key moments (the middle)
- **Ask in plain language.** A white chat card pops in with a 3D tilt. The query "veg dinner under ₹350, no peanuts, in Mumbai" types itself. Genie replies and 3 safe dish cards spring in one by one. A yellow pill reads "Unsafe dishes hidden for you".
- **The confirmation gate.** A white preview card shows item, total (₹340), ETA 25 min and the real red button "Yes, place it". The first "yes but make it two" is rejected as not a clear yes. The real click on "Yes, place it" places the order. A second chip fires: "Above ₹2,000? It asks again."
- **Live tracking.** The order screen steps Placed → Accepted → Preparing → Out for delivery → Delivered, with a red "● Live" badge and a moving progress line.
- **Rapid facts montage.** Fast suite: "120 restaurants", "3,000 dishes", "8 MCP tools", "Book & Scroll menu".

## Outro / punchline
Final line: "Tell me the craving. I'll find the meal." Then the TWIGGY GENIE logotype and the CTA: "Ask Genie. Confirm. Eat." with the live URL twiggy-genie-nine-sandy.vercel.app.

## User flow worth showing
1. Entry: type "veg dinner under ₹350, no peanuts, in Mumbai" in /chat.
2. Key action: see safe dish results, open the preview, click "Yes, place it".
3. Result: order placed, live status tracking from Placed to Delivered.

## Tone
- Preset: cinematic
- Creative direction: high-impact comic launch — cream paper, ink borders, hard offset shadows, red/yellow/violet kinetic type, snappy spring entrances, 3D UI tilts, fast zoom-pans and light-sweep cuts
- Interpretation: big confident type, fast entrances with settled holds for every readable line, punchy motion, zero clutter; humor is small and dry, not slapstick.

## Format: landscape — 1920x1080
## Duration: 35 seconds (user requested 30–40s)

## Visual identity (extracted from `apps/web/src/app/globals.css`)
- Background: #FFF6E5 (--paper); cards and panels #FFFFFF; ink #080808 (--ink)
- Accents: red #F32920 (--red), yellow #FFBF32 (--yellow), violet #7B3FE4 (--violet), pink #FF7AB6 (--pink), white #FFFFFF; success text #0A7A2F (veg mark green from globals.css)
- Secondary text: #3A322B / #4A4038; muted track #D8CFC0
- Borders: 3px solid #080808; cards radius 16px; chips/buttons radius 999px; hard offset shadows 4px–12px 0 #080808
- Display font: Anton (from the project's design tokens)
- Body font: Archivo Variable (from the project's design tokens)
- UI feel: "funky comic food festival" — cream paper, halftone dots, sticker rotation, violet chat header, yellow result art, red primary buttons; no glassmorphism, no dark mode
- Strongest visual elements: white chat card with violet header and dish cards; white preview card with red "Yes, place it" button; white live tracking card with red Live badge and circled step markers; yellow hero with red outline word

## Share copy (draft)
I built Twiggy Genie: say "veg dinner under ₹350, no peanuts, in Mumbai" and it searches 120 restaurants, hides unsafe dishes, and places the order only after you say yes.

## Audio direction
- Role: cinematic support with a dense rhythmic layer
- Music: happy-beats-business-moves-vol-10-by-ende-dot-app.mp3 (punchy, 109.96 BPM), copied to composition assets
- Music treatment: start at 0s, volume ~0.32, full bed, fade out over the last 1.2s; duck slightly under the final CTA hit
- Music cue guidance: bundled preset `happy-beats-business-moves-vol-10-by-ende-dot-app.music-cues.json` (covers 0–25s); 25–35s cue detection at composition time via `npx hyperframes beats`. Strong cues near 4.1s (scene 2), 15.82s (scene 4), 20.19s (scene 5) as optional lock points.
- Audio-reactive treatment: subtle; radial glow and the light overlay on the main cards breathe with RMS energy. No waveform or equalizer graphics.
- SFX posture: dense and motion-matched; FFmpeg-synthesized whooshes, rising swell and sub-bass hit plus bundled UI clicks, keypresses, drops and impact hits
- Audio-coupled moments: scene 1 heading slam; scene 2 typing key ticks, card arrivals, filter ping; scene 3 click on "Yes, place it", reject buzz on the ambiguous yes, confirm ding; scene 4 status step ticks; scene 5 count-up/arrival hits; scene 6 swell into sub-bass logo hit
- Restraint rule: SFX never mask the music beat or the readable holds; no high-frequency screech, no continuous noise

## Storyboard

### Scene 1 — Hook — 4.0s
Yellow paper frame. Comic colour bars sweep horizontally. "TELL ME" snaps in, then "THE CRAVING." slams in huge red with an ink outline and hard shadow. Small sticker pill top-left: "TWIGGY GENIE". Sub-line below: "Twiggy Genie turns plain words into a real order."
Sequential/interaction: yes — headline words arrive 0.15s apart, each with a sharp snap.
Audio intent: bold open; glitch + rising swell into the full bed.
Audio-coupled idea: glitch SFX and soft impact on word arrivals; swell rises through the last 0.8s.
Music: bed starts on the first beat.
Transition mood: dramatic — light-sweep wipe → Scene 2.

### Scene 2 — Ask Genie — 7.0s
White chat card tilts in at 3D perspective with a violet header. User bubble types "veg dinner under ₹350, no peanuts, in Mumbai". Genie reply appears. Three result cards spring in one by one: "Veg Dum Biryani ₹231", "Paneer Tikka Bowl ₹189", "Dal Khichdi ₹149" (fictional sample dishes in the app's card layout). A yellow pill reads "Unsafe dishes hidden for you".
Callout headline top-left: "DIET. ALLERGY. BUDGET. CHECKED IN CODE." (hold ≥ 1.4s).
Sequential/interaction: yes — typed query with cursor; 3 dish cards arrive one by one, each on a beat.
Audio intent: fast, tactile, intelligent.
Audio-coupled idea: keypress ticks while typing; card arrival ticks; small ping on the hidden-count pill.
Music: full bed.
Transition mood: hard — fast zoom-pan into the next card → Scene 3.

### Scene 3 — The Gate — 7.0s
White preview card centers with a 3D tilt, fast zoom-in. Header "Confirm order from Masala Cafe 68", line "1 × Veg Dum Biryani — ₹231", line "1 × Paneer Tikka Bowl — ₹189" (sample), "Total · ETA 25 min — ₹340". Cursor types an ambiguous message "yes but make it two" → red cross badge "NOT A CLEAR YES — no order placed". Then the big red button "Yes, place it" gets clicked → yellow "ORDER PLACED". A second chip slides in: "Above ₹2,000? Genie asks again."
Callout headline: "IT ONLY PLACES THE ORDER ON A CLEAR YES."
Sequential/interaction: yes — cursor click on the real button; reject then confirm state.
Audio intent: tension, then payoff.
Audio-coupled idea: click SFX on button press; short error buzz on rejected yes; confirm ding on ORDER PLACED.
Music: full bed.
Transition mood: dramatic zoom through the "ORDER PLACED" card → Scene 4.

### Scene 4 — Live tracking — 7.0s
White tracking card: red "● Live" badge, order "Masala Cafe 68", stepper "Placed → Accepted → Preparing → Out for delivery → Delivered". Steps fill yellow (final step red) one by one with a moving red progress line. Callout: "FROM 'PLACED' TO 'DELIVERED', LIVE." Small label: "Live status over SSE."
Sequential/interaction: yes — 5 steps activate one by one.
Audio intent: confident, moving forward.
Audio-coupled idea: soft tick per step, chime on Delivered.
Music: full bed.
Transition mood: hard cut → Scene 5.

### Scene 5 — Rapid highlights — 5.5s
Four fast full-frame cards cut in rhythm, each in a brand colour: "120 RESTAURANTS" on yellow, "3,000 DISHES" on violet, "8 MCP TOOLS" on red, "BOOK & SCROLL MENU" on ink, each with a quick light-sweep, halftone dots and a small sticker kicker.
Sequential/interaction: yes — four cards, ~1.2s each, hold readable.
Audio intent: accelerating montage.
Audio-coupled idea: impact hit per card; whoosh between cuts.
Music: full bed, rising.
Transition mood: clean sweep → Scene 6.

### Scene 6 — Outro / CTA — 4.5s
Cream paper frame with halftone dots and a yellow glow. Project's Genie mascot in a yellow ink-bordered badge pops in with a spring. Logotype "TWIGGY GENIE" in Anton, "GENIE" in red with an ink shadow, letter by letter. Line: "Tell me the craving. I'll find the meal." Red CTA pill: "twiggy-genie-nine-sandy.vercel.app". Final sub-line: "Order only after you say yes."
Sequential/interaction: yes — logo letters arrive, then tagline, then CTA pill.
Audio intent: clean, confident landing.
Audio-coupled idea: rising swell before the logo, then sub-bass hit + bell on the logo landing, music fades.
Music: fade out over the last 1.4s.
Transition mood: end.

**Music mood for this video:** punchy, modern, driving
**Audio summary:** Punchy beat bed with synthesized whooshes, swell and sub-bass hit, plus crisp UI clicks and keypresses synced to every interaction.
