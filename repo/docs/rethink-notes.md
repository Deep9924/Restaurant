# TableTap — Rethink Notes (Phase 1 of the rework)

Written 2026-12-06 after driving the current deployed app screen by screen
(code-level walk of every screen + the live API flows verified in the audit).
Tap counts exclude typing and scrolling unless noted. All settled product
rules (session gating, staff approval before kitchen, soft flags, combined
tables, split-bill rules, CASL opt-in after payment, delivery quote routing,
money/tax math, audit security fixes) are unchanged by this rework — only the
number of steps and where things live changes.

## Design principles applied

1. One primary action per screen, always visible.
2. The next step is always obvious without instructions.
3. Nothing important hides behind a menu when it could be a button.
4. Anything shown can be edited where it is shown, until it is genuinely
   locked (a submitted order is locked; a cart line never is).
5. Staff screens are optimised for the three things staff do 95% of the
   time: approve orders, open/close tables, answer calls.
6. Guest flow, first time, zero learning: scan → pick → adjust → send →
   track → pay.

---

## Job 1 — Guest orders a meal and pays

### Before (9 taps for two dishes, one with a required modifier)
1. Scan QR, menu loads.
2. Type name into the "Your name" field planted in the middle of the menu
   (only enforced at the very end — forget it and Send fails with an error,
   scroll back up, type, scroll back down: +3 taps and a dead end).
3. Tap dish → item sheet → tap required modifier → tap Add.
4. Second dish: tap dish → sheet opens even when the dish has NO options →
   tap Add.
5. Tap "Send order" on the cart bar.
6. Tap "Bill & pay" tab. 7. Tap "Pay by card".

Friction found:
- Name demanded up front, punished at the end. Worst of both worlds.
- Every dish forces the full item sheet, even option-free dishes.
- Cart lines show only an ✕. No quantity edit (known defect), no way to
  fix a note or a modifier without deleting the line and starting over.
- Cart bar is a tall permanent panel (up to ~40% of a phone screen) whose
  line list scrolls inside a small inner box.
- With no open session, dish cards are dead — a browsing guest cannot even
  open a dish to see its photo/options. Menu-only mode is a dead end.
- Bill tab gives no hint that money is due or how much.
- The pay screen leads with three equal buttons, one of which is a
  developer test ("Test a declined card").

### After (8 taps, 7 for a returning guest; every edit is 1 tap)
1. Scan → menu. No form anywhere. Dishes are tappable even before the
   session opens (sheet opens in browse mode; ordering controls appear
   when the table is open).
2. Dish with options: tap dish → tap modifier → Add (identical lines merge
   automatically instead of stacking duplicates).
3. Dish without options: one tap on the card's + button. Once in the cart,
   the card itself carries a − qty + stepper.
4. Compact cart bar (one line: "3 items · $41.50 — Review order") → review
   sheet: every line has a stepper (minus at 1 removes), tapping a line
   re-opens it pre-filled to fix modifiers/notes, name field lives here
   (remembered from last visit, so usually pre-filled), one "Send order"
   button.
5. Lands on Table orders automatically (unchanged). "Bill & pay" tab shows
   the amount due when there is one. Pay = tip tap + one Pay button; cash
   is the secondary button; the declined-card simulator is demoted to a
   small text link (still available for demos, no longer a peer of Pay).

## Job 2 — Guest edits or reorders before submitting

### Before
- Change quantity: ✕ the line (1), re-open the dish (2), re-pick the
  modifiers (3+), re-add (4). Modifier and note choices are lost.
- Fix a note/modifier: same delete-and-redo path.
- Order the same again after submitting: rebuild from the menu by memory,
  ~3 taps per dish plus modifier picks.

### After
- Quantity: one stepper tap, anywhere the line appears (cart sheet, dish
  card for plain dishes). Totals update instantly.
- Modifiers/notes: tap the cart line → sheet pre-filled → Save. One line,
  same identity, nothing else disturbed.
- Reorder: each past order on Table orders gets "Order again" — one tap
  re-adds its items to the cart (modifiers matched by name against the
  current menu; anything that no longer exists is skipped and named in a
  toast). Then Review → Send as usual.

## Job 3 — Staff: open a table, approve, handle a call, close & settle

### Before
- Open: tap table (1) → panel → Open session (2). Fine on desktop; on a
  phone the panel renders below calls + pending + floor + reward redeem,
  i.e. a long scroll away from the tap.
- Approve: 1 tap. Already optimal.
- Call: "On my way" 1 tap. Already optimal.
- Close: tap table → scroll to panel → Close session → Confirm (3 taps +
  scroll). If the bill is open, close is refused by the server and the
  panel doesn't say what to do next.
- Every table card permanently carries a "Select to combine" checkbox —
  clutter for a feature used a few times a night.
- Reward redeem (rare) sits in the main column pushing the floor down.

### After
- Mobile order becomes: calls → pending approvals → floor → table panel →
  reward redeem. The panel is one short scroll from any table tap.
- Combine becomes a mode: "Combine tables" button in the floor header;
  checkboxes and the combine bar appear only inside the mode; leaving the
  mode clears the selection. Normal floor is clean.
- Close panel states the blocker in place: when a balance is open it says
  guests can pay from their phones or cash can be confirmed above, right
  where Close lives. Cash-confirm and write-off rows unchanged.
- Approve and call handling unchanged (already 1 tap).

## Job 4 — Kitchen works a rush

### Before
- One Done tap per item. A 6-item ticket = 6 taps, even when the whole
  ticket is plated at once. No other friction found: station tabs, timers
  from approval time, oldest-first order are all right.

### After
- Each ticket gets "All done" in its header when 2+ items are queued —
  whole ticket bumps in 1 tap; per-item Done remains for partial work.
  6-item ticket: 6 taps → 1 tap when plated together.

## Job 5 — Owner edits a price and 86s an item

### Before
- 86 an item: Menu tab → toggle. 2 taps. Already right.
- Edit a price: IMPOSSIBLE. There is no edit. The only path is Remove the
  item and re-add it through the Add form (~12 fields/taps) — and the
  re-added item is a new item, so its modifier groups are silently lost.
  This is the single worst process in the app.

### After
- Tap the price on the item row → inline editor → type → Save. 2 taps,
  uses the existing saveItem endpoint with the item's id (the server
  already supported update; the UI never exposed it). All other fields,
  including allergens/tags/spice/modifier groups, are preserved.
- An Edit button loads the item into the form for name/description/photo/
  category/station changes, with Cancel; saving preserves the fields the
  form doesn't show.

## Job 6 — A new restaurant sets up

### Before
- The Setup tab is a passive checklist: it tells you what is done but not
  where to do the rest. A new owner must guess that "Branding" lives in
  Settings, "Floor" in Tables & QR, etc.

### After
- Every incomplete step gets a "Go" button that jumps straight to the tab
  that completes it (test run links out to the staff screen). Manual
  confirms (payments, go live) stay manual, per the audit decision.

---

## What is NOT changing

- API contracts: no endpoint, payload, or status-code changes. ("Order
  again" matches modifiers by name client-side precisely so the order
  payload doesn't need modifier ids added.)
- Server rules: session gating, approval flow, flags, role matrix, rate
  limits, IDOR keys, tax/tip math, split shares, delivery routing.
- POS: already has steppers everywhere and a single primary action
  ("Send to kitchen"); verified in the walk, left alone.
- Component/service structure: all changes land inside the existing
  components/<area> files and thin pages.
