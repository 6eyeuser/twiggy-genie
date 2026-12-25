# UI inventory — Twiggy Genie web app

Last read: 2026-12-25. Source of truth for the redesign in branch `ui-redesign`.

## Pages

### / (home)
- Redirects to /chat if logged in, /login if not.
- No UI of its own.

### /login
- Renders `<AuthForm mode="login" />`.
- Single centered column, max 420px.

### /signup
- Renders `<AuthForm mode="signup" />`.
- Same layout as login. Adds Name field.

### /chat (main)
- Two-column: conversation (flex) + cart/status column (340px).
- Mobile (<=860px): single column.
- Header: none per-page; global Nav in layout.
- States:
  - loading (spinner + "Loading your chat…")
  - empty (orb emoji + greeting "Hi! Tell me what you feel like eating…")
  - messages (user right, assistant left, trace collapsible under assistant bubbles)
  - busy (spinner line "Genie is checking your request…")
  - error (error box with Dismiss button)
  - preview card (when pending_preview arrives)
  - cart card (items, total, ETA, warnings, clear button)
  - order status card (steps, cancel button when cancellable)
  - recent orders list (when >1 order)

### /profile
- Single column, max 720px today.
- Sections: header, welcome notice, error, saved notice, City+Name row, Delivery address, Diet segmented control, Allergens chips, Budget field, Save back button.
- IDs used by tests: #p-city, #p-addr, #p-name, #p-budget.
- Labels: City, Name, Delivery address, Diet, Allergies, Default budget per order, Save profile.
- Texts: "Profile saved", "Vegetarian" (diet label), "Account created…"

### /tokens
- Single column, max 760px.
- Header, description, error, fresh-token notice with Copy/Copied, create form, tokens list, empty state, back link.
- Create shows token once with Copy button → "Copied".

### /api/agent (POST)
- SSE endpoint. Not a page. Emits text/tool/preview/cart/order/state/error/done.

## Components (current)
- Nav (topbar, brand + links, authed state)
- AuthForm (login/signup, Name/Email/Password, Sign up/Log in, inline error, spinner)
- ChatPage (entire chat UI inline, no separate components)
- globals.css: tokens, buttons, inputs, cards, bubbles, trace, composer, preview-card, status-steps, badges, spinner, fade-in
- No IconButton, Field, Chip, SegmentedControl, Sheet, Toast, Skeleton, EmptyState, VegMark, SpiceMeter, PriceText, Orb, MobileNav yet.

## Test anchors to preserve
- Labels: "Name", "Email", "Password", "Message to Genie", "Order preview", "Cart", "Order status"
- Buttons: "Sign up", "Save profile", "Send", "Confirm order", "Cancel"
- Texts: "Profile saved", "Vegetarian", greeting "Hi! Tell me what you feel like eating"
- IDs: #p-city, #p-addr
- `<details class="trace">` structure

## Hard rules
- Presentation only. No change to guardrails, confirmation gate, APIs, MCP tools, server.
- Never invent data: no dish photos, calories, protein, ratings, driver names beyond what tools return.
- Keep test labels/buttons/texts/ids above.
- "Order status" must not exist before an order is placed.

## Design refs
- folder: design-refs/ (gitignored, never commit)
- today: no files yet — wait for user to drop images, or design from the spec tokens.

## Screenshots
- before: docs/screenshots/before/ (375px + 1280px per page)
- after: docs/screenshots/after/
