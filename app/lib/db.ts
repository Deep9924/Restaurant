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
CREATE TABLE IF NOT EXISTS restaurants (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, slug TEXT NOT NULL, tagline TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', timezone TEXT NOT NULL DEFAULT 'America/Regina', currency TEXT NOT NULL DEFAULT 'CAD', primary_color TEXT NOT NULL DEFAULT '#b3401e', accent_color TEXT NOT NULL DEFAULT '#d97706', cover_url TEXT NOT NULL DEFAULT '', review_url TEXT NOT NULL DEFAULT '', gst_bps INTEGER NOT NULL DEFAULT 500, pst_bps INTEGER NOT NULL DEFAULT 600, liquor_bps INTEGER NOT NULL DEFAULT 1000, tip_presets TEXT NOT NULL DEFAULT '[10,15,18,20]', perimeter_lat TEXT NOT NULL DEFAULT '', perimeter_lng TEXT NOT NULL DEFAULT '', perimeter_radius_m INTEGER NOT NULL DEFAULT 100, delivery_json TEXT NOT NULL DEFAULT '{}', split_json TEXT NOT NULL DEFAULT '{}', setup_json TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS staff_users (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL, pin_hash TEXT NOT NULL, email TEXT, password_hash TEXT, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS auth_sessions (token TEXT PRIMARY KEY, staff_id INTEGER NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS stations (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, name TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS menu_categories (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, name TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS menu_items (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, category_id INTEGER NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', price_cents INTEGER NOT NULL, photo_url TEXT NOT NULL DEFAULT '', allergens TEXT NOT NULL DEFAULT '[]', spice_level INTEGER NOT NULL DEFAULT 0, station_id INTEGER NOT NULL, is_alcohol INTEGER NOT NULL DEFAULT 0, is_86ed INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, tags TEXT NOT NULL DEFAULT '[]', sort_order INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS modifier_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL, name TEXT NOT NULL, required INTEGER NOT NULL DEFAULT 0, min_picks INTEGER NOT NULL DEFAULT 0, max_picks INTEGER NOT NULL DEFAULT 1, sort_order INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS modifiers (id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL, name TEXT NOT NULL, price_delta_cents INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS table_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, primary_table_id INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS dining_tables (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, label TEXT NOT NULL, seats INTEGER NOT NULL DEFAULT 4, section TEXT NOT NULL DEFAULT 'Dining room', qr_token TEXT NOT NULL, group_id INTEGER, needs_clearing INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS table_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, table_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open', opened_by INTEGER, opened_at INTEGER NOT NULL, closed_at INTEGER, expires_at INTEGER NOT NULL, guest_count INTEGER NOT NULL DEFAULT 0, snapshot_label TEXT NOT NULL DEFAULT '', moved_from_label TEXT, prev_table_ids TEXT NOT NULL DEFAULT '[]');
CREATE TABLE IF NOT EXISTS session_guests (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id INTEGER NOT NULL, display_name TEXT NOT NULL, device_id TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS device_scans (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, device_id TEXT NOT NULL, table_id INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS blocked_devices (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id INTEGER NOT NULL, device_id TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, session_id INTEGER, kind TEXT NOT NULL DEFAULT 'dinein', status TEXT NOT NULL DEFAULT 'pending', idempotency_key TEXT NOT NULL UNIQUE, guest_name TEXT NOT NULL DEFAULT 'Guest', device_id TEXT, subtotal_cents INTEGER NOT NULL DEFAULT 0, gst_cents INTEGER NOT NULL DEFAULT 0, pst_cents INTEGER NOT NULL DEFAULT 0, tax_cents INTEGER NOT NULL DEFAULT 0, delivery_fee_cents INTEGER NOT NULL DEFAULT 0, delivery_provider TEXT, delivery_json TEXT NOT NULL DEFAULT '{}', flags_json TEXT NOT NULL DEFAULT '[]', table_label TEXT NOT NULL DEFAULT '', placed_by_staff_id INTEGER, created_at INTEGER NOT NULL, approved_by INTEGER, approved_at INTEGER);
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
CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, entity TEXT NOT NULL, entity_id INTEGER, detail TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS reservations (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, guest_name TEXT NOT NULL, phone TEXT, email TEXT, party_size INTEGER NOT NULL DEFAULT 2, starts_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'booked', table_id INTEGER, notes TEXT NOT NULL DEFAULT '', created_by INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS waitlist_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, guest_name TEXT NOT NULL, phone TEXT, party_size INTEGER NOT NULL DEFAULT 2, quoted_wait_min INTEGER NOT NULL DEFAULT 30, status TEXT NOT NULL DEFAULT 'waiting', table_id INTEGER, joined_at INTEGER NOT NULL, seated_at INTEGER, notes TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS guest_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, guest_id INTEGER NOT NULL, note TEXT NOT NULL, created_by INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pos_integrations (id INTEGER PRIMARY KEY AUTOINCREMENT, restaurant_id INTEGER NOT NULL, provider TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'configured', config_json TEXT NOT NULL DEFAULT '{}', last_sync_at INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pos_oauth_states (state TEXT PRIMARY KEY, restaurant_id INTEGER NOT NULL, provider TEXT NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pos_credentials (id INTEGER PRIMARY KEY AUTOINCREMENT, integration_id INTEGER NOT NULL, access_token_ciphertext TEXT NOT NULL, refresh_token_ciphertext TEXT, external_merchant_id TEXT, expires_at INTEGER, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pos_webhook_events (id INTEGER PRIMARY KEY AUTOINCREMENT, provider TEXT NOT NULL, external_event_id TEXT NOT NULL, payload_json TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', received_at INTEGER NOT NULL, processed_at INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pos_webhook_events_unique ON pos_webhook_events (provider, external_event_id);
CREATE TABLE IF NOT EXISTS pos_sync_jobs (id INTEGER PRIMARY KEY AUTOINCREMENT, integration_id INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'full', status TEXT NOT NULL DEFAULT 'queued', attempts INTEGER NOT NULL DEFAULT 0, next_attempt_at INTEGER NOT NULL, last_error TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, completed_at INTEGER);
CREATE TABLE IF NOT EXISTS location_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS location_group_members (id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL, restaurant_id INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS reauth_sessions (token TEXT PRIMARY KEY, staff_id INTEGER NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);

`;

function init() {
  const dir = process.env.TABLETAP_DATA_DIR || path.join(process.cwd(), "data");
  fs.mkdirSync(dir, { recursive: true });
  const raw = new DatabaseSync(path.join(dir, "tabletap.db"));
  raw.exec("PRAGMA journal_mode = WAL");
  raw.exec(DDL);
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
    const { seed } = await import("./seed");
    // The legacy entry point is retained for older scripts while the active
    // app uses lib/db/client.ts and its expanded schema.
    await seed(db as never);
  }
}
export * as tables from "./schema";
