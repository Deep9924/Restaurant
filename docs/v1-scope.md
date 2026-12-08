# QR Table Ordering — V1 Scope
Prepared 2026-12-06. Based on the WebSoln Labs reel (QR menu → order → kitchen display → pay at table).
Updated 2026-12-06: retention layer added from the Telotree reel (opt-in capture → reward → review → birthday/expiry reminders → referral). See section 11.
Updated 2026-12-06 (2): SaaS white-label / own-website hosting + their branding (section 12), and recommendations from cart/notes + AI layer (section 13).

Working name: none yet. Do not brand until decided.

## 1. What v1 is
One restaurant, dine-in only. Guests order and pay from their phone at the table. Orders fire straight to the kitchen by default; an owner setting switches the restaurant to staff-approve-first instead (§4). Kitchen works from a live display by station. Owner sees the floor and the day's sales.

Built on Deep's existing stack: Next.js + TypeScript, Drizzle + MySQL, Stripe, hosted the same way as LocalEvents/OnWheels. Realtime via polling first (5s staff/KDS refresh is enough for one restaurant); add websockets only if pilot shows lag complaints.

## 2. In v1 / Out of v1
IN:
- Guest: QR menu, item detail (photo, allergens, spice, modifiers, sizes), cart, order, order status, call waiter, pay (full bill only), tip, emailed receipt, review link
- Staff tablet: open/close table session, approve/reject incoming orders, floor map with table states, call-waiter queue, mark items served, close table
- Kitchen Display (KDS): orders by station (e.g. Grill / Fryer / Drinks / Cold), timers with late highlighting, bump (done) per item and per order
- Owner: menu editor (categories, items, modifiers, prices, 86/sold-out toggle, station assignment), tables + QR generation, tax/tip settings, daily sales + order report, staff PINs and roles
- Fallback ordering: staff can enter an order manually on the tablet for guests with no phone

RETENTION (added 2026-12-06, phased — see section 11):
- In v1: opt-in guest capture AFTER payment (never before the menu), next-visit reward code, review prompt (already in), points on spend
- In v1.1: automated birthday / reward-expiry / win-back messages, bring-a-friend referral codes
- AI chat menu: v1.1+ only, guarded (section 11)

OUT (v1.1 or later):
- Split bill (by guest / by item) — messiest flow, pilot first without it
- Games, WiFi portal — demo fluff, no pilot value
- Takeout / delivery / pre-ordering
- Printer integration (KDS only in v1; add thermal print as backup if pilot kitchen demands it)
- Inventory, staff scheduling, multi-location

## 3. Screens
Guest (phone, no app, no account):
1. `/t/[token]` — menu home: categories, search, item cards
2. Item detail — modifiers (required/optional), quantity, special instructions + allergen note field
3. Cart — shared per table session, shows who added what (guest picks a display name or "Guest 2")
4. Order placed — live status: Pending approval → In kitchen → Served; cooking timer estimate
5. Call waiter — one tap, with reason chips (Water, Bill, Help, Other); cooldown to prevent spam
6. Pay — bill summary (items, tax breakdown, tip presets + custom), Stripe Payment Element (card, Apple Pay, Google Pay), cash option = "pay at counter" flag for staff
7. Done — receipt by email (optional field), 1-tap review link (Google review URL set by owner)

Staff tablet (logged in, PIN):
8. Floor map — tables with state: Empty / Ordering / Waiting kitchen / Eating / Help / Bill requested / Paid
9. Incoming orders — approve / reject / edit quantity, with allergen notes highlighted
10. Table detail — session items, add manual order, mark served, apply discount (manager PIN), close session
11. Call-waiter queue — acknowledge + clear

Kitchen (any browser, TV/tablet):
12. KDS board — columns by station, order cards with table #, elapsed timer (green → amber → red at owner-set thresholds), bump buttons

Owner (desktop + mobile):
13. Dashboard — tables live, orders today, sales today, avg prep time, late orders
14. Menu editor, Tables/QR, Settings (tax rates, tip presets, prep-time thresholds, review link), Staff & PINs, Reports (daily close-out, CSV)

## 4. Core flow (with the security built in)
1. Staff opens a session for Table 5 → system creates a session with an expiry (e.g. seating + 3h)
2. Guest scans the table QR. The QR itself is permanent per table but only contains a signed table token — it does NOT open ordering on its own. Ordering works only while a session is open; a scan with no open session shows the menu read-only ("ask staff to start your table")
3. Guests on the same session share one bill, separate carts merge at order submit
4. Order submitted → fires to KDS stations immediately (default, auto mode — see the order-review setting below). Kitchen bumps items → guest status updates; staff mark served
5. Guest pays in full via Stripe, or flags cash → staff confirm cash received
6. Staff closes session → QR ordering for that table locks until next seating

Order review setting (added 2026-12-06, Deep: "if they ordered it, why does the restaurant have to approve"): owner setting `orderReviewMode`, DEFAULT `auto`. Auto: a submitted order goes straight to the kitchen; staff see it live and can VOID it before it's done (voiding a prepaid website order refunds automatically, audit-logged). Manual: the original pending-approval flow — order waits PENDING, staff approve → fires to KDS, reject → guest sees reason; nothing is charged before approval in manual mode. The soft detection flags (perimeter, multi-table phone, late join) compute and display in both modes (informational on the order card in auto mode); the one-pending-per-phone rule applies in manual mode only (auto has no pending state), and block-a-phone + rate limits work in both.

This kills the reel's biggest hole: a photographed QR is useless without an open session.

Photographed-QR model (FINAL, simplified 2026-12-06 — Deep rejected PIN, join windows, and rotating QR as friction/cost that lose the point): QR codes are STATIC and PRINTED, one cheap stand per table, printed once. No screens, no rotation, no codes, no join approvals. Protection is: (1) ordering only works while staff have opened that table's session, otherwise the menu is read-only; (2) in manual review mode every order arrives PENDING for staff approval; in auto mode (default) a prank order from a photographed QR (even in-restaurant, e.g. from the washroom) is caught by the soft flags and costs one staff tap to VOID before it's cooked — and dine-in orders are never charged before the bill is paid at the end anyway. Plus rate limiting so one phone can't flood a table with orders. Residual risk accepted: a prank is a nuisance tap, never a loss — same model real QR-ordering systems run on.

Split-bill failure (added 2026-12-06, design now even though split ships v1.1): each share is a separate payment. A paid share locks and is never re-charged (idempotent retries). A failed share leaves an open balance: the session cannot close until it is zero or staff resolve it — another guest takes the remainder, remainder merges back to one bill, cash at counter (staff-confirmed), or manager write-off with PIN + audit log. Failed guest can retry another card or receive a payment link. Staff floor view shows open-balance tables flagged.

Multi-guest, one table (confirmed 2026-12-06): one shared session, but each phone keeps its OWN cart under a name label — no shared-cart overwriting. Submitted rounds land under the same session; the table's-orders list shows who ordered what; a guest edits/removes only their own unsubmitted items. The bill is one session-level bill with a per-person breakdown (which is also what makes split-bill in v1.1 easy); when one guest pays, every other phone sees it as paid.

