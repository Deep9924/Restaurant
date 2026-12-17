import { DatabaseSync } from "node:sqlite";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";
import path from "node:path";
import fs from "node:fs";

// node:sqlite shim exposing the better-sqlite3 surface Drizzle's driver uses.
class Stmt {
  constructor(private db: DatabaseSync, private sql: string, private rawMode = false) {}
  private inner() {
    const s = this.db.prepare(this.sql);
    if (this.rawMode) s.setReturnArrays(true);
    return s;
  }
  run(...p: unknown[]) { return this.inner().run(...(p as never[])); }
  get(...p: unknown[]) { return this.inner().get(...(p as never[])); }
  all(...p: unknown[]) { return this.inner().all(...(p as never[])); }
  raw() { return new Stmt(this.db, this.sql, true); }
}
class Db {
  constructor(private db: DatabaseSync) {}
  prepare(sql: string) { return new Stmt(this.db, sql); }
  exec(sql: string) { return this.db.exec(sql); }
  pragma(s: string) { try { this.db.exec(`PRAGMA ${s}`); } catch { /* noop */ } }
  transaction(fn: (...a: never[]) => unknown) {
    const run = (mode: string) => (...a: never[]) => {
      this.db.exec(`BEGIN ${mode}`);
      try { const r = fn(...a); this.db.exec("COMMIT"); return r; }
      catch (e) { try { this.db.exec("ROLLBACK"); } catch { /* noop */ } throw e; }
    };
    const f = run("") as ((...a: never[]) => unknown) & Record<string, unknown>;
    f.deferred = run("DEFERRED"); f.immediate = run("IMMEDIATE"); f.exclusive = run("EXCLUSIVE");
    return f;
  }
}

