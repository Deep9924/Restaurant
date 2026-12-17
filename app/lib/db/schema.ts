import { sqliteTable, integer, text, real } from "drizzle-orm/sqlite-core";

export { reservations, waitlistEntries, guestNotes, posIntegrations, posOauthStates, posCredentials, posWebhookEvents, posSyncJobs, locationGroups, locationGroupMembers, reauthSessions } from "./operations-schema";

export const restaurants = sqliteTable("restaurants", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  tagline: text("tagline").notNull().default(""),
  address: text("address").notNull().default(""),
  phone: text("phone").notNull().default(""),
  timezone: text("timezone").notNull().default("America/Regina"),
  currency: text("currency").notNull().default("CAD"),
  primaryColor: text("primary_color").notNull().default("#b3401e"),
  accentColor: text("accent_color").notNull().default("#d97706"),
  coverUrl: text("cover_url").notNull().default(""),
  reviewUrl: text("review_url").notNull().default(""),
  gstBps: integer("gst_bps").notNull().default(500),
  pstBps: integer("pst_bps").notNull().default(600),
  liquorBps: integer("liquor_bps").notNull().default(1000),
  tipPresets: text("tip_presets").notNull().default("[10,15,18,20]"),
  perimeterLat: text("perimeter_lat").notNull().default(""),
  perimeterLng: text("perimeter_lng").notNull().default(""),
  perimeterRadiusM: integer("perimeter_radius_m").notNull().default(100),
  orderReviewMode: text("order_review_mode").notNull().default("auto"), // auto | manual
  // Temporary testing bypass (owner-controlled, default OFF): while ON,
  // staff enter by tapping their name — no PIN, no paired device.
  testingMode: integer("testing_mode").notNull().default(0),
  // Platform admin suspension (scope §24): suspended = site shows a
  // closed notice, staff/owner locked out, data kept.
  status: text("status").notNull().default("active"), // active | suspended
  // Per-restaurant AI assistant (scope §25): owner toggle, default OFF.
  assistantEnabled: integer("assistant_enabled").notNull().default(0),
  // Platform / tenant fields (scope §20): every restaurant is a tenant,
  // resolved by subdomain slug or verified custom domain.
  logoUrl: text("logo_url").notNull().default(""),
  themePreset: text("theme_preset").notNull().default("classic"), // classic | modern | bold
  cuisine: text("cuisine").notNull().default(""),
  area: text("area").notNull().default(""),
  listed: integer("listed").notNull().default(0), // 1 = public on the marketplace
  hoursJson: text("hours_json").notNull().default("{}"), // { open: "11:00", close: "23:00" } in the restaurant's timezone
  customDomain: text("custom_domain").notNull().default(""),
  domainVerified: integer("domain_verified").notNull().default(0),
  domainToken: text("domain_token").notNull().default(""),
  deliveryJson: text("delivery_json").notNull().default("{}"),
  splitJson: text("split_json").notNull().default("{}"),
  setupJson: text("setup_json").notNull().default("{}"),
  createdAt: integer("created_at").notNull(),
});

export const staffUsers = sqliteTable("staff_users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  name: text("name").notNull(),
  role: text("role").notNull(), // owner | manager | server | kitchen
  pinHash: text("pin_hash").notNull(),
  email: text("email"),
  passwordHash: text("password_hash"),
  active: integer("active").notNull().default(1),
});

export const authSessions = sqliteTable("auth_sessions", {
  token: text("token").primaryKey(),
  staffId: integer("staff_id").notNull(),
  createdAt: integer("created_at").notNull(),
  expiresAt: integer("expires_at").notNull(),
});