## 5. Data model (MySQL / Drizzle)
- `restaurants` — tenant root: name, slug, timezone, currency, review URL
- `staffUsers` — restaurantId, name, role (owner/manager/server/kitchen), pinHash, active
- `diningTables` — restaurantId, label, qrTokenHash (signed token, rotatable), active
- `menuCategories` — restaurantId, name, sortOrder, availableFrom/To (optional)
- `menuItems` — categoryId, name, description, priceCents, photoUrl, allergens (json), spiceLevel, stationId, is86ed, active
- `modifierGroups` / `modifiers` — group: name, required, min/max picks; modifier: name, priceDeltaCents
- `stations` — restaurantId, name, sortOrder
- `tableSessions` — tableId, status (open/ordering/paid/closed), openedBy, openedAt, closedAt, expiresAt, guestCount
- `sessionGuests` — sessionId, displayName, createdAt (no account, cookie-scoped)
- `orders` — sessionId, status (pending/approved/in_kitchen/served/cancelled), idempotencyKey (unique), subtotalCents, taxCents, tipCents, totalCents, placedAt, approvedBy
- `orderItems` — orderId, menuItemId, nameSnapshot, priceSnapshotCents, qty, modifiersSnapshot (json), instructions, allergenNote, stationId, status (queued/cooking/done/served)
- `waiterCalls` — sessionId, reason, status (open/acknowledged/cleared), createdAt
- `payments` — order/sessionId, provider (stripe/cash), stripePaymentIntentId (unique), amountCents, tipCents, status, receiptEmail
- `auditLog` — restaurantId, actor, action, entity, entityId, createdAt (discounts, rejects, session closes, PIN changes)
All money in cents. All queries scoped by restaurantId. Price/name snapshots on order items so later menu edits never rewrite history.

## 6. Security controls (from the edge-case review)
- Signed QR tokens on a static printed stand (token can be invalidated server-side if a stand is ever replaced — no screens, no dynamic QR); ordering gated on an open, unexpired session
- Order gate before kitchen is the owner's choice (orderReviewMode, §4): manual mode = staff approval gate, no exceptions in code; auto mode (default) = orders fire immediately and staff void is the control, with flags + blocking + rate limits unchanged
- Rate limits: orders/min per session, waiter calls (1 open call per table + 60s cooldown), menu reads per IP
- Idempotency keys on order submit and payment create — double-tap never double-fires or double-charges
- Stripe only for cards (Payment Element + webhooks verified by signature); never store card data; cash is a staff-confirmed flag, not a guest claim
- Tenant isolation on every query + tests, same pattern as LocalEvents
- Staff: hashed PINs, role checks server-side, floor tablet auto-locks, owner actions (discount, void, close) need manager PIN and land in auditLog
- Receipt/review links: unguessable token, expires with session + 24h
- Guest PII kept minimal: receipt email only, deleted/anonymized in reports after 90 days (owner setting)
- Canada: GST/PST/HST rates set per restaurant province; alcohol category flag for different tax treatment; tip calculated on pre-tax subtotal (configurable)

## 7. Edge cases handled in v1 design
- No phone / dead battery → staff manual order on tablet, same session and bill
- Internet drops at restaurant → orders already fired stay on KDS (local state kept, resync on reconnect); new ordering pauses with a clear guest message, never a silent lost order
- Item 86ed mid-cart → blocked at submit with a clear message, rest of cart intact
- Two guests submit at the same second → separate orders, same session, both need approval; bill is session-level
- Guest pays, then orders dessert → new order on same session; session can't close with unpaid orders
- Card declined → order stays unpaid, staff sees it, guest can retry or pay cash
- Table transfer/merge → manager action in v1: close one session, move unpaid orders (audit-logged)
- Double seating → closing a session immediately invalidates its guest cookies/tokens

## 8. Pilot — what one restaurant needs
- 1 restaurant in Regina area, 6–15 tables, owner willing to run it for real dinner services
- Hardware they likely already have: 1 tablet (staff), 1 kitchen screen/tablet, guest phones. QR stands/cards printed (cheap, one-time)
- Menu loaded once (owner editor or we import from a photo/PDF menu manually for pilot)
- Stripe account for the restaurant (their own — money goes to them; platform fee model decided before pilot, e.g. flat monthly, no per-order cut for pilot)
- Run plan: staff-training 30 min, soft launch on a quiet weeknight, then 2 weekends; success = orders through system with no lost orders, prep times visible, staff would keep it
- Feedback loop: weekly 15-min owner call during pilot; log every manual workaround staff invent — those are the v1.1 list

## 9. Rough build order (estimate, not a promise)
1. Tenant + staff/PIN + menu editor + tables/QR
2. Guest menu + cart + session gating
3. Orders + staff approval + KDS
4. Payments (Stripe) + receipts + close-out report
5. Floor map + waiter calls + polish + tests
Each step deployable and testable on its own, same check-then-push flow as the other projects.

## 11. Retention layer (Telotree reel, added 2026-12-06)
The reel's loop: scan QR → hand over name/phone/email/birthday for a free appetizer next visit (code, 14 days) → AI chat menu → Google review after → birthday text 7 days before + reward-expiry reminder → return, redeem, points grow → bring-a-friend discount → friend enters the same loop. Sold as a $2,000 system.

We take the loop, fix its two problems:
1. **It gates the menu behind personal data.** Its own comments hated this ("I don't go to a restaurant to mess with an interface", spam fears). Our version: menu and ordering need NO data, ever. The offer appears once, after payment, on the Done screen + receipt email: "Get a free appetizer on your next visit" — opt-in only.
2. **It spams by text with no consent model.** In Canada that's CASL: marketing SMS/email needs express consent, sender ID, and a working unsubscribe on every message. Consent is captured as its own unticked checkbox, timestamped, separate from ordering.

In v1:
- Guest profile: first name, phone OR email, birthday as month/day only (no year — less sensitive, enough for birthday offers)
- Reward: single-use code tied to the guest's phone/email, owner-set offer + expiry (default 14 days), staff confirm redemption on the tablet (code entry or scan), can't stack with other offers
- Points: simple — 1 point per $1, balance shown on the reward screen; points are a marketing balance, never cash, no transfer
- Review prompt: already in v1 (Done screen + receipt) — keep it after payment, never before food arrives

In v1.1 (needs the messaging plumbing):
- Automations, owner-toggleable, each with caps: birthday message 7 days before, reward-expiry reminder at 3 days left, win-back at 45 days no visit, referral "bring a friend" code after a paid visit
- Channel: email first (Resend, near-zero cost). SMS later only if pilot asks — per-message cost + CASL + a provider (Twilio) + opt-out handling (STOP)
- Referral: friend's code gives the friend the new-guest offer and credits the referrer points only AFTER the friend's paid visit — never on share/click

AI chat menu (v1.1+, guarded):
- Answers ONLY from the restaurant's menu data (retrieval over items/descriptions/allergens), can add to cart
- Hard rule: allergen answers quote the stored allergen field verbatim and say "confirm with staff" — the AI never invents or clears an allergen. A wrong gluten answer is a health/legal risk, not a UX bug
- Falls back to normal search/filter ("gluten-free" filter chip) when unsure; the filter ships in v1, the chat is the layer on top

New data model:
- `guests` — restaurantId, firstName, phone (unique per restaurant), email, birthdayMonth, birthdayDay, marketingConsentAt, consentSource, unsubscribedAt, pointsBalance
- `rewards` — guestId, codeHash, offerText, status (issued/redeemed/expired/revoked), issuedAt, expiresAt, redeemedSessionId
- `pointLedger` — guestId, delta, reason (earn/redeem/referral/adjust), orderId, createdAt (balance is derived, ledger is truth)
- `referrals` — referrerGuestId, code, friendGuestId, status (shared/visited/credited), createdAt
- `messageJobs` — guestId, type (birthday/expiry/winback/referral), channel, scheduledFor, sentAt, status, dedupeKey (unique — a job can never send twice)

Extra security / edge cases:
- Reward fraud: one reward per guest per campaign, redemption needs staff confirm, codes are hashed + unguessable, rate-limit code attempts
- Self-referral / multi-account: referral credit only after a paid visit, one new-guest reward per phone number
- Points liability: owner sees outstanding points/rewards value on the dashboard; expiry is owner-set and shown to the guest up front
- Unsubscribe/suppression list is checked before EVERY send; a guest who opts out gets no marketing messages, transactional receipts still go
- Birthday + phone = sensitive combo: guest data is per-restaurant siloed, never shared across restaurants, export/delete on request (privacy policy line)
- Message timing: restaurant timezone, never send before 9am / after 8pm local

## 12. SaaS: on their own website, in their colours
Yes — this is the SaaS shape. We host and run everything; the restaurant never touches a server. It just *looks* like theirs in three ways, by tier:

1. **Our subdomain (all tiers):** `theirname.<platform>.ca` — menu, ordering, guest pages. Zero setup for them.
2. **Embed on their own website (all tiers):** a "View Menu / Order" button or an embedded menu block on their existing site (Wix, WordPress, Squarespace, custom). Embed is link-out or iframe of the menu only — payment and table sessions always open on the ordering pages, so a broken/old restaurant website can never break checkout.
3. **Custom domain (Pro tier):** `order.theirrestaurant.com` via a CNAME they add once; we auto-issue SSL. Verified by DNS TXT record before it goes live, so nobody can claim someone else's domain.

Branding per restaurant (owner settings, applied everywhere the guest looks):
- Logo (PNG/JPG upload, no SVG — same rule as OnWheels), cover photo
- Primary colour + accent colour — stored as theme tokens, guest pages, emails, receipts, and QR landing all render in their colours; contrast is checked automatically so white text on a pale yellow brand colour gets darkened text instead of an unreadable page
- Font: pick from a small curated set (no arbitrary uploads)
- Restaurant name, tagline, hours, address in the header/footer
- "Powered by" line: small on Basic, removable on Pro — that's a tier difference restaurants actually pay for

What we do NOT offer: self-hosting our code on their server. That's a licensing/support dead end (no updates, no security patches, forks everywhere). Custom domain + embed gives them the same "it's on my website" feeling with none of that.

SaaS plumbing this needs from day one (already mostly in the model):
- Tenant resolved from domain/subdomain on every request; tenant isolation tests cover the domain path too
- Per-tenant Stripe Connect (their money → their account; platform fee taken as application fee if % model is chosen)
- Embed security: iframe allowed only on the restaurant's own registered domain (frame-ancestors), everything else blocked
- Platform admin view (ours only): tenants, status, billing, suspend — separate from restaurant owner login
- Subscription billing for the restaurants themselves (Stripe Billing): Basic / Pro, trial, dunning emails; a restaurant that stops paying goes menu-read-only, never loses its data mid-service

## 13. Recommendations + AI (from cart and notes)
Yes, AI helps here — as the second layer, not the first.

**Layer 1 — rules, ships in v1 (free, explainable, no AI risk):**
- Owner-set pairings: "Goes well with" on item and cart pages (curry → naan / rice, burger → fries / drink)
- Similar dishes row: same category, shared tags (veg, spicy, grilled), price-near
- Popular together: from the restaurant's own order history once there's data ("guests at this restaurant also ordered…") — never fake, hidden until a pairing has real orders behind it
- Note chips above the free-text box: No onion, Extra spicy, Less salt, Allergy — chips are structured data the kitchen and the recommender can both trust

**Layer 2 — AI, v1.1:**
- Note understanding: guest writes "make it like last time, not too hot for my kid" → AI parses intent (milder, kid portion) and suggests the matching modifiers — guest confirms with a tap; AI never silently changes an order
- Cart recommendations re-ranked by AI using cart + notes + (for a returning, consented guest) their past orders and saved preferences: "you usually get the lemon chicken, it's also gluten-free"
- Menu Q&A chat (from section 11) shares this same engine
- Owner-side: AI drafts item descriptions and suggests new pairings from sales patterns for the owner to approve

**Hard guardrails (non-negotiable):**
- Allergen safety is a deterministic filter that runs BEFORE any recommendation, rule or AI: if a guest states an allergy anywhere (note, chip, saved profile), items carrying that allergen are excluded, not just de-ranked. AI never overrides this
- AI never sets prices, never adds an item without a guest tap, never invents a menu item or an ingredient
- If AI is down or unsure, Layer 1 rules answer instead — recommendations never block ordering
- Cost control: menu data cached/embedded once per menu change, not per request; AI spend is per-tenant visible on the platform admin

New data: `itemPairings` (restaurantId, itemId, pairedItemId, source: owner/system/ai-suggested, approved), plus order-history co-occurrence computed nightly — no new guest PII needed for Layer 1.

## 14. Floor layout + perimeter + detection flags (added 2026-12-06)
Floor layout — built by the restaurant, not by us: owner/manager uses a drag-and-drop editor in the setup wizard. Start from a template (small café grid / dining room / dining + patio + bar), add tables (shape + seats), drag on a snap grid, label, group into sections, drop fixed markers (kitchen, bar, entrance, washrooms). Schematic, not to architectural scale. The staff floor view renders exactly this layout and sessions attach to its tables. Editable any time, changes live. For the pilot, we can build it with the owner from their seating chart in 15 minutes.
SHIPPED (2026-12-06, platform pass — the editor lived in Owner → Tables & QR, not the setup wizard): each table stores posX/posY (percentages of its section zone, so one layout renders at any width) + shape (rectangle / round / square) on `dining_tables`. The owner editor (Owner → Tables & QR → Floor plan) drags tables inside per-section zones, sets shapes, auto-arranges, and saves (`saveTableLayout`, tenant-checked, audit-logged); the staff floor view defaults to the PLAN — sections as zones, tables at their arranged positions/shapes with live status colour + status text + open-bill amount, combined groups as one "T5 (+T6)" entry with a shared ring, tap opens the same session panel, combine mode works on the plan (tap toggles selection) — with the card LIST kept as a one-tap fallback view. Tables never placed are auto-arranged in the zone so the plan is never blank. At tablet width and up the staff screen is two-pane (floor left, session panel right, sticky). NOT built yet: fixed markers (kitchen/bar/entrance/washrooms) and starter templates — the editor starts from the auto-arrangement instead.

Perimeter (geofence) — also owner-set in the same wizard: address drops a pin automatically; owner drags it to the building centre; radius slider with presets (dining room ~50m / whole building ~100m / building + patio + parking ~200m) with the circle drawn live on the map; a "test from my phone" check from the farthest real guest spot (patio corner, last table) calibrates it — cover every real seat, no bigger. Perimeter is a SIGNAL, never a hard block: indoor GPS drifts 20–100m and the washroom is inside the perimeter anyway, so it can only ever raise a flag.
Map implementation (2026-12-06, Deep: "for map use the same carto one"): MapLibre GL with the public CARTO Voyager GL style, recoloured to the clean Google-like palette — same approach as LocalEvents. Used for the perimeter setup map (draggable pin + live radius circle) and the delivery-radius preview in owner settings. No billed Google Maps API; no CARTO key in client code (the basemap GL style is public).

Detection — honest limits + what actually works: a browser cannot tell a live camera scan from opening a photo of the QR, cannot see which WiFi a phone is on by name, and cannot place a phone at a specific table indoors. So detection = combined soft flags on the pending order, each stating its reason in plain words:
- Phone outside the perimeter (when location is available)
- Same phone opened several different tables' QR links in a short window — a real guest scans one table; a prankster scans many. Strongest signal we have
- New phone late into a session (already in)
Staff read the flag and make the approve/reject call. No flag ever auto-blocks a guest.
REMOVED (2026-12-06, Deep): the WiFi-network signal — most guests stay on cellular and never join restaurant WiFi, so it would flag normal guests constantly. Useless, out.

Free menu tier (added 2026-12-06, from the QRunchie reel): that product is only a free digital menu — no reprinting, instant price/item/offer updates. We already cover it and more; the takeaway is the on-ramp: a FREE menu-only tier on the same static QR (menu live-updates from the owner editor, QR never reprints), upgrading to ordering/kitchen/payments later on the same QR, branding, and menu. Free menu is how a hesitant owner starts; ordering is what they pay for.