const DDL = `
CREATE TABLE IF NOT EXISTS restaurants (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, slug TEXT NOT NULL, tagline TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', timezone TEXT NOT NULL DEFAULT 'America/Regina', currency TEXT NOT NULL DEFAULT 'CAD', primary_color TEXT NOT NULL DEFAULT '#b3401e', accent_color TEXT NOT NULL DEFAULT '#d97706', cover_url TEXT NOT NULL DEFAULT '', review_url TEXT NOT NULL DEFAULT '', gst_bps INTEGER NOT NULL DEFAULT 500, pst_bps INTEGER NOT NULL DEFAULT 600, liquor_bps INTEGER NOT NULL DEFAULT 1000, tip_presets TEXT NOT NULL DEFAULT '[10,15,18,20]', perimeter_lat TEXT NOT NULL DEFAULT '', perimeter_lng TEXT NOT NULL DEFAULT '', perimeter_radius_m INTEGER NOT NULL DEFAULT 100, order_review_mode TEXT NOT NULL DEFAULT 'auto', testing_mode INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'active', delivery_json TEXT NOT NULL DEFAULT '{}', split_json TEXT NOT NULL DEFAULT '{}', setup_json TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS staff_users (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL, pin_hash TEXT NOT NULL, email TEXT, password_hash TEXT, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS auth_sessions (token TEXT PRIMARY KEY, staff_id INTEGER NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS stations (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, name TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS menu_categories (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, name TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS menu_items (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, category_id INTEGER NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', price_cents INTEGER NOT NULL, photo_url TEXT NOT NULL DEFAULT '', allergens TEXT NOT NULL DEFAULT '[]', spice_level INTEGER NOT NULL DEFAULT 0, station_id INTEGER NOT NULL, is_alcohol INTEGER NOT NULL DEFAULT 0, is_86ed INTEGER NOT NULL DEFAULT 0, stock_qty INTEGER NOT NULL DEFAULT -1, low_stock_threshold INTEGER NOT NULL DEFAULT 5, active INTEGER NOT NULL DEFAULT 1, tags TEXT NOT NULL DEFAULT '[]', sort_order INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS modifier_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL, name TEXT NOT NULL, required INTEGER NOT NULL DEFAULT 0, min_picks INTEGER NOT NULL DEFAULT 0, max_picks INTEGER NOT NULL DEFAULT 1, sort_order INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS modifiers (id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL, name TEXT NOT NULL, price_delta_cents INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS table_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, primary_table_id INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS dining_tables (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, label TEXT NOT NULL, seats INTEGER NOT NULL DEFAULT 4, section TEXT NOT NULL DEFAULT 'Dining room', qr_token TEXT NOT NULL, group_id INTEGER, needs_clearing INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, pos_x REAL, pos_y REAL, shape TEXT NOT NULL DEFAULT 'rect');
CREATE TABLE IF NOT EXISTS table_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, table_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open', opened_by INTEGER, opened_at INTEGER NOT NULL, closed_at INTEGER, expires_at INTEGER NOT NULL, guest_count INTEGER NOT NULL DEFAULT 0, snapshot_label TEXT NOT NULL DEFAULT '', moved_from_label TEXT, prev_table_ids TEXT NOT NULL DEFAULT '[]');
CREATE TABLE IF NOT EXISTS session_guests (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id INTEGER NOT NULL, display_name TEXT NOT NULL, device_id TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS device_scans (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, device_id TEXT NOT NULL, table_id INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS blocked_devices (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id INTEGER NOT NULL, device_id TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, session_id INTEGER, kind TEXT NOT NULL DEFAULT 'dinein', status TEXT NOT NULL DEFAULT 'pending', idempotency_key TEXT NOT NULL UNIQUE, guest_name TEXT NOT NULL DEFAULT 'Guest', device_id TEXT, subtotal_cents INTEGER NOT NULL DEFAULT 0, gst_cents INTEGER NOT NULL DEFAULT 0, pst_cents INTEGER NOT NULL DEFAULT 0, tax_cents INTEGER NOT NULL DEFAULT 0, delivery_fee_cents INTEGER NOT NULL DEFAULT 0, courier_cost_cents INTEGER NOT NULL DEFAULT 0, delivery_provider TEXT, delivery_json TEXT NOT NULL DEFAULT '{}', flags_json TEXT NOT NULL DEFAULT '[]', table_label TEXT NOT NULL DEFAULT '', placed_by_staff_id INTEGER, created_at INTEGER NOT NULL, approved_by INTEGER, approved_at INTEGER);
CREATE TABLE IF NOT EXISTS order_items (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL, menu_item_id INTEGER, name_snapshot TEXT NOT NULL, price_snapshot_cents INTEGER NOT NULL, qty INTEGER NOT NULL DEFAULT 1, modifiers_json TEXT NOT NULL DEFAULT '[]', instructions TEXT NOT NULL DEFAULT '', allergen_note TEXT NOT NULL DEFAULT '', station_id INTEGER NOT NULL, is_alcohol INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'queued', course INTEGER NOT NULL DEFAULT 1, fired_at INTEGER, moved_flag TEXT);
CREATE TABLE IF NOT EXISTS purchase_orders (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, supplier TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'draft', notes TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, received_at INTEGER, created_by INTEGER);
CREATE TABLE IF NOT EXISTS purchase_order_items (id INTEGER PRIMARY KEY AUTOINCREMENT, purchase_order_id INTEGER NOT NULL, menu_item_id INTEGER NOT NULL, name_snapshot TEXT NOT NULL, qty INTEGER NOT NULL, received_qty INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS shifts (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, staff_id INTEGER NOT NULL, starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'scheduled', notes TEXT NOT NULL DEFAULT '', created_by INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS time_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, staff_id INTEGER NOT NULL, shift_id INTEGER, clock_in_at INTEGER NOT NULL, clock_out_at INTEGER, note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS waiter_calls (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, session_id INTEGER NOT NULL, table_label TEXT NOT NULL DEFAULT '', reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', created_at INTEGER NOT NULL, ack_by INTEGER);
CREATE TABLE IF NOT EXISTS payments (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, session_id INTEGER, order_id INTEGER, provider TEXT NOT NULL, amount_cents INTEGER NOT NULL, tip_cents INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL, idempotency_key TEXT NOT NULL UNIQUE, receipt_email TEXT, share_id INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS payment_shares (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id INTEGER NOT NULL, label TEXT NOT NULL, amount_cents INTEGER NOT NULL, tip_cents INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'open', payment_id INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS retention_guests (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, first_name TEXT NOT NULL, phone TEXT, email TEXT, birthday_month INTEGER, birthday_day INTEGER, consent_at INTEGER, points_balance INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS rewards (id INTEGER PRIMARY KEY AUTOINCREMENT, guest_id INTEGER NOT NULL, code_hash TEXT NOT NULL, offer_text TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'issued', issued_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, redeemed_session_id INTEGER);
CREATE TABLE IF NOT EXISTS point_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, guest_id INTEGER NOT NULL, delta INTEGER NOT NULL, reason TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS screens (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL, code TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL, last_seen_at INTEGER, module_order_json TEXT NOT NULL DEFAULT '[]');
CREATE TABLE IF NOT EXISTS paired_devices (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, screen_id INTEGER, token_hash TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL, created_at INTEGER NOT NULL, last_seen_at INTEGER, revoked_at INTEGER);
CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, entity TEXT NOT NULL, entity_id INTEGER, detail TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS promotions (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, plan_days INTEGER NOT NULL, amount_cents INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'active', starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, payment_id INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS cache_versions (key TEXT PRIMARY KEY, version INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS assistant_docs (restaurant_id INTEGER PRIMARY KEY, doc TEXT NOT NULL, built_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ai_generations (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, surface TEXT NOT NULL, provider TEXT NOT NULL, model TEXT NOT NULL, ttft_ms INTEGER, total_ms INTEGER NOT NULL, outcome TEXT NOT NULL, fell_back_from TEXT, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_ai_generations_created ON ai_generations (created_at);
CREATE INDEX IF NOT EXISTS idx_ai_generations_provider ON ai_generations (provider);
CREATE TABLE IF NOT EXISTS chat_transcripts (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, visitor_sid TEXT NOT NULL, context TEXT NOT NULL, table_label TEXT, messages_json TEXT NOT NULL DEFAULT '[]', started_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, ended_at INTEGER, end_reason TEXT, rating INTEGER, feedback TEXT);
CREATE INDEX IF NOT EXISTS idx_chat_transcripts_restaurant ON chat_transcripts (restaurant_id, updated_at);
CREATE TABLE IF NOT EXISTS platform_admins (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS platform_sessions (token TEXT PRIMARY KEY, admin_id INTEGER NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS platform_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, admin_email TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS menu_promotions (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, name TEXT NOT NULL, target_type TEXT NOT NULL, item_id INTEGER, category_id INTEGER, kind TEXT NOT NULL, value INTEGER NOT NULL, days_json TEXT NOT NULL DEFAULT '[]', start_date TEXT NOT NULL DEFAULT '', end_date TEXT NOT NULL DEFAULT '', start_min INTEGER, end_min INTEGER, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS reservations (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, guest_name TEXT NOT NULL, phone TEXT, email TEXT, party_size INTEGER NOT NULL DEFAULT 2, starts_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'booked', table_id INTEGER, notes TEXT NOT NULL DEFAULT '', created_by INTEGER, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_reservations_restaurant_time ON reservations (restaurant_id, starts_at);
CREATE TABLE IF NOT EXISTS waitlist_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, guest_name TEXT NOT NULL, phone TEXT, party_size INTEGER NOT NULL DEFAULT 2, quoted_wait_min INTEGER NOT NULL DEFAULT 30, status TEXT NOT NULL DEFAULT 'waiting', table_id INTEGER, joined_at INTEGER NOT NULL, seated_at INTEGER, notes TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS idx_waitlist_restaurant_status ON waitlist_entries (restaurant_id, status, joined_at);
CREATE TABLE IF NOT EXISTS guest_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, guest_id INTEGER NOT NULL, note TEXT NOT NULL, created_by INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pos_integrations (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, provider TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'configured', config_json TEXT NOT NULL DEFAULT '{}', last_sync_at INTEGER, created_at INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pos_integrations_unique ON pos_integrations (restaurant_id, provider);
CREATE TABLE IF NOT EXISTS pos_oauth_states (state TEXT PRIMARY KEY, restaurant_id INTEGER NOT NULL, provider TEXT NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pos_credentials (id INTEGER PRIMARY KEY AUTOINCREMENT, integration_id INTEGER NOT NULL, access_token_ciphertext TEXT NOT NULL, refresh_token_ciphertext TEXT, external_merchant_id TEXT, expires_at INTEGER, updated_at INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pos_credentials_integration ON pos_credentials (integration_id);
CREATE TABLE IF NOT EXISTS pos_webhook_events (id INTEGER PRIMARY KEY AUTOINCREMENT, provider TEXT NOT NULL, external_event_id TEXT NOT NULL, payload_json TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', received_at INTEGER NOT NULL, processed_at INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pos_webhook_events_unique ON pos_webhook_events (provider, external_event_id);
CREATE TABLE IF NOT EXISTS pos_sync_jobs (id INTEGER PRIMARY KEY AUTOINCREMENT, integration_id INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'full', status TEXT NOT NULL DEFAULT 'queued', attempts INTEGER NOT NULL DEFAULT 0, next_attempt_at INTEGER NOT NULL, last_error TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, completed_at INTEGER);
CREATE INDEX IF NOT EXISTS idx_pos_sync_jobs_ready ON pos_sync_jobs (status, next_attempt_at);
CREATE TABLE IF NOT EXISTS location_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS location_group_members (id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL, restaurant_id INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS idx_location_group_member_unique ON location_group_members (group_id, restaurant_id);
CREATE TABLE IF NOT EXISTS reauth_sessions (token TEXT PRIMARY KEY, staff_id INTEGER NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);

`;