export const stations = sqliteTable("stations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const menuCategories = sqliteTable("menu_categories", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const menuItems = sqliteTable("menu_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  categoryId: integer("category_id").notNull(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  priceCents: integer("price_cents").notNull(),
  photoUrl: text("photo_url").notNull().default(""),
  allergens: text("allergens").notNull().default("[]"),
  spiceLevel: integer("spice_level").notNull().default(0),
  stationId: integer("station_id").notNull(),
  isAlcohol: integer("is_alcohol").notNull().default(0),
  is86ed: integer("is_86ed").notNull().default(0),
  stockQty: integer("stock_qty").notNull().default(-1),
  lowStockThreshold: integer("low_stock_threshold").notNull().default(5),
  active: integer("active").notNull().default(1),
  tags: text("tags").notNull().default("[]"),
  // Dish flags (scope §22): Chef's special is a standing flag; "New" lasts
  // until newUntil (ms epoch) and drops automatically after it passes.
  isChefSpecial: integer("is_chef_special").notNull().default(0),
  newUntil: integer("new_until"),
  sortOrder: integer("sort_order").notNull().default(0),
});

// Scheduled menu promotions (scope §22) — NOT the marketplace Featured
// table above. A promotion targets one item or a whole category and sets a
// special price or a % off. Schedule is restaurant-local: weekdays (JS
// 0=Sun..6=Sat, empty = every day), an optional date range stored as local
// YYYY-MM-DD strings, and an optional time window in minutes of day.
// No schedule at all = always on until the owner turns it off.
export const menuPromotions = sqliteTable("menu_promotions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  name: text("name").notNull(),
  targetType: text("target_type").notNull(), // item | category
  itemId: integer("item_id"),
  categoryId: integer("category_id"),
  kind: text("kind").notNull(), // price | percent
  value: integer("value").notNull(), // special price cents, or percent off 1..90
  daysJson: text("days_json").notNull().default("[]"),
  startDate: text("start_date").notNull().default(""),
  endDate: text("end_date").notNull().default(""),
  startMin: integer("start_min"),
  endMin: integer("end_min"),
  active: integer("active").notNull().default(1),
  createdAt: integer("created_at").notNull(),
});

export const modifierGroups = sqliteTable("modifier_groups", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  itemId: integer("item_id").notNull(),
  name: text("name").notNull(),
  required: integer("required").notNull().default(0),
  minPicks: integer("min_picks").notNull().default(0),
  maxPicks: integer("max_picks").notNull().default(1),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const modifiers = sqliteTable("modifiers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  groupId: integer("group_id").notNull(),
  name: text("name").notNull(),
  priceDeltaCents: integer("price_delta_cents").notNull().default(0),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const tableGroups = sqliteTable("table_groups", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  primaryTableId: integer("primary_table_id").notNull(),
});

export const diningTables = sqliteTable("dining_tables", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  label: text("label").notNull(),
  seats: integer("seats").notNull().default(4),
  section: text("section").notNull().default("Dining room"),
  qrToken: text("qr_token").notNull(),
  groupId: integer("group_id"),
  needsClearing: integer("needs_clearing").notNull().default(0),
  active: integer("active").notNull().default(1),
  // Visual floor plan (scope §14): position within the table's section
  // zone, as percentages (0-100) so the plan renders at any width.
  // Null = not placed yet; the plan auto-arranges unplaced tables.
  posX: real("pos_x"),
  posY: real("pos_y"),
  shape: text("shape").notNull().default("rect"), // rect | round | square
});

export const tableSessions = sqliteTable("table_sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  tableId: integer("table_id").notNull(),
  status: text("status").notNull().default("open"), // open | paid | closed
  openedBy: integer("opened_by"),
  openedAt: integer("opened_at").notNull(),
  closedAt: integer("closed_at"),
  expiresAt: integer("expires_at").notNull(),
  guestCount: integer("guest_count").notNull().default(0),
  snapshotLabel: text("snapshot_label").notNull().default(""),
  movedFromLabel: text("moved_from_label"),
  prevTableIds: text("prev_table_ids").notNull().default("[]"),
});