## 15. Combined tables (added 2026-12-06)
Staff select 2+ tables on the floor view → Combine. First selected = primary; the group runs ONE session and ONE bill under the primary, seats add up. Every QR in the group joins the same session, and the guest header shows "Tables 5 + 6" so guests see it too.
Staff always know: combined tables are visually linked on the floor layout (shared outline/colour + "5+6" badge), the group is one entry in table lists, table detail lists member tables, and every order / KDS card / waiter call / bill is labelled "T5 (+T6)" — delivery goes to the primary table.
Merging live sessions: if both tables already have orders, everything moves under the primary session, paid amounts stay recorded, merge is audit-logged. Separating: instant when no orders; with orders, staff pick per order which table it moves to (or keep all on primary) and the freed table gets its own session.
Data: `tableGroups` (id, primaryTableId) + `diningTables.groupId` nullable — a session always hangs off the primary table; group membership is read from the tables, so floor, KDS, and bills can never disagree about which tables are in.
After the party leaves: closing the session dissolves the group by default — each table returns to its own tile, shows "needs clearing", staff tap to make it available, joined phones invalidated at close. The close action offers one checkbox, "Keep combined for the next party", for rooms that keep a big table set up. The closed session stores a snapshot label ("T5 + T6") so receipts/history never change after the group dissolves. Session expiry / end-of-day auto-close also dissolves the group — no table starts a new day still combined or locked.

## 16. Moving tables + split-bill cost (added 2026-12-06)
Move/transfer: staff pick an open session → Move → pick the new table. Orders, bill, and joined phones move with it; old table frees to "needs clearing"; the new table's QR joins the moved session; in-kitchen orders get a "Moved T5 → T9" flag on their KDS cards so runners deliver to the right table. Target table occupied: Merge (bills combine, as section 15) or Swap (two parties trade tables, each keeps its own session/bill, labels swap). All audit-logged. Rearranging tables in the layout editor never affects live sessions — sessions attach to the table/QR stand, not its position on the plan.

Split-bill cost — YES, it costs the owner more: Stripe Canada is 2.9% + 30¢ per successful card payment. The % is unchanged by splitting, but the 30¢ fixed fee is charged per share. $120 bill: one payment = $3.78 fees; split 4 = $4.68 (+90¢); split 8 = $5.88 (+$2.10). Each share is also its own refund/dispute surface. Product response: owner setting "one payment per table" (default for new restaurants) vs "allow split", with the estimated extra cost shown right in that setting; no guest-facing surcharge. This is a real argument for the per-person breakdown + one payer model in v1, with friends settling between themselves.

