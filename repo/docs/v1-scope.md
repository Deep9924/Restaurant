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
- Delivery stays OUT as our own rider system; takeaway exists as a POS order type. Delivery via courier partners is IN — see section 19. Their "desktop app" = our web app on desktop, installable as PWA — no separate native app to maintain.

## 19. Delivery via courier partners (added 2026-12-06)
Yes — and the right route is NOT the marketplaces. Two different things:
(a) White-label courier APIs (IN): DoorDash Drive and Uber Direct exist exactly for this — guest orders on the restaurant's OWN website, their courier delivers, restaurant keeps the customer and pays no marketplace commission. Verified Canada pricing (Oct 2026 merchant pages): DoorDash Drive flat $8.50/delivery; Uber Direct distance-priced per delivery. Flow: address + radius check and courier quote BEFORE payment → guest pays food + delivery fee (per the fee modes below) → kitchen fires as normal → courier dispatched against prep time so the driver arrives as food finishes → guest gets a tracking link; provider webhooks feed courier status (assigned / picked up / delivered) into the same order timeline staff see. Edge cases: no courier or out-of-radius at quote time → offer pickup, never take the order first; courier late vs food ready → prep-padding setting; guest not home / failed delivery → provider outcome shown to staff, refund via the normal path.
Address entry (added 2026-12-06): free OpenStreetMap-based autocomplete (Photon, photon.komoot.io — no API key, no Google Places, no Canada Post; debounced, cached, fair-use) completes the address as the guest types; picking a suggestion supplies coordinates for the radius check and the courier quote. Free-text entry still works if the autocomplete service is unreachable (server falls back to its own distance handling). Attribution: © OpenStreetMap contributors.
Cheapest-courier routing (added 2026-12-06, Deep's ask): don't lock to one provider. Per delivery order, quote fee + ETA from every connected provider covering the address and dispatch through the lowest fee that meets the promised time; if it has no courier, fall to the next. Routing is INVISIBLE to guests (updated 2026-12-06, Deep: "choose best one automatically, don't show it"): checkout shows ONE delivery fee line and an ETA — no provider names, no quotes table, anywhere in the guest flow. Staff order detail shows the chosen courier + tracking link (needed for handoff); owner keeps the routing-mode setting (Cheapest default / Fastest / Preferred) and per-provider on/off. Known rates: Drive flat $8.50 in Canada, Uber Direct distance-based from ~$6.99 — so short trips usually go Uber, longer ones can flip to Drive's flat fee; that's exactly why per-order quoting wins.
Delivery fee modes (added 2026-12-06, Deep's ask): owner setting `deliveryFeeMode` — `pass`: guest pays the full courier quote. `flat`: guest pays one flat amount the owner sets (e.g. $4.99); the restaurant covers anything above it and keeps the difference when the quote comes in lower — flat means flat. `absorb`: free delivery for the guest, restaurant pays all. Optional free-delivery-over-$X threshold (owner-set subtotal, applies to pass/flat). The restaurant's true courier cost and the absorbed amount are recorded on every order and totalled in the owner daily report ("Delivery costs" line); the guest never sees either.
Skip: yes, Skip has the same white-label product — SkipGo: flat fee per delivery, no commission or subscription, restaurant keeps its customers. Catch: integration runs through Skip's partner/middleware onboarding (their listed partners: Smooth Commerce, Eigen, Deliverect) or a Skip partnership manager for their POS APIs — a "request access" connect flow, not instant self-serve like Drive/Uber Direct. Skip also publishes no rate card; SkipGo's per-delivery price is set in the restaurant's agreement.
Others that can integrate the same way: Fantuan (Canada, Asian-food courier network), the restaurant's own drivers (dispatch handled in-house), and local courier companies with an API. Marketplace-inbound aggregators (Deliverect, Chowly, Cuboh, Checkmate) remain the phase-2 route for (b).
(b) Marketplace orders (guests ordering inside the DoorDash / Uber Eats / Skip apps, 20–30% commission) flowing into our kitchen: phase 2 — those POS integrations are partner-approved per platform or via an aggregator (Deliverect/Chowly-type middleware), not a self-serve API. Not promised for v1.
Comparison for the owner, from the same verified figures: a $30 delivery order on a marketplace costs $6.00–$9.00 commission; on their own page it's the card fee ($1.17) + $8.50 Drive fee only when they choose delivery — and dine-in/pickup orders carry no delivery cost at all.

## 10. Open decisions for Deep
- Product or one-off? Pilot as a paid custom build for one restaurant vs SaaS from day one (recommend: pilot first, SaaS pricing after)
- Platform fee: flat monthly vs per-order % (Toast/Square charge both ways; small places hate %)
- Name/brand — after pilot interest is real, not before
- Retention channel: email-only at pilot, or pay for SMS from the start? (recommend email first)
- SaaS tiers: Basic = subdomain + their colours/logo; Pro = custom domain + no "Powered by" + embed. Confirm the split before pilot pricing is quoted