export const sessionGuests = sqliteTable("session_guests", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sessionId: integer("session_id").notNull(),
  displayName: text("display_name").notNull(),
  deviceId: text("device_id").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const deviceScans = sqliteTable("device_scans", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  deviceId: text("device_id").notNull(),
  tableId: integer("table_id").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const blockedDevices = sqliteTable("blocked_devices", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sessionId: integer("session_id").notNull(),
  deviceId: text("device_id").notNull(),
});

export const orders = sqliteTable("orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  sessionId: integer("session_id"),
  kind: text("kind").notNull().default("dinein"), // dinein | pos | web-pickup | web-delivery
  status: text("status").notNull().default("pending"), // awaiting_payment (website, pay-first) | pending | in_kitchen | served | completed | rejected | cancelled
  idempotencyKey: text("idempotency_key").notNull().unique(),
  guestName: text("guest_name").notNull().default("Guest"),
  deviceId: text("device_id"),
  subtotalCents: integer("subtotal_cents").notNull().default(0),
  discountCents: integer("discount_cents").notNull().default(0), // website promo code discount, taken off the subtotal before tax
  gstCents: integer("gst_cents").notNull().default(0),
  pstCents: integer("pst_cents").notNull().default(0),
  taxCents: integer("tax_cents").notNull().default(0),
  deliveryFeeCents: integer("delivery_fee_cents").notNull().default(0), // what the guest was charged
  courierCostCents: integer("courier_cost_cents").notNull().default(0), // what the courier actually cost the restaurant
  deliveryProvider: text("delivery_provider"),
  deliveryJson: text("delivery_json").notNull().default("{}"),
  flagsJson: text("flags_json").notNull().default("[]"),
  tableLabel: text("table_label").notNull().default(""),
  placedByStaffId: integer("placed_by_staff_id"),
  createdAt: integer("created_at").notNull(),
  approvedBy: integer("approved_by"),
  approvedAt: integer("approved_at"),
});

export const orderItems = sqliteTable("order_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("order_id").notNull(),
  menuItemId: integer("menu_item_id"),
  nameSnapshot: text("name_snapshot").notNull(),
  priceSnapshotCents: integer("price_snapshot_cents").notNull(),
  qty: integer("qty").notNull().default(1),
  modifiersJson: text("modifiers_json").notNull().default("[]"),
  instructions: text("instructions").notNull().default(""),
  allergenNote: text("allergen_note").notNull().default(""),
  stationId: integer("station_id").notNull(),
  isAlcohol: integer("is_alcohol").notNull().default(0),
  status: text("status").notNull().default("queued"), // queued | done | served
  course: integer("course").notNull().default(1),
  firedAt: integer("fired_at"),
  movedFlag: text("moved_flag"),
});

export const purchaseOrders = sqliteTable("purchase_orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  supplier: text("supplier").notNull().default(""),
  status: text("status").notNull().default("draft"), // draft | ordered | received | cancelled
  notes: text("notes").notNull().default(""),
  createdAt: integer("created_at").notNull(),
  receivedAt: integer("received_at"),
  createdBy: integer("created_by"),
});

export const purchaseOrderItems = sqliteTable("purchase_order_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  purchaseOrderId: integer("purchase_order_id").notNull(),
  menuItemId: integer("menu_item_id").notNull(),
  nameSnapshot: text("name_snapshot").notNull(),
  qty: integer("qty").notNull(),
  receivedQty: integer("received_qty").notNull().default(0),
});

export const shifts = sqliteTable("shifts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  staffId: integer("staff_id").notNull(),
  startsAt: integer("starts_at").notNull(),
  endsAt: integer("ends_at").notNull(),
  status: text("status").notNull().default("scheduled"), // scheduled | cancelled | completed
  notes: text("notes").notNull().default(""),
  createdBy: integer("created_by"),
  createdAt: integer("created_at").notNull(),
});

export const timeEntries = sqliteTable("time_entries", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  staffId: integer("staff_id").notNull(),
  shiftId: integer("shift_id"),
  clockInAt: integer("clock_in_at").notNull(),
  clockOutAt: integer("clock_out_at"),
  note: text("note").notNull().default(""),
});

