import { sqliteTable, integer, text } from "drizzle-orm/sqlite-core";

export { reservations, waitlistEntries, guestNotes, posIntegrations, locationGroups, locationGroupMembers, reauthSessions } from "./db/operations-schema";

export const restaurants = sqliteTable("restaurants", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  tagline: text("tagline").notNull().default(""),
  address: text("address").notNull().default(""),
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
  active: integer("active").notNull().default(1),
  tags: text("tags").notNull().default("[]"),
  sortOrder: integer("sort_order").notNull().default(0),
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
  status: text("status").notNull().default("pending"), // pending | in_kitchen | served | completed | rejected | cancelled
  idempotencyKey: text("idempotency_key").notNull().unique(),
  guestName: text("guest_name").notNull().default("Guest"),
  deviceId: text("device_id"),
  subtotalCents: integer("subtotal_cents").notNull().default(0),
  gstCents: integer("gst_cents").notNull().default(0),
  pstCents: integer("pst_cents").notNull().default(0),
  taxCents: integer("tax_cents").notNull().default(0),
  deliveryFeeCents: integer("delivery_fee_cents").notNull().default(0),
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