function init() {
  const dir = process.env.TABLETAP_DATA_DIR || path.join(process.cwd(), "data");
  fs.mkdirSync(dir, { recursive: true });
  const raw = new DatabaseSync(path.join(dir, "tabletap.db"));
  raw.exec("PRAGMA journal_mode = WAL");
  raw.exec(DDL);
  // Additive migrations for databases created before these columns existed
  const cols = (table: string) => (raw.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
  const orderItemCols = cols("order_items");
  if (!orderItemCols.includes("course")) raw.exec("ALTER TABLE order_items ADD COLUMN course INTEGER NOT NULL DEFAULT 1");
  if (!orderItemCols.includes("fired_at")) raw.exec("ALTER TABLE order_items ADD COLUMN fired_at INTEGER");
  const screenCols = cols("screens");
  if (!screenCols.includes("module_order_json")) raw.exec("ALTER TABLE screens ADD COLUMN module_order_json TEXT NOT NULL DEFAULT '[]'");
  // Orders already in the kitchen predate course firing; preserve their current behavior.
  raw.exec("UPDATE order_items SET fired_at = (COALESCE((SELECT approved_at FROM orders WHERE orders.id = order_items.order_id), (SELECT created_at FROM orders WHERE orders.id = order_items.order_id))) WHERE fired_at IS NULL AND order_id IN (SELECT id FROM orders WHERE status IN ('in_kitchen','served','completed'))");
  // (CREATE TABLE IF NOT EXISTS never alters an existing table).
  if (!cols("restaurants").includes("order_review_mode")) {
    raw.exec("ALTER TABLE restaurants ADD COLUMN order_review_mode TEXT NOT NULL DEFAULT 'auto'");
  }
  if (!cols("restaurants").includes("testing_mode")) {
    raw.exec("ALTER TABLE restaurants ADD COLUMN testing_mode INTEGER NOT NULL DEFAULT 0");
  }
  if (!cols("restaurants").includes("status")) {
    raw.exec("ALTER TABLE restaurants ADD COLUMN status TEXT NOT NULL DEFAULT 'active'");
  }
  if (!cols("restaurants").includes("assistant_enabled")) {
    raw.exec("ALTER TABLE restaurants ADD COLUMN assistant_enabled INTEGER NOT NULL DEFAULT 0");
  }
  if (!cols("orders").includes("courier_cost_cents")) {
    raw.exec("ALTER TABLE orders ADD COLUMN courier_cost_cents INTEGER NOT NULL DEFAULT 0");
  }
  // Platform / tenant columns (scope §20) for databases seeded before the
  // multi-tenant foundation existed.
  const rcols = cols("restaurants");
  const addCol = (name: string, ddl: string) => { if (!rcols.includes(name)) raw.exec(`ALTER TABLE restaurants ADD COLUMN ${ddl}`); };
  addCol("phone", "phone TEXT NOT NULL DEFAULT ''");
  addCol("logo_url", "logo_url TEXT NOT NULL DEFAULT ''");
  addCol("theme_preset", "theme_preset TEXT NOT NULL DEFAULT 'classic'");
  addCol("cuisine", "cuisine TEXT NOT NULL DEFAULT ''");
  addCol("area", "area TEXT NOT NULL DEFAULT ''");
  addCol("listed", "listed INTEGER NOT NULL DEFAULT 0");
  addCol("hours_json", "hours_json TEXT NOT NULL DEFAULT '{}'");
  addCol("custom_domain", "custom_domain TEXT NOT NULL DEFAULT ''");
  addCol("domain_verified", "domain_verified INTEGER NOT NULL DEFAULT 0");
  addCol("domain_token", "domain_token TEXT NOT NULL DEFAULT ''");
  // Floor-plan columns (scope §14) for dining_tables.
  const tcols = cols("dining_tables");
  const addTCol = (name: string, ddl: string) => { if (!tcols.includes(name)) raw.exec(`ALTER TABLE dining_tables ADD COLUMN ${ddl}`); };
  addTCol("pos_x", "pos_x REAL");
  addTCol("pos_y", "pos_y REAL");
  addTCol("shape", "shape TEXT NOT NULL DEFAULT 'rect'");
  // Dish-flag columns (scope §22) for menu_items.
  const icols = cols("menu_items");
  if (!icols.includes("stock_qty")) raw.exec("ALTER TABLE menu_items ADD COLUMN stock_qty INTEGER NOT NULL DEFAULT -1");
  if (!icols.includes("low_stock_threshold")) raw.exec("ALTER TABLE menu_items ADD COLUMN low_stock_threshold INTEGER NOT NULL DEFAULT 5");
  if (!icols.includes("is_chef_special")) raw.exec("ALTER TABLE menu_items ADD COLUMN is_chef_special INTEGER NOT NULL DEFAULT 0");
  if (!icols.includes("new_until")) raw.exec("ALTER TABLE menu_items ADD COLUMN new_until INTEGER");
  // Website promo codes (scope §27): the codes table + the discount
  // column on orders (discount comes off the subtotal before tax).
  raw.exec("CREATE TABLE IF NOT EXISTS web_promos (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, code TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'pct', value INTEGER NOT NULL, starts_at INTEGER, ends_at INTEGER, max_uses INTEGER, used_count INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL)");
  const ocols = cols("orders");
  if (!ocols.includes("discount_cents")) raw.exec("ALTER TABLE orders ADD COLUMN discount_cents INTEGER NOT NULL DEFAULT 0");
  const db = drizzle(new Db(raw) as never, { schema });
  return db;
}

type DB = ReturnType<typeof init>;
const g = globalThis as unknown as { __ttdb?: DB; __ttseeded?: boolean };
export function getDb(): DB {
  if (!g.__ttdb) g.__ttdb = init();
  return g.__ttdb;
}
export async function ensureSeeded() {
  if (g.__ttseeded) return;
  g.__ttseeded = true;
  const db = getDb();
  const rows = await db.select().from(schema.restaurants).limit(1);
  if (rows.length === 0) {
    const { seed } = await import("../seed");
    await seed(db);
  }
  // Platform seed (scope §20): the second demo tenant + platform fields
  // on the first tenant. Idempotent — safe on every boot.
  const { seedPlatform } = await import("../seed-platform");
  await seedPlatform(db);
  // Platform admin (scope §24): created from the environment when set and
  // no admin exists yet — the password itself is never stored in code.
  const admins = await db.select().from(schema.platformAdmins).limit(1);
  if (admins.length === 0 && process.env.PLATFORM_ADMIN_EMAIL && process.env.PLATFORM_ADMIN_PASSWORD) {
    const { passwordHash } = await import("../core/crypto");
    await db.insert(schema.platformAdmins).values({
      email: process.env.PLATFORM_ADMIN_EMAIL, passwordHash: passwordHash(process.env.PLATFORM_ADMIN_PASSWORD), createdAt: Date.now(),
    });
  }
}