## 17. Multiple screens + onboarding (added 2026-12-06)
Multiple screens, one live system — not separate apps: owner screen (desktop + phone: dashboard, sales, settings, reports), staff tablet(s) (floor, approvals, waiter calls — 2+ tablets stay in sync, an action on one appears on all), kitchen screen(s) (one per station showing only that station's items, plus an optional all-stations screen; bumps update staff + guest views), guest phones (their session). Extra screens join by opening a pairing link on the device while signed in as staff/owner — no per-screen licence or install.

Onboarding wizard (first-run in the owner area, progress saved, resumable, "Setup: X of 10" indicator until done; go-live only when every step is actually complete):
1. Business basics (name, address, hours, phone, province tax rates)
2. Branding (logo, colours, cover) with live guest preview
3. Floor layout editor
4. Perimeter map + radius + phone test
5. Menu (categories/items, photos, allergens, stations)
6. Tables & QR — printable QR stands sheet
7. Staff + roles + PINs, pair extra screens
8. Payments — Stripe connect, one-payment vs split with the fee cost shown
9. Test run — a full test order guest → approve → kitchen → pay; required before go-live
10. Go live — subdomain live, website embed code, or custom-domain instructions + checklist summary

## 18. POS, printers, offline, waiter phone, integrations (added 2026-12-06, Retail Daddy reel)
That reel is a full POS (billing + tables + KDS + QR ordering, dine-in/takeaway/delivery, waiter app, desktop app, any printer, offline mode, Meta integration + API). New to us:
- POS/counter billing screen: staff build orders themselves (table or takeaway), take cash/card, print/email receipt. Same sessions/orders/kitchen flow as guest ordering — this also upgrades the no-phone fallback into a real billing screen.
- Printer support: kitchen tickets + receipts on standard thermal printers, alongside KDS (moved from "out" to in — kitchens trust paper backup). Orders carry a printed state.
- Offline tolerance: restaurant internet drops → staff tablets/KDS keep working from last synced state; approvals, bumps, POS orders queue on-device and sync on reconnect with a visible offline banner + sync status. Guest phones unaffected (own data). No order is ever lost to a dropout. (Full offline-first POS is a bigger build; this is queue-and-sync, stated honestly.)
- Offline sync detail (2026-12-06, Deep's questions): a guest order during a restaurant outage still reaches the cloud on the guest's own data and is stored PENDING — the guest sees "Order received, waiting for the restaurant to confirm", never a fake confirmation, and it lands on staff screens in order the moment any device reconnects. Restaurant screens stay in sync with EACH OTHER over the local network via a designated hub device (normally the POS/main tablet): offline actions are timestamped events, broadcast locally, queued for cloud; on reconnect they upload in order, idempotency keys prevent duplicates, and a genuine conflict (same order changed on two devices) is flagged to the owner, never silently merged. Relay: a staff device that still has internet (waiter's phone on cellular) can pull new guest orders from the cloud and share them to the other screens over the local network during a full outage. Guest status only advances when the cloud actually learns it — honest "restaurant is reconnecting" state instead of frozen fake progress.
- Waiter phone screen: compact per-server view (my tables, approvals, calls, add order) next to the shared tablet view.
- Integrations (platform layer): API keys + webhooks (order created/paid events) per restaurant; WhatsApp as an optional retention-message channel beside email.
- POS integration (added 2026-12-06, Deep's clarification — PLANNED, not built): TableTap orders must land IN the restaurant's existing POS, not on a second screen staff have to watch. Framing: "TableTap orders land inside the POS they already use." Order of work: (1) SQUARE first — menu import from Square, and order injection into the restaurant's Square POS: a TableTap order appears in their Square order list / KDS with the table number, items and modifiers, and their own printers fire from Square exactly as usual. (2) CLOVER second, via Clover app-market approval. (3) TOAST last — partner-gated program. Until a POS integration is connected, the TableTap staff/kitchen screens remain the order surface; the integration removes that second screen for restaurants that already run one of these POS systems.
- Delivery stays OUT as our own rider system; takeaway exists as a POS order type. Delivery via courier partners is IN — see section 19. Their "desktop app" = our web app on desktop, installable as PWA — no separate native app to maintain.

## 19. Delivery via courier partners (added 2026-12-06)
Yes — and the right route is NOT the marketplaces. Two different things:
(a) White-label courier APIs (IN): DoorDash Drive and Uber Direct exist exactly for this — guest orders on the restaurant's OWN website, their courier delivers, restaurant keeps the customer and pays no marketplace commission. Verified Canada pricing (Oct 2026 merchant pages): DoorDash Drive flat $8.50/delivery; Uber Direct distance-priced per delivery. Flow: address + radius check and courier quote BEFORE payment → guest pays food + delivery fee (per the fee modes below) → kitchen fires as normal → courier dispatched against prep time so the driver arrives as food finishes → guest gets a tracking link; provider webhooks feed courier status (assigned / picked up / delivered) into the same order timeline staff see. Edge cases: no courier or out-of-radius at quote time → offer pickup, never take the order first; courier late vs food ready → prep-padding setting; guest not home / failed delivery → provider outcome shown to staff, refund via the normal path.
Address entry (added 2026-12-06): free OpenStreetMap-based autocomplete (Photon, photon.komoot.io — no API key, no Google Places, no Canada Post; debounced, cached, fair-use) completes the address as the guest types; picking a suggestion supplies coordinates for the radius check and the courier quote. Free-text entry still works if the autocomplete service is unreachable (server falls back to its own distance handling). Attribution: © OpenStreetMap contributors.
Website orders are PAY-FIRST (added 2026-12-06, Deep's catch: "delivery and pickup just straight directly sent to kitchen? Without pay?"): a website order (pickup or delivery) is created in an `awaiting_payment` state that NO kitchen board and NO staff approval list reads. Only a succeeded payment promotes it — to the kitchen in auto review mode, or to staff review (pending) in manual mode. A declined or abandoned payment leaves the order parked in `awaiting_payment`: it never fires, never reaches the KDS, and cannot be approved (approve requires `pending`). Staff see parked orders in one clearly-marked "awaiting payment — not sent to the kitchen" list (whitelisted fields only) so abandoned checkouts are visible. The guest can retry payment on the same order via its access key (each attempt is its own payment row; a success is never double-charged). Guest status copy is honest: "confirmed — the kitchen has it" only appears once the order is really in the kitchen. Dine-in table orders are deliberately different: seated guests order first and settle the session bill at the end — unchanged. (Before this fix, the web flow inserted the order as `in_kitchen` in auto mode BEFORE attempting payment and only flipped it to rejected after a decline — an unpaid order could reach the kitchen, and a payment error left it there.)
Website ordering page = the guest experience (updated 2026-12-06, Deep: "why all this different layout for different stuff… it should feel like a proper website"): `/order` reuses the table-guest components (hero, category rail, dish cards, item sheet, cart bar, review sheet) so a customer who ordered at the table recognises the website instantly. It wears website chrome (the restaurant's own site header with name/address) and a wider desktop column. The Delivery | Pickup choice is a prominent segmented card directly under the hero — never a form at the bottom of the page; delivery expands its address block inside that card, pickup shows pickup details there. The review sheet shows the chosen type + address at the top and itemised totals (subtotal / tax / delivery / total) above a sticky-bottom Pay button. Add/quantity and Pay live at the BOTTOM everywhere (Deep reversed the earlier add-on-top call, 2026-12-06): dish cards carry their Add/stepper on a bottom row, the item sheet's Add bar is a sticky bottom bar, and both sheets pad their bottom by 24px + the phone safe area so nothing sits tucked against the screen edge.
Responsive standard for the ordering site (added 2026-12-06): deliberate breakpoints verified at 360 / 390 / 768 / 1024 / 1366 px — no horizontal scroll or clipped content at any of them; every touch target ≥ 44px (steppers, rail chips, segmented control, card Add buttons, sheet controls); WCAG AA contrast (no stone-400 body text on light surfaces) and labelled controls (visible label + `street-address` autocomplete on the delivery address, one h1, nav/section/aside landmarks); menu photos lazy-loaded at fixed dimensions so nothing shifts layout. At lg widths (1024+) the page follows standard ordering-site practice: content caps at a readable max width (6xl), the menu stays a two-column card grid, and the order lives in a sticky 360px panel beside the menu (same lines, totals and Pay action) instead of the bottom cart bar, which remains the phone/tablet pattern. The embed variant keeps the single column at every width.
Cheapest-courier routing (added 2026-12-06, Deep's ask): don't lock to one provider. Per delivery order, quote fee + ETA from every connected provider covering the address and dispatch through the lowest fee that meets the promised time; if it has no courier, fall to the next. Routing is INVISIBLE to guests (updated 2026-12-06, Deep: "choose best one automatically, don't show it"): checkout shows ONE delivery fee line and an ETA — no provider names, no quotes table, anywhere in the guest flow. Staff order detail shows the chosen courier + tracking link (needed for handoff); owner keeps the routing-mode setting (Cheapest default / Fastest / Preferred) and per-provider on/off. Known rates: Drive flat $8.50 in Canada, Uber Direct distance-based from ~$6.99 — so short trips usually go Uber, longer ones can flip to Drive's flat fee; that's exactly why per-order quoting wins.
Delivery fee modes (added 2026-12-06, Deep's ask): owner setting `deliveryFeeMode` — `pass`: guest pays the full courier quote. `flat`: guest pays one flat amount the owner sets (e.g. $4.99); the restaurant covers anything above it and keeps the difference when the quote comes in lower — flat means flat. `absorb`: free delivery for the guest, restaurant pays all. Optional free-delivery-over-$X threshold (owner-set subtotal, applies to pass/flat). The restaurant's true courier cost and the absorbed amount are recorded on every order and totalled in the owner daily report ("Delivery costs" line); the guest never sees either.
Skip: yes, Skip has the same white-label product — SkipGo: flat fee per delivery, no commission or subscription, restaurant keeps its customers. Catch: integration runs through Skip's partner/middleware onboarding (their listed partners: Smooth Commerce, Eigen, Deliverect) or a Skip partnership manager for their POS APIs — a "request access" connect flow, not instant self-serve like Drive/Uber Direct. Skip also publishes no rate card; SkipGo's per-delivery price is set in the restaurant's agreement.
Others that can integrate the same way: Fantuan (Canada, Asian-food courier network), the restaurant's own drivers (dispatch handled in-house), and local courier companies with an API. Marketplace-inbound aggregators (Deliverect, Chowly, Cuboh, Checkmate) remain the phase-2 route for (b).
(b) Marketplace orders (guests ordering inside the DoorDash / Uber Eats / Skip apps, 20–30% commission) flowing into our kitchen: phase 2 — those POS integrations are partner-approved per platform or via an aggregator (Deliverect/Chowly-type middleware), not a self-serve API. Not promised for v1.
Comparison for the owner, from the same verified figures: a $30 delivery order on a marketplace costs $6.00–$9.00 commission; on their own page it's the card fee ($1.17) + $8.50 Drive fee only when they choose delivery — and dine-in/pickup orders carry no delivery cost at all.

## 20. Platform: multi-tenant hosting, marketplace, theming (added 2026-12-06)
TableTap is a hosted platform, not a per-restaurant install (settles §12's shape in code). One deployment serves every restaurant; the restaurant is a TENANT resolved from the request Host, in this order: (1) subdomain slug — `<slug>.ontable.duckdns.org` (any host whose first label matches a restaurant slug under the platform domain); (2) the restaurant's own VERIFIED custom domain (exact Host match); (3) fallback — the platform host itself (ontable.duckdns.org), the Tailscale host, IPs and localhost resolve to "no tenant": the root serves the MARKETPLACE there, and the staff/owner/website APIs fall back to the first restaurant (demo behaviour, unchanged). An unknown subdomain slug also lands on the platform, never on a stranger's data.
Tenant isolation is enforced in the services, not just the router: sign-in (PIN and email+password) only matches staff of the host-resolved tenant; staff and owner screens derive their restaurant from the SIGNED-IN staff row, never from the Host, and every list (approvals, KDS, calls, cash, awaiting-payment, daily report, rewards) is filtered by it; every id-bearing staff/owner action checks the target belongs to the actor's restaurant (a foreign id reads as "not found"); carts are priced only against the ordering restaurant's own items; a table QR opened on another tenant's host 404s; website orders read/pay only within their tenant; screen pairing on a tenant host only pairs that tenant's screens; reward codes redeem only at the issuing restaurant. Carts and in-flight website orders are stored per tenant on the device.
Custom domains: owner enters a domain (Owner → Website & embed) → the app issues a verification token → owner adds TXT `tabletap-verify=<token>` (on the domain or `_tabletap-verify.<domain>`) and points the domain at the platform (CNAME to ontable.duckdns.org, or A 129.80.138.165) → "Check verification" does a real DNS TXT lookup; only a verified domain ever resolves (an unverified claim serves nothing, and a domain already claimed by another restaurant is refused). Hosting note (updated 2026-12-06, verified live): the two demo tenant subdomains DO resolve in public DNS — ember-oak.ontable.duckdns.org and cafe-luna.ontable.duckdns.org — and the Let's Encrypt certificate covers ontable.duckdns.org plus both subdomains BY NAME (valid to 2027-03-06). It is not a wildcard cert: a NEW tenant subdomain needs its own DNS record plus a cert re-issue naming it before it serves HTTPS. A tenant's site is always reachable on the platform host at `/site/<slug>` regardless.
Embed: Owner → Website & embed gives (a) an "Order online" button/link snippet in the tenant's colour and (b) an iframe snippet pointing at `/embed/<slug>` — the tenant's menu + ordering with NO platform or site chrome. Frame headers are relaxed ONLY for `/embed/*` (middleware sets frame-ancestors * there; nginx mirrors it with a path-scoped location) — every other page keeps SAMEORIGIN / frame-ancestors 'self'. The tenant host's own `/order` and the root of a tenant host serve the same ordering site.
Marketplace: the platform host's home. Search across listed tenants by restaurant name, cuisine, area — and by DISH: a dish search shows each restaurant serving it with prices, and keeps those restaurants in the results. Cards show cover photo, name, cuisine · area, open/closed from the tenant's own hours (in their timezone), and whether delivery is available; cards link to the tenant's ordering site. Only tenants with their listing ON appear. Featured promotions reuse the LocalEvents pattern: owner buys a time-boxed boost (7 days $3 / 30 days $10, no tax; simulated payment in this phase, clearly labelled; buying while live extends from the current end), the card gains a Featured tag, sorts first everywhere, and fills the Featured rail. Platform admin (`/admin`, separate email + password operator login — see §24, not a restaurant login) lists every tenant and promotion with the platform's promotion revenue.
Theming (reproducible per restaurant): a tenant's theme = logo, cover photo, primary + accent colours, and one of three presets — Classic (serif display), Modern (clean sans), Bold (heavy uppercase display) — implemented as token sets (`lib/theme.ts`) applied via a `data-preset` wrapper + the tenant's colours on the guest menu, website ordering, embed and marketplace card. The owner branding panel edits all of it with a LIVE preview of their own menu. Contrast guard: a primary colour too light for white text on it (contrast < 2.6:1) is rejected at save with the reason; a primary/accent pair that is nearly indistinguishable warns. Receipt/email placeholders inherit the same tokens (logo + primary + preset type) when real email lands.
Demo tenants: Ember & Oak (ember-oak — wood-fired grill, Classic preset, ember red) and Café Luna (cafe-luna — café & bakery, Modern preset, deep teal) — different menus, staff PINs, settings and branding; both listed on the marketplace.

## 21. Login model: account login for owners, PIN = paired-device unlock (added 2026-12-06, Deep's call)
A 4-digit PIN is not a login credential on a public website. The model is the industry POS pattern (Square/Clover): (1) OWNER/MANAGER = ACCOUNT LOGIN ONLY — email + password (scrypt) is the only way into owner/manager access from a browser; the owner PIN no longer works as a web login anywhere (the PIN path excludes the owner role entirely, and password login is restricted to owner/manager accounts). Managers get their own email + password for the dashboard; a manager's PIN is only a floor unlock (below) and the step-up for money actions like write-offs inside an already signed-in session. (2) STAFF PINs = DEVICE-BOUND QUICK UNLOCK — a PIN attempt is accepted only from a PAIRED device: pairing (the Screens code flow at /pair, or the owner's one-step "Pair this device" in Owner → Screens) issues the device a long-lived random credential (httpOnly cookie; only its SHA-256 hash is stored server-side, tied to tenant + role scope — a kitchen-scoped device unlocks kitchen PINs only). No credential, a revoked credential, or another tenant's credential → the PIN is rejected with "This device isn't paired — ask the owner to pair it in Screens", the attempt is audit-logged, and the existing rate limiting/lockout applies on top of both paths. (3) REVOCATION — the owner's Screens list shows every paired device with a Revoke action; revoking stamps the credential dead and its PINs stop working on the very next attempt, until the device is paired again. (4) LOGIN SCREENS — the staff/kitchen/POS screens show the PIN pad only when the browser actually holds a credential for that restaurant; an unpaired browser gets the pairing explanation + the code entry to pair itself, plus an Owner sign-in link. The owner login is email + password only — no PIN field. Demo path: owner signs in with the password → Owner → Screens → "Pair this device" → staff PINs then work in that browser.

## 22. Specials, promotions, dish flags (added 2026-12-06)
DISH FLAGS (owner sets in the menu editor): Chef's special (standing flag) and New (with an optional "new until" date — the flag drops automatically once the date passes; the stored value is the end of that local day).
PROMOTIONS (owner-created in Owner → Promotions): a promotion targets one dish or a whole category; the effect is a special price or a % off. The discount applies to the dish's base price in the SERVER cart math (modifier picks are added after, undiscounted), tax is computed on the discounted price, and if two promotions hit the same dish the guest gets the lower price — promotions never stack. SCHEDULE, in the restaurant's own timezone, any combination: days of the week (e.g. Wing Mondays), a date range, and/or a time window within the day (happy hour). No schedule = always on until turned off. "Active now" is computed on the server only — no client clock is trusted; a promo that starts later today surfaces only when its window opens, and inactive/expired promotions never surface and never discount.
SURFACING (automatic, from what's active now): guest table menu and tenant website show sections above the regular categories, in this order when non-empty — "Today's specials" (dishes with a live promotion), "Chef's specials", "New" — using the same dish cards, which carry the promo chip and the struck-through regular price beside the special price; a dish in a section still appears in its normal category. The marketplace home carries a "Today's specials" rail across listed restaurants in the same dish-card family. "Today's special" is not a separate flag — it is whatever is active today.
Demo content: Ember & Oak runs "Today's Special" — Smoked Ribs at $21.00 (regular $26.00), always on. Café Luna has the Luna Breakfast Bowl flagged Chef's special and the Honey Lavender Latte flagged New (30 days from seeding).

## 23. Predictive search (added 2026-12-06)
The LocalEvents pattern, in both search boxes: suggestions predict what the visitor MEANT as they type, ranked by likelihood — exact-prefix first, then word-prefix, substring, one-typo fuzzy matches, subsequence — instead of exact-fragment matching. Server-backed endpoints, ~200ms debounce, max 8 suggestions with scroll, full keyboard navigation, and a top "Search for '…'" exact row on the marketplace.
MARKETPLACE: mixed suggestions (restaurants, cuisines, dishes) across LISTED tenants only; Featured restaurants and on-special dishes are boosted; tapping a suggestion goes straight to that restaurant/dish, tapping a cuisine runs the full search; the full results view stays for side-by-side comparison.
GUEST MENU: a search field sits above the category rail on menus with 15+ dishes (the brief said ~30; both demo menus are smaller, so the gate sits where the feature is provable — still only on larger menus). Scoped to that restaurant; ranked with today's specials first, then match likelihood, then popularity (order counts). Suggestions show photo, name, and the special price when a promotion is live; 86'd dishes are never suggested; picking one opens the dish sheet directly.

## 24. Platform admin (added 2026-12-06)
Deep runs the whole platform from a separate operator layer at /admin on the main host — email + password only (scrypt), its own session, rate-limited like the other logins. A platform admin is never a member of any tenant, and no tenant owner/staff credential opens this layer (and vice versa). Every admin action is written to a platform audit trail.
CONSOLE V1: Overview (restaurant count with listed/unlisted split, orders today across tenants, platform revenue today, active Featured promotions). Restaurants table (name, address/slug + verified custom domain, listed?, orders today, status) with actions: create a restaurant (name + slug + owner email → tenant generated with its owner login, credentials shown once), suspend/unsuspend (suspended = the tenant's site shows a closed notice, staff and owner are locked out, marketplace drops it, data kept), toggle marketplace listing, and Open (site / owner view links for support). Promotions table: every Featured purchase across tenants with its window and status, and End early. Marketplace controls are the per-restaurant listing toggles; the Featured rail follows active promotions.
PARKED for v1: billing/plans UI (until platform pricing is decided) and support impersonation login — when impersonation lands it must be audit-logged; it is deliberately NOT in v1.

## 21 addendum — Testing mode (added 2026-12-06, Deep: "Remove pin temporarily for testing")
A per-tenant owner setting in Owner → Settings: "Testing mode — staff PIN not required" (default OFF). While ON, the staff login offers tap-your-name entry — no PIN and no paired device — which also suspends the §21 pairing gate for as long as it is on; every such entry is audit-logged as a test-mode entry, and an amber banner ("Testing mode — PINs are off") shows on the staff, kitchen and POS screens. Owner login stays password-only and guest flows are unchanged. It is a testing convenience, not a login model: the moment it is switched off, the full §21 rules apply again. Enabled on both demo tenants at launch so Deep can test immediately; he turns it off with one tap in Owner → Settings.

## 10. Open decisions for Deep
- Product or one-off? Pilot as a paid custom build for one restaurant vs SaaS from day one (recommend: pilot first, SaaS pricing after)
- Platform fee: flat monthly vs per-order % (Toast/Square charge both ways; small places hate %)
- Name/brand — after pilot interest is real, not before
- Retention channel: email-only at pilot, or pay for SMS from the start? (recommend email first)
- SaaS tiers: Basic = subdomain + their colours/logo; Pro = custom domain + no "Powered by" + embed. Confirm the split before pilot pricing is quoted

## 25. AI assistant (per restaurant, self-hosted — built 2026-12-06)

- **Self-hosted, $0 per answer:** Ollama on the same server (own systemd service, bound to 127.0.0.1 only, never public), model Qwen 2.5 3B Instruct (Q4) first choice, Llama 3.2 3B / Gemma 3 4B as the quality fallback ladder. Caps so ordering always wins: OLLAMA_NUM_PARALLEL=2, one loaded model, systemd MemoryMax 5G. Provider interface in `lib/services/assistant.ts`; a Gemini path exists behind `AI_PROVIDER=gemini` + `GEMINI_API_KEY` as an opt-in fallback only — NOT configured in the default deployment.
- **Knowledge document:** per tenant, stored in `assistant_docs`, compact id-keyed lines (dish, price with live special, allergens, 86 state, modifiers), today's promotions, hours, address, ordering basics; capped ~9,000 chars. Rebuilt on any owner menu/promotion/settings edit (invalidation + re-warm) or when 5 min stale. Restaurant A's assistant only ever receives restaurant A's document.
- **Pre-warming:** the model stays resident (Ollama keep_alive -1); the document forms a FIXED prompt prefix (system + doc first, question last) so the prompt-prefix KV cache hits. Warm-up = a 1-token generation with the exact prefix. Runs on app traffic after process start (listed/active/assistant-on tenants), immediately after any menu/specials/settings edit for that tenant, and every ~9 min for tenants with traffic in the last hour. Max 8 tenant prefixes warm, most-recently-active first; a cold tenant's first question still works, just slower.
- **Streaming + structured answers:** replies stream token-by-token to the chat (nginx buffering off + 300s timeout on `/api/assistant`; the server emits only sanitized text, even mid-stream). The model writes PLAIN TEXT ONLY — an earlier marker protocol (`DISHES: <ids>`) was removed after the model echoed it into guest answers. Dish cards are chosen by the SERVER: exact dish-name match against the reply (`lib/core/reply.ts`, clause-level negation guard, sold-out filtered), names/prices rendered from the DB. A sanitizer strips any control-text the model may still echo (marker fragments, `[id N]`, verbatim doc-line pipes) — covered by adversarial regression tests (13 cases: marker at end/mid-text, echoed instructions, invented dishes, negations, 86'd dishes, doc-line echoes). Sold-out dishes are excluded from the document's menu lines and listed once as sold out, and promotion lines name their target dish explicitly (a 3B model told "one dish is on special" guesses wrong). The allergen staff-check line is guaranteed server-side: if a guest asks about allergens and the reply lacks it, the server appends it. Cards open the dish sheet; the chat never adds to cart, orders, or touches payment.
- **Guardrails:** answers pinned to the document (not in it → "I don't know", suggest staff); allergen answers repeat stored fields + "please check with staff for allergies"; SOLD OUT never recommended (also filtered server-side from cards); off-topic/competitor declined; answers capped ~220 tokens.
- **Limits:** 20 messages per visitor session per restaurant; max 2 concurrent generations, beyond that a polite busy message. Failure/timeout → plain fallback text, never a fake answer.
- **Surfaces:** guest table menu + tenant website (incl. embed); not the marketplace in v1. Owner toggle: Owner → Settings → AI assistant (default off for new tenants; ON for the two demo tenants). Button follows tenant theme: "Ask {Restaurant}".
- **Price + echo guards (added 2026-12-06 after a live cross-tenant hallucination):** a deterministic server-side guard (`validPriceCents` / `hasInventedPrice` in `lib/core/reply.ts`) scans every reply — any $ amount that is not a real price or modifier delta FOR THAT TENANT voids the whole reply (safe fallback text, no cards), and the stream freezes the instant an invented price appears, so a bad price never reaches the guest even mid-answer. A second guard (`isInstructionEcho`) replaces replies that parrot the guest's own instruction text back. Both guards are unit-tested alongside the sanitizer.
- **Benchmarks (measured live 2026-12-06):** model Qwen 2.5 3B (qwen2.5:3b, Q4_K_M) via Ollama; generation ~6.4 tok/s on this box; cold model load 13.6s + 1.7s prompt eval (Ollama layer); pre-warmed first token ~1.9s end-to-end over the public internet (TLS + proxy included), short answers complete in ~3.5s with tokens streaming progressively. Concurrency cap (2 generations, polite busy past that) verified live; the 20-messages-per-session limit is enforced in the route before generation.

- **Provider chain (added 2026-12-08, Deep's design):** generation tries free cloud providers first and always lands on the local model — `lib/core/ai-chain.ts` (pure, unit-tested) + transports in `lib/services/assistant.ts`. Order (config `AI_CHAIN_ORDER`): **Groq → NVIDIA → Gemini → Cloudflare → local Ollama (floor, never optional)**. Each cloud provider runs only when its key is in the server env (`GROQ_API_KEY`, `NVIDIA_API_KEY`, `GEMINI_API_KEY`, `CLOUDFLARE_API_KEY` + `CLOUDFLARE_ACCOUNT_ID`); a missing key skips that provider silently, and with zero keys the assistant behaves exactly as the original local-only build. Legacy `AI_PROVIDER=gemini` now pins the chain to Gemini only. Keys are read from env at call time and never logged or shown anywhere (owner status shows configured yes/no only).
- **Fallback + speed (Deep: guests don't wait):** a provider fails on HTTP 429 (including Groq TPM 429s), 5xx, network error, an empty reply, or no first token within **2.5s** (per cloud provider); after a **~8s total live-chat budget** the chain jumps straight to local regardless of untried providers. Fallback always happens before the first token reaches the guest; a mid-stream failure ends via the existing stopped/failed handling (no cross-provider resume). **Hedged local start:** for live chat the warm local generation starts in parallel with the first cloud attempt — first token wins, the loser is cancelled — so a stalled cloud costs ~nothing. Offline/background surface exists in the API (30s first-token, sequential, no hedge) with no caller yet. **Connection warmth:** Node fetch pools connections per origin, plus a light `/models` ping every 4 min per configured provider keeps DNS/TLS warm (metadata call, no generation tokens, far inside free-tier limits).
- **Validation = provider failure:** a completed reply that fails the existing grounding checks (invented price, instruction echo, empty) is discarded and the chain tries the next provider; if every provider produces only invalid text, the first produced text is built into the existing safe fallback (same as lone-local behaviour). Grounding is what makes model mixing safe: the server renders every price/fact, the model only supplies prose.
- **Prompt trimming (cloud only):** cloud providers get a question-trimmed knowledge doc (always-on head — restaurant, hours, address, promotions, sold-out list — plus the menu sections relevant to the question, ~4,200-char cap). The local path keeps the FULL document byte-identical (its prefix cache and grounding were validated on it). Prices are validated against the full menu server-side, so a trimmed-away dish can never be priced by a cloud model without the chain rejecting the reply.
- **Free-tier facts (checked 2026-12-08):** Groq's free chat models are now `openai/gpt-oss-120b` (default here) / `gpt-oss-20b` / `qwen/qwen3.8-27b` — Llama is no longer free on Groq — at 30 RPM, 1,000 req/day, **8K tokens/min (the binding constraint; trimming exists for this)**, 200K tokens/day. NVIDIA: every Llama/gpt-oss id on the hosted API is end-of-life (410); the default here is `nvidia/nemotron-3.5-lightning-30b-a3b` — the id direct-tested with Deep's key (HTTP 200, real completion, 2026-12-08). Gemini default `gemini-2.5-flash-lite` via its OpenAI-compatible endpoint. Cloudflare default `@cf/meta/llama-3.3-70b-fp8-fast`. All model ids are `*_MODEL` env config.
- **Privacy flag:** a per-surface `noTrainProviders` flag skips providers whose free tier may train on prompts (Gemini). Wired and tested; default OFF for TableTap chat (public menu data). LocalEvents' recommendation path is where Deep wants it ON — that build is in the LocalEvents chat.
- **Owner status:** Owner → Settings → AI assistant now shows the engine line: configured providers in chain order, which are not set up, and which provider served the last answer (in-process serve log, last 5 kept in memory — deliberately not the audit log, which stays for money/staff/menu events).
- **Tracking (added 2026-12-08, Deep: see which AI served which task, tune the order from real data):** every chain attempt — the winner and each failed attempt — writes ONE metadata-only row to `ai_generations` (`lib/services/ai-log.ts`): timestamp, tenant, surface, provider, model, time-to-first-token, total ms, outcome (`served` / `rate_limited` / `error` / `timeout` / `validation_failed`), and `fell_back_from` (the provider attempted just before it). Never prompts, answers, or keys. Writes are a single fail-soft insert — tracking can never break or slow an answer. **Retention 365 days** (Deep: keep the history, we're learning from it; ~200 bytes/row), pruned at most once a day on the write path. **Platform admin → "AI usage"** shows today + last 7 days per provider per surface: attempts, served count + %, avg total latency of served attempts, and fell-back %. Chain order stays config — no UI reordering; this table is the evidence for changing it.
- **Tests:** `scripts/test-ai-chain.ts` (24 mocked-provider cases: order, skip-on-missing-key, 429/timeout/validation fallthrough, all-cloud-down → local, budget jump, hedge win/lose/stall, mid-stream no-resume, plus tracking records for served / rate_limited / error / timeout / validation_failed / hedge-stall) + `scripts/test-trim.ts` (trimming keeps head/promos/sold-out, matched sections, cap).
- **Keys (Deep added them 2026-12-08):** all five env vars (`GROQ_API_KEY`, `NVIDIA_API_KEY`, `GEMINI_API_KEY`, `CLOUDFLARE_API_KEY` + `CLOUDFLARE_ACCOUNT_ID`) are present in the tabletap service environment (systemd drop-in, never chat or repo). Groq is verified serving live (see below); NVIDIA / Gemini / Cloudflare are in the chain and will be exercised on the first fallback — their results land in the tracking table. Signup origins for reference: Groq console.groq.com, NVIDIA build.nvidia.com, Google AI Studio aistudio.google.com, Cloudflare dash.cloudflare.com (Workers AI).
- **Verified live 2026-12-08 (tracking build):** Café Luna question served by **Groq** (`openai/gpt-oss-120b`, first token 441ms, total 480ms, hedged local cancelled) and the `ai_generations` row recorded it exactly (surface `chat`, outcome `served`, no fallback). Admin AI-usage aggregate over the live table returns the same figures. Exact-money inputs re-verified against the live DB (Ember Burger $19.00 + Bacon $3.00 + Medium $0 = $22.00 → $27.72 with tax + 15% tip); no ordering code changed in this build.
- **Verified live 2026-12-08 (zero cloud keys configured):** greeting + 3-recommendation answers streamed from local with cards/prices exactly as before; owner view shows all four cloud providers "not set up", local serving, recent serves = ollama; exact-money dine-in regression re-run (Ember Burger + Bacon + Medium: $22.00 + $2.42 tax + 15% tip $3.30 = **$27.72**, payment succeeded). One stall observed during verification was a long generation queue on the shared Ollama (another product's work) — it cleared on its own and answers returned to ~4-6s.

## 26. Public caching (LocalEvents-style — built 2026-12-06)

- **Version-bumped model:** `cache_versions` holds a per-tenant version (`tenant:<id>`) and one `marketplace` version. Public payloads are memoized in-process keyed by (version, minute bucket): tenant site view (`/api/web`), marketplace home/search (`/api/marketplace`), both suggest endpoints, and the menu fragment (`menuFull`) inside the guest view, POS and assistant doc builds. `priceCart` never reads the cache — it prices from the DB.
- **Instant invalidation:** bumps live in the write funnels — `ownerAction` (every successful owner write: items, prices, modifiers, 86, categories, promotions, settings/branding/hours, Featured buy/cancel) and `adminAction` (listing, suspension, promotion end, tenant create) — so no route can forget to bump. A price edit shows on the very next guest load.
- **Schedule crossings:** the minute bucket bounds staleness for time-driven changes (a promo starting/ending, a "New until" date passing): reflected within ≤60s with no manual bump.
- **HTTP headers:** public GETs send `X-Cache: HIT|MISS` + `Cache-Control: public, max-age=30, stale-while-revalidate=120`. Everything private (guest session/bill view, staff, kitchen, POS, owner, admin, order status) is `Cache-Control: no-store` and never enters the public cache. Static assets keep Next's hashed long-cache defaults.
- **Self-warming:** every bump fires a background warm (menu + tenant site + marketplace home rebuilt immediately), and the first traffic after a deploy fills the cache; a guest is never the slow first hit in normal operation.
- **Verified live 2026-12-06:** a price edit (Garden Salad $11.00 → $11.50) was visible on the very next public load (247–267ms, X-Cache HIT after the self-warm) and restored the same way; an admin ending a Featured promotion early removed it from the marketplace rail immediately (the admin funnel bump was missing at first verification and was added — `lib/services/admin.ts` now bumps public + marketplace versions on suspend/list/end-promotion/create).
- **End screen + feedback (item 9, design corrected 2026-12-08, Deep — NEXT DEPLOY, ships with item 7's server-side transcripts):** when the guest ends the chat THEMSELVES — header-menu End chat, or "I'm good — end chat" at the inactivity check-in — the chat view is REPLACED by an end screen: an overlay panel covering the sheet where the conversation was (the transcript is NOT visible behind it; no card inside the chat scroll). One screen combines (a) feedback — "How helpful was this chat?", 5-star rating, optional one-line "Anything we should do better?", Submit + Skip (one tap to skip, never blocks closing; Submit shows a brief thanks line) — and (b) the Export actions (Share / Download / Copy) moved here from the header menu's export view, working off a transcript snapshot taken before the reset. A Done/close action dismisses the sheet and performs the normal End-chat reset (persisted transcript cleared, server session rotated). Rating + comment are stored as columns on item 7A's transcript session row (not a separate system); the owner transcript list shows the rating at a glance (★n) and the comment inside the transcript view. The 2-minute TIMEOUT auto-end gets NO end screen — the transcript just closes unrated, exactly as it does today.
- **Chat transcripts + Talk to staff (item 7, SHIPPED 2026-12-08):** every settled assistant exchange is appended server-side to `chat_transcripts` (`lib/services/chat-log.ts`) — visitor session, context (dine-in table label or website), both sides with timestamps, how it ended (`manual` / `auto` / `limit` / `staff`), plus the end-screen rating/feedback on the same row. Owner → "Chats" tab lists them (rating at a glance) with a full transcript view; retention 90 days, pruned on the write path. Limits: the 20-per-session cap stays, PLUS a 60/hour per-IP cap per restaurant that survives End-chat session rotation; a limit response carries `limit: true` and the chat raises the human path in-line. "Talk to staff" is always in the chat header menu: dine-in raises a real waiter call on the table's open session ("Help — from chat", same dedupe as the Call staff button); website shows the restaurant's phone (tap-to-call; new `restaurants.phone`, editable in owner Settings) or its address when no phone is set.
- **End screen (item 9, SHIPPED 2026-12-08):** as designed above — guest-initiated ends replace the conversation with the feedback + Export end screen; Done/Skip performs the reset and sends any rating/suggestion to the server with the end call, where it lands on the transcript row. Timeout auto-end shows no screen.
