import { cookies, headers as nextHeaders } from "next/headers";
import { eq, gt, and, gte, desc } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { now, dayStartInTimezone } from "@/lib/core/time";
import { token, passwordHash, passwordMatches, pinHash, isLegacySecret } from "@/lib/core/crypto";
import { clientKey, isLocked, recordFailure, clearFailures } from "@/lib/api/ratelimit";
import { ok, fail, type SvcResult } from "@/lib/api/respond";
import { touchPublic, touchMarketplace } from "@/lib/services/cache";
import { aiUsageStats } from "@/lib/services/ai-log";

// Platform administration (scope §24): the operator's layer, fully
// separate from every tenant. Email + password only (scrypt), its own
// session cookie and session table, rate-limited like the other logins.
// A tenant owner/staff credential can never open this layer, and a
// platform admin is not a member of any tenant. Every admin action is
// written to the platform audit trail.

const FAILS = { max: 10, windowMs: 15 * 60 * 1000, lockMs: 5 * 60 * 1000 };
const PLATFORM_TZ = "America/Regina";

async function auditAdmin(email: string, action: string, detail = "") {
  const db = getDb();
  await db.insert(T.platformAudit).values({ adminEmail: email, action, detail, createdAt: now() });
}

export async function createAdminSession(adminId: number) {
  const db = getDb();
  const t = token();
  await db.insert(T.platformSessions).values({ token: t, adminId, createdAt: now(), expiresAt: now() + 1000 * 60 * 60 * 12 });
  const c = await cookies();
  c.set("tt_admin", t, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 12 });
  return t;
}

export async function currentAdmin(headers?: Headers): Promise<{ id: number; email: string } | null> {
  const c = await cookies();
  const requestHeaders = headers ?? await nextHeaders();
  const bearer = requestHeaders.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const t = bearer ?? c.get("tt_admin")?.value;
  if (!t) return null;
  const db = getDb();
  const rows = await db.select().from(T.platformSessions)
    .where(and(eq(T.platformSessions.token, t), gt(T.platformSessions.expiresAt, now()))).limit(1);
  if (!rows.length) return null;
  const admin = (await db.select().from(T.platformAdmins).where(eq(T.platformAdmins.id, rows[0].adminId)).limit(1))[0];
  return admin ? { id: admin.id, email: admin.email } : null;
}

export async function adminLogin(req: { headers: Headers }, body: Record<string, unknown>): Promise<SvcResult> {
  const db = getDb();
  const key = `admin:${clientKey(req)}`;
  if (isLocked(key)) return fail(429, "Too many sign-in attempts — wait a few minutes and try again");
  const email = String(body.email ?? "").trim().toLowerCase();
  const pw = String(body.password ?? "");
  const row = (await db.select().from(T.platformAdmins).where(eq(T.platformAdmins.email, email)).limit(1))[0];
  if (!row || !passwordMatches(row.passwordHash, pw)) {
    recordFailure(key, FAILS.max, FAILS.windowMs, FAILS.lockMs);
    return fail(401, "Email or password not recognised");
  }
  clearFailures(key);
  if (isLegacySecret(row.passwordHash)) {
    await db.update(T.platformAdmins).set({ passwordHash: passwordHash(pw) }).where(eq(T.platformAdmins.id, row.id));
  }
  const sessionToken = await createAdminSession(row.id);
  await auditAdmin(row.email, "admin.login", "");
  return ok({ admin: { email: row.email }, token: sessionToken });
}

export async function adminLogout(headers?: Headers): Promise<SvcResult> {
  const c = await cookies();
  const requestHeaders = headers ?? await nextHeaders();
  const bearer = requestHeaders.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const t = bearer ?? c.get("tt_admin")?.value;
  if (t) { const db = getDb(); await db.delete(T.platformSessions).where(eq(T.platformSessions.token, t)); }
  c.delete("tt_admin");
  return ok({ ok: true });
}

export async function adminData(admin: { email: string }): Promise<SvcResult> {
  const db = getDb();
  const dayStart = dayStartInTimezone(PLATFORM_TZ);
  const restaurants = await db.select().from(T.restaurants).orderBy(T.restaurants.id);
  const todaysOrders = await db.select().from(T.orders).where(gte(T.orders.createdAt, dayStart));
  const todaysPays = await db.select().from(T.payments).where(and(gte(T.payments.createdAt, dayStart), eq(T.payments.status, "succeeded")));
  const ordersByTenant = new Map<number, number>();
  for (const o of todaysOrders) ordersByTenant.set(o.restaurantId, (ordersByTenant.get(o.restaurantId) ?? 0) + 1);
  const promos = await db.select().from(T.promotions).orderBy(desc(T.promotions.id));
  const nameOf = new Map(restaurants.map((r) => [r.id, r.name]));
  const t = now();
  return ok({
    admin,
    overview: {
      restaurants: restaurants.length,
      listed: restaurants.filter((r) => r.listed === 1 && r.status === "active").length,
      unlisted: restaurants.filter((r) => r.listed !== 1 || r.status !== "active").length,
      ordersToday: todaysOrders.length,
      revenueTodayCents: todaysPays.reduce((a, p) => a + p.amountCents, 0),
      activeFeatured: promos.filter((p) => p.status === "active" && p.endsAt > t).length,
    },
    restaurants: restaurants.map((r) => ({
      id: r.id, name: r.name, slug: r.slug, customDomain: r.customDomain, domainVerified: r.domainVerified === 1,
      listed: r.listed === 1, status: r.status, ordersToday: ordersByTenant.get(r.id) ?? 0,
    })),
    promotions: promos.map((p) => ({
      id: p.id, restaurantId: p.restaurantId, restaurantName: nameOf.get(p.restaurantId) ?? "?",
      planDays: p.planDays, amountCents: p.amountCents, startsAt: p.startsAt, endsAt: p.endsAt,
      status: p.status === "active" && p.endsAt <= t ? "expired" : p.status,
    })),
    // AI provider-chain usage (§25 addendum): per provider + surface,
    // today and the last 7 days — the data the chain order (config in
    // lib/core/ai-chain.ts) gets tuned from. No UI reordering.
    aiUsage: await aiUsageStats(),
  });
}