export const waiterCalls = sqliteTable("waiter_calls", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  sessionId: integer("session_id").notNull(),
  tableLabel: text("table_label").notNull().default(""),
  reason: text("reason").notNull(),
  status: text("status").notNull().default("open"), // open | acknowledged | cleared
  createdAt: integer("created_at").notNull(),
  ackBy: integer("ack_by"),
});

export const payments = sqliteTable("payments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  sessionId: integer("session_id"),
  orderId: integer("order_id"),
  provider: text("provider").notNull(), // sim-card | cash
  amountCents: integer("amount_cents").notNull(),
  tipCents: integer("tip_cents").notNull().default(0),
  status: text("status").notNull(), // succeeded | failed | pending_cash
  idempotencyKey: text("idempotency_key").notNull().unique(),
  receiptEmail: text("receipt_email"),
  shareId: integer("share_id"),
  createdAt: integer("created_at").notNull(),
});

export const paymentShares = sqliteTable("payment_shares", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sessionId: integer("session_id").notNull(),
  label: text("label").notNull(),
  amountCents: integer("amount_cents").notNull(),
  tipCents: integer("tip_cents").notNull().default(0),
  status: text("status").notNull().default("open"), // open | paid | written_off
  paymentId: integer("payment_id"),
  createdAt: integer("created_at").notNull(),
});

export const retentionGuests = sqliteTable("retention_guests", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  firstName: text("first_name").notNull(),
  phone: text("phone"),
  email: text("email"),
  birthdayMonth: integer("birthday_month"),
  birthdayDay: integer("birthday_day"),
  consentAt: integer("consent_at"),
  pointsBalance: integer("points_balance").notNull().default(0),
  createdAt: integer("created_at").notNull(),
});

export const rewards = sqliteTable("rewards", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  guestId: integer("guest_id").notNull(),
  codeHash: text("code_hash").notNull(),
  offerText: text("offer_text").notNull(),
  status: text("status").notNull().default("issued"), // issued | redeemed | expired | revoked
  issuedAt: integer("issued_at").notNull(),
  expiresAt: integer("expires_at").notNull(),
  redeemedSessionId: integer("redeemed_session_id"),
});

export const pointLedger = sqliteTable("point_ledger", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  guestId: integer("guest_id").notNull(),
  delta: integer("delta").notNull(),
  reason: text("reason").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const screens = sqliteTable("screens", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  name: text("name").notNull(),
  role: text("role").notNull(), // staff | kitchen | pos | owner
  code: text("code").notNull(),
  status: text("status").notNull().default("pending"), // pending | paired
  createdAt: integer("created_at").notNull(),
  lastSeenAt: integer("last_seen_at"),
  moduleOrderJson: text("module_order_json").notNull().default("[]"),
});

// Paired-device credentials (scope §21): pairing a screen issues the device
// a long-lived credential; only its SHA-256 hash is stored. A staff PIN is
// accepted only from a device holding a live (not revoked) credential for
// the same tenant.
export const pairedDevices = sqliteTable("paired_devices", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  screenId: integer("screen_id"),
  tokenHash: text("token_hash").notNull(),
  name: text("name").notNull(),
  role: text("role").notNull(), // scope: staff | kitchen | pos | owner
  createdAt: integer("created_at").notNull(),
  lastSeenAt: integer("last_seen_at"),
  revokedAt: integer("revoked_at"),
});

// Owner-managed promo codes for WEBSITE checkout (scope §27). Distinct
// from menu promotions (scheduled dish specials) and from Featured
// placements below: a guest types the code at checkout, the discount
// comes off the subtotal before tax, validated server-side only.
export const webPromos = sqliteTable("web_promos", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  code: text("code").notNull(),
  kind: text("kind").notNull().default("pct"), // pct | amt
  value: integer("value").notNull(), // pct: whole percent (10 = 10% off) · amt: cents off
  startsAt: integer("starts_at"), // null = no window start
  endsAt: integer("ends_at"), // null = no window end
  maxUses: integer("max_uses"), // null = unlimited
  usedCount: integer("used_count").notNull().default(0),
  active: integer("active").notNull().default(1),
  createdAt: integer("created_at").notNull(),
});

