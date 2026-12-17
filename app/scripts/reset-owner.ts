import { DatabaseSync } from "node:sqlite";
import { randomBytes, scryptSync } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const email = String(process.env.RESET_OWNER_EMAIL ?? "").trim().toLowerCase();
const password = String(process.env.RESET_OWNER_PASSWORD ?? "");
const slug = String(process.env.RESET_OWNER_SLUG ?? "").trim().toLowerCase();
const pin = String(process.env.RESET_OWNER_PIN ?? "1001").trim();

function credentialHash(secret: string, kind: "pin" | "pw") {
  const salt = randomBytes(16);
  const hash = scryptSync(`tt-${kind}:${secret}`, salt, 32, { N: 16384, r: 8, p: 1 });
  return `s1:${salt.toString("base64url")}:${hash.toString("base64url")}`;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

if (!email || !password) fail("Set RESET_OWNER_EMAIL and RESET_OWNER_PASSWORD before running this command.");
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail("RESET_OWNER_EMAIL is not a valid email address.");
if (password.length < 8) fail("RESET_OWNER_PASSWORD must be at least 8 characters.");

const dataDir = process.env.TABLETAP_DATA_DIR || path.join(process.cwd(), "data");
const dbPath = path.join(dataDir, "tabletap.db");
if (!fs.existsSync(dbPath)) fail(`Database not found at ${dbPath}. Start the app once or set TABLETAP_DATA_DIR correctly.`);

const db = new DatabaseSync(dbPath);
const restaurant = slug
  ? db.prepare("SELECT id, name, slug FROM restaurants WHERE slug = ? LIMIT 1").get(slug) as { id: number; name: string; slug: string } | undefined
  : db.prepare("SELECT id, name, slug FROM restaurants ORDER BY id LIMIT 1").get() as { id: number; name: string; slug: string } | undefined;
if (!restaurant) fail("No matching restaurant exists. Set RESET_OWNER_SLUG to an existing restaurant slug.");

const owner = db.prepare("SELECT id FROM staff_users WHERE restaurant_id = ? AND role = 'owner' LIMIT 1").get(restaurant.id) as { id: number } | undefined;
const values = [email, credentialHash(password, "pw"), credentialHash(pin, "pin"), restaurant.id];
if (owner) {
  db.prepare("UPDATE staff_users SET email = ?, password_hash = ?, pin_hash = ?, active = 1 WHERE id = ?").run(values[0], values[1], values[2], owner.id);
  console.log(`Reset owner credentials for ${restaurant.name} (${restaurant.slug}) to ${email}.`);
} else {
  db.prepare("INSERT INTO staff_users (restaurant_id, name, role, pin_hash, email, password_hash, active) VALUES (?, 'Owner', 'owner', ?, ?, ?, 1)").run(restaurant.id, values[2], values[0], values[1]);
  console.log(`Created owner credentials for ${restaurant.name} (${restaurant.slug}) as ${email}.`);
}

db.prepare("INSERT INTO audit_log (restaurant_id, actor, action, entity, entity_id, detail, created_at) VALUES (?, 'production-recovery', 'owner.credentials_reset', 'staff_user', ?, ?, ?)").run(
  restaurant.id,
  owner?.id ?? null,
  `Owner email reset to ${email}`,
  Date.now(),
);
db.close();