const genPassword = () => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(18);
  return `Tt-${Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("")}!`;
};

export async function adminAction(admin: { email: string }, body: Record<string, unknown>): Promise<SvcResult> {
  const db = getDb();
  const action = String(body.action ?? "");

  if (action === "createRestaurant") {
    const name = String(body.name ?? "").trim();
    const slug = String(body.slug ?? "").trim().toLowerCase();
    const ownerEmail = String(body.ownerEmail ?? "").trim().toLowerCase();
    if (!name) return fail(400, "Give the restaurant a name");
    if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(slug)) return fail(400, "Slug must be lowercase letters, numbers and dashes");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(ownerEmail)) return fail(400, "Owner email doesn't look right");
    const clash = (await db.select().from(T.restaurants).where(eq(T.restaurants.slug, slug)).limit(1))[0];
    if (clash) return fail(409, "That slug is already taken");
    const [r] = await db.insert(T.restaurants).values({
      name, slug, tagline: "", address: "", timezone: PLATFORM_TZ, currency: "CAD",
      primaryColor: "#b3401e", accentColor: "#d97706", coverUrl: "", reviewUrl: "",
      gstBps: 500, pstBps: 600, liquorBps: 1000, tipPresets: "[10,15,18,20]",
      perimeterLat: "", perimeterLng: "", perimeterRadiusM: 100, orderReviewMode: "auto", testingMode: 0, status: "active",
      logoUrl: "", themePreset: "classic", cuisine: "", area: "", listed: 0, hoursJson: "{}",
      customDomain: "", domainVerified: 0, domainToken: "",
      deliveryJson: "{}", splitJson: "{}", setupJson: "{}", createdAt: now(),
    }).returning();
    const ownerPassword = genPassword();
    const ownerPin = String(1000 + (randomBytes(4).readUInt32BE(0) % 9000));
    await db.insert(T.staffUsers).values({
      restaurantId: r.id, name: "Owner", role: "owner", pinHash: pinHash(ownerPin),
      email: ownerEmail, passwordHash: passwordHash(ownerPassword), active: 1,
    });
    await db.insert(T.stations).values({ restaurantId: r.id, name: "Kitchen", sortOrder: 0 });
    await auditAdmin(admin.email, "restaurant.create", `${name} (${slug}) owner ${ownerEmail}`);
    // The generated owner credentials are shown ONCE, here, so the operator
    // can hand them to the restaurant. They are never stored in plain text.
    return ok({ restaurant: { id: r.id, name, slug }, ownerEmail, ownerPassword, ownerPin });
  }

  if (action === "setSuspended") {
    const r = (await db.select().from(T.restaurants).where(eq(T.restaurants.id, Number(body.id))).limit(1))[0];
    if (!r) return fail(404, "Restaurant not found");
    const status = body.suspended ? "suspended" : "active";
    await db.update(T.restaurants).set({ status }).where(eq(T.restaurants.id, r.id));
    await auditAdmin(admin.email, body.suspended ? "restaurant.suspend" : "restaurant.unsuspend", `${r.name} (${r.slug})`);
    await touchPublic(r.id).catch(() => {});
    return ok({ ok: true });
  }

  if (action === "setListed") {
    const r = (await db.select().from(T.restaurants).where(eq(T.restaurants.id, Number(body.id))).limit(1))[0];
    if (!r) return fail(404, "Restaurant not found");
    await db.update(T.restaurants).set({ listed: body.listed ? 1 : 0 }).where(eq(T.restaurants.id, r.id));
    await auditAdmin(admin.email, body.listed ? "restaurant.list" : "restaurant.unlist", `${r.name} (${r.slug})`);
    await touchMarketplace().catch(() => {});
    return ok({ ok: true });
  }

  if (action === "endPromotion") {
    const p = (await db.select().from(T.promotions).where(eq(T.promotions.id, Number(body.id))).limit(1))[0];
    if (!p) return fail(404, "Promotion not found");
    await db.update(T.promotions).set({ status: "cancelled", endsAt: now() }).where(eq(T.promotions.id, p.id));
    await auditAdmin(admin.email, "promotion.end", `promotion ${p.id} for restaurant ${p.restaurantId}`);
    await touchMarketplace().catch(() => {});
    return ok({ ok: true });
  }

  return fail(400, "Unknown action");
}