// Featured placements on the platform marketplace (scope §20). A paid
// boost with a time window; while active the tenant sorts first in the
// marketplace and appears in the Featured rail, with a Featured tag.
export const promotions = sqliteTable("promotions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  planDays: integer("plan_days").notNull(),
  amountCents: integer("amount_cents").notNull(),
  status: text("status").notNull().default("active"), // active | cancelled | expired
  startsAt: integer("starts_at").notNull(),
  endsAt: integer("ends_at").notNull(),
  paymentId: integer("payment_id"),
  createdAt: integer("created_at").notNull(),
});

export const auditLog = sqliteTable("audit_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: integer("entity_id"),
  detail: text("detail").notNull().default(""),
  createdAt: integer("created_at").notNull(),
});

// Platform administration (scope §24): the operator's own accounts and
// sessions — fully separate from tenant staff. A platform admin is never
// a member of any tenant, and no tenant credential opens this layer.
export const platformAdmins = sqliteTable("platform_admins", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const platformSessions = sqliteTable("platform_sessions", {
  token: text("token").primaryKey(),
  adminId: integer("admin_id").notNull(),
  createdAt: integer("created_at").notNull(),
  expiresAt: integer("expires_at").notNull(),
});

export const platformAudit = sqliteTable("platform_audit", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  adminEmail: text("admin_email").notNull(),
  action: text("action").notNull(),
  detail: text("detail").notNull().default(""),
  createdAt: integer("created_at").notNull(),
});

// Per-tenant assistant knowledge documents (scope §25): a compact text
// document per restaurant, stored server-side and rebuilt whenever the
// tenant's menu, promotions or settings change (or when stale). The
// assistant for a restaurant only ever receives its own document.
export const assistantDocs = sqliteTable("assistant_docs", {
  restaurantId: integer("restaurant_id").primaryKey(),
  doc: text("doc").notNull(),
  builtAt: integer("built_at").notNull(),
});

// AI provider-chain tracking (scope §25 addendum, 2026-12-08): one row
// per provider ATTEMPT (the winner and every failed attempt), metadata
// only — never prompts, answers, or keys. This is the data the chain
// order gets tuned from; the platform admin shows it under "AI usage".
// outcome: served | rate_limited | error | timeout | validation_failed.
export const aiGenerations = sqliteTable("ai_generations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  surface: text("surface").notNull(),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  ttftMs: integer("ttft_ms"),
  totalMs: integer("total_ms").notNull(),
  outcome: text("outcome").notNull(),
  fellBackFrom: text("fell_back_from"),
  createdAt: integer("created_at").notNull(),
});

// Assistant chat transcripts (scope §25 addendum, 2026-12-08): one row
// per visitor chat, kept server-side so the owner can spot abuse
// (limit-hammering) and read answer quality. Unlike ai_generations
// this DOES store message content — that is its purpose. endReason:
// manual | auto | limit | staff | null (still open). rating/feedback
// come from the end-of-chat screen. Retention: 90 days, pruned on the
// write path like ai_generations.
export const chatTranscripts = sqliteTable("chat_transcripts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  restaurantId: integer("restaurant_id").notNull(),
  visitorSid: text("visitor_sid").notNull(),
  context: text("context").notNull(), // dinein | website
  tableLabel: text("table_label"),
  messagesJson: text("messages_json").notNull().default("[]"), // [{role,text,at}]
  startedAt: integer("started_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  endedAt: integer("ended_at"),
  endReason: text("end_reason"),
  rating: integer("rating"),
  feedback: text("feedback"),
});

// Public-cache versions (scope §26): per-tenant + marketplace counters
// bumped by the service write paths; public payloads memoize against
// (version, minute bucket).
export const cacheVersions = sqliteTable("cache_versions", {
  key: text("key").primaryKey(),
  version: integer("version").notNull().default(1),
});
