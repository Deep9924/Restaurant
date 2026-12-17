import { eq, and, gte } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { J } from "@/lib/core/json";
import { now, dayStartInTimezone } from "@/lib/core/time";
import { pinHash, pinMatches, qrTokenFor, pairingCode, token } from "@/lib/core/crypto";
import { numInRange } from "@/lib/core/validation";
import { ok, fail, type SvcResult } from "@/lib/api/respond";
import { restaurantById, deliverySettingsFor } from "@/lib/services/restaurants";
import { menuFull } from "@/lib/services/menu";
import { audit } from "@/lib/services/audit";
import { brandColourProblem, THEME_PRESETS } from "@/lib/theme";
import { tenantSiteUrl, tenantEmbedUrl, PLATFORM_DOMAIN } from "@/lib/services/tenancy";
import { normaliseDomain, verifyDomainToken, DOMAIN_CNAME_TARGET, DOMAIN_A_TARGET } from "@/lib/services/domains";
import { createPayment } from "@/lib/services/payments";
import { issueDeviceCredential, revokeDevicesForScreen } from "@/lib/services/devices";
import { promoActiveNow } from "@/lib/services/promos";
import { invalidateKnowledge, assistantProviderStatus } from "@/lib/services/assistant";
import { listTranscripts, getTranscript } from "@/lib/services/chat-log";
import { touchPublic } from "@/lib/services/cache";
import { warmTenant } from "@/lib/services/warm";
import type { StaffSafe } from "@/lib/services/auth";

const STAFF_ROLES = ["owner", "manager", "server", "kitchen"];

// Featured promotion plans (mirrors the user's LocalEvents pricing:
// $3 for 7 days, $10 for 30 days, no tax on the boost).
export const PROMOTION_PLANS = [
  { days: 7, amountCents: 300 },
  { days: 30, amountCents: 1000 },
] as const;

export async function activePromotion(restaurantId: number) {
  const db = getDb();
  const rows = await db.select().from(T.promotions)
    .where(and(eq(T.promotions.restaurantId, restaurantId), eq(T.promotions.status, "active"), gte(T.promotions.endsAt, now())))
    .orderBy(T.promotions.endsAt);
  return rows.length ? rows[rows.length - 1] : null;
}

export async function getOwnerView(staff: StaffSafe) {
  const r = await restaurantById(staff.restaurantId);
  const db = getDb();
  const items = await db.select().from(T.menuItems).where(eq(T.menuItems.restaurantId, r.id)).orderBy(T.menuItems.sortOrder);
  // Same assembly the guest/staff/web routes use (menuFull) — one source of
  // truth for the menu shape. Soft-deleted (inactive) items drop off the
  // owner's list too, which matches delete being a removal.
  const menuBase = await menuFull(r.id);
  const stockById = new Map(items.map((item) => [item.id, item]));
  const menu = menuBase.map((category) => ({ ...category, items: category.items.map((item) => {
    const source = stockById.get(item.id);
    return { ...item, stockQty: source?.stockQty ?? -1, lowStockThreshold: source?.lowStockThreshold ?? 5 };
  }) }));
  const inventoryItems = items.filter((item) => item.stockQty >= 0 && item.stockQty <= item.lowStockThreshold).map((item) => ({ id: item.id, name: item.name, stockQty: item.stockQty, lowStockThreshold: item.lowStockThreshold, outOfStock: item.stockQty === 0, is86ed: item.is86ed }));
  const tables = await db.select().from(T.diningTables).where(eq(T.diningTables.restaurantId, r.id)).orderBy(T.diningTables.id);
  const staffRows = (await db.select().from(T.staffUsers).where(eq(T.staffUsers.restaurantId, r.id)))
    .map(({ pinHash: _p, passwordHash: _w, ...rest }) => rest);
  const scr = await db.select().from(T.screens).where(eq(T.screens.restaurantId, r.id)).orderBy(T.screens.id);
  const purchaseOrders = await db.select().from(T.purchaseOrders).where(eq(T.purchaseOrders.restaurantId, r.id)).orderBy(T.purchaseOrders.id);
  const purchaseOrderItems = (await Promise.all(purchaseOrders.map((po) => db.select().from(T.purchaseOrderItems).where(eq(T.purchaseOrderItems.purchaseOrderId, po.id))))).flat();
  const shifts = await db.select().from(T.shifts).where(eq(T.shifts.restaurantId, r.id)).orderBy(T.shifts.startsAt);
  const timeEntries = await db.select().from(T.timeEntries).where(eq(T.timeEntries.restaurantId, r.id)).orderBy(T.timeEntries.clockInAt);
  const stations = await db.select().from(T.stations).where(eq(T.stations.restaurantId, r.id)).orderBy(T.stations.sortOrder);
  // Daily report: "today" is the restaurant's day, in its own timezone —
  // not the server's.
  const dayStartMs = dayStartInTimezone(r.timezone || "America/Regina");
  // Tenant-scoped (scope §20): the daily report counts THIS restaurant's
  // orders and payments only — an earlier version counted every tenant's.
  const todaysOrders = await db.select().from(T.orders).where(and(gte(T.orders.createdAt, dayStartMs), eq(T.orders.restaurantId, r.id)));
  const todaysPays = await db.select().from(T.payments).where(and(gte(T.payments.createdAt, dayStartMs), eq(T.payments.status, "succeeded"), eq(T.payments.restaurantId, r.id)));
  const anyPay = await db.select({ id: T.payments.id }).from(T.payments).where(and(eq(T.payments.status, "succeeded"), eq(T.payments.restaurantId, r.id))).limit(1);
  const salesCents = todaysPays.reduce((a, p) => a + p.amountCents, 0);
  const tipsCents = todaysPays.reduce((a, p) => a + p.tipCents, 0);
  const byKind: Record<string, number> = {};
  for (const o of todaysOrders) byKind[o.kind] = (byKind[o.kind] ?? 0) + 1;
  // Delivery economics for the day: what couriers actually cost, what
  // guests were charged, and what the restaurant absorbed (negative when a
  // flat fee came in above the quote — the restaurant kept the difference).
  const todaysDelivery = todaysOrders.filter((o) => o.kind === "web-delivery" && !["rejected", "cancelled"].includes(o.status));
  const deliveryReport = {
    orders: todaysDelivery.length,
    courierCostCents: todaysDelivery.reduce((a, o) => a + o.courierCostCents, 0),
    chargedCents: todaysDelivery.reduce((a, o) => a + o.deliveryFeeCents, 0),
    absorbedCents: todaysDelivery.reduce((a, o) => a + (o.courierCostCents - o.deliveryFeeCents), 0),
  };
  const myGuestIds = new Set((await db.select({ id: T.retentionGuests.id }).from(T.retentionGuests).where(eq(T.retentionGuests.restaurantId, r.id))).map((g) => g.id));
  const rewardsIssued = (await db.select().from(T.rewards)).filter((rw) => myGuestIds.has(rw.guestId)).length;
  const auditRows = await db.select().from(T.auditLog).where(eq(T.auditLog.restaurantId, r.id)).orderBy(T.auditLog.id).limit(50);
  const setup = J<Record<string, boolean>>(r.setupJson, {});
  const setupDerived = {
    business: Boolean(r.address), branding: Boolean(r.coverUrl),
    floor: tables.length > 0, perimeter: Boolean(r.perimeterLat),
    menu: items.length >= 5, tablesQr: tables.length > 0,
    staff: staffRows.length >= 2, payments: Boolean(setup.payments) || anyPay.length > 0,
    testRun: todaysPays.length > 0 || Boolean(setup.testRun), goLive: Boolean(setup.goLive),
  };
  const promo = await activePromotion(r.id);
  const menuPromos = (await db.select().from(T.menuPromotions).where(eq(T.menuPromotions.restaurantId, r.id)).orderBy(T.menuPromotions.id))
    .map((p) => ({ ...p, days: J<number[]>(p.daysJson, []), liveNow: promoActiveNow(p, r.timezone || "America/Regina") }));
  const webPromos = await db.select().from(T.webPromos).where(eq(T.webPromos.restaurantId, r.id)).orderBy(T.webPromos.id);
  return {
    inventory: { lowStockCount: inventoryItems.length, outOfStockCount: inventoryItems.filter((item) => item.outOfStock).length, items: inventoryItems },
    restaurant: { ...r, tipPresets: J(r.tipPresets, [10, 15, 18, 20]), delivery: deliverySettingsFor(r), split: J(r.splitJson, { allowed: true }), hours: J<{ open?: string; close?: string }>(r.hoursJson, {}) },
    menu, tables, staff: staffRows, screens: scr, purchaseOrders: purchaseOrders.map((po) => ({ ...po, items: purchaseOrderItems.filter((item) => item.purchaseOrderId === po.id) })), shifts: shifts.map((shift) => ({ ...shift, staffName: staffRows.find((member) => member.id === shift.staffId)?.name ?? "Staff" })), timeEntries: timeEntries.map((entry) => ({ ...entry, staffName: staffRows.find((member) => member.id === entry.staffId)?.name ?? "Staff" })), stations, menuPromotions: menuPromos, webPromos,
    report: { ordersToday: todaysOrders.length, salesCents, tipsCents, paymentsToday: todaysPays.length, byKind, rewardsIssued, delivery: deliveryReport },
    setup: setupDerived, audit: auditRows.slice(-20).reverse(),
    // Platform presence (scope §20): subdomain, custom domain, embed.
    website: {
      slug: r.slug,
      subdomainUrl: `https://${r.slug}.${PLATFORM_DOMAIN}`,
      sitePath: `/site/${r.slug}`,
      embedUrl: tenantEmbedUrl(r),
      siteUrl: tenantSiteUrl(r),
      customDomain: r.customDomain, domainVerified: r.domainVerified === 1, domainToken: r.domainToken,
      dns: { cname: DOMAIN_CNAME_TARGET, aRecord: DOMAIN_A_TARGET, txtHost: `_tabletap-verify.${r.customDomain || "order.yourrestaurant.ca"}`, txtValue: `tabletap-verify=${r.domainToken || "<your token>"}` },
    },
    promotion: {
      active: promo ? { id: promo.id, planDays: promo.planDays, amountCents: promo.amountCents, startsAt: promo.startsAt, endsAt: promo.endsAt } : null,
      plans: PROMOTION_PLANS.map((p) => ({ ...p })),
    },
    // AI provider chain status (scope §25 addendum): which providers
    // are configured on the server (yes/no only — keys are never
    // exposed) and who served the last few answers in this process.
    assistant: assistantProviderStatus(),
  };
}

export async function ownerAction(staff: StaffSafe, body: Record<string, unknown>): Promise<SvcResult> {
  const res = await ownerActionInner(staff, body);
  // Public-cache funnel (scope §26): EVERY successful owner write bumps
  // the tenant + marketplace versions — no action can forget, because
  // the bump lives here, not in individual actions or routes.
  if (res.status < 300) await touchPublic(staff.restaurantId).catch(() => {});
  return res;
}

async function ownerActionInner(staff: StaffSafe, body: Record<string, unknown>): Promise<SvcResult> {
  const r = await restaurantById(staff.restaurantId);
  const db = getDb();
  const action = String(body.action ?? "");
  const actor = `${staff.name} (${staff.role})`;
  // Tenant isolation: ids in owner actions must belong to this restaurant.
  const ownItem = async (id: number) => {
    const it = (await db.select().from(T.menuItems).where(eq(T.menuItems.id, id)).limit(1))[0];
    return it && it.restaurantId === r.id ? it : null;
  };
  const ownCategory = async (id: number) => {
    const c = (await db.select().from(T.menuCategories).where(eq(T.menuCategories.id, id)).limit(1))[0];
    return c && c.restaurantId === r.id ? c : null;
  };
  const ownTable = async (id: number) => {
    const t = (await db.select().from(T.diningTables).where(eq(T.diningTables.id, id)).limit(1))[0];
    return t && t.restaurantId === r.id ? t : null;
  };

  if (action === "saveSettings") {
    const patch: Record<string, unknown> = {};
    for (const k of ["name", "tagline", "address", "phone", "primaryColor", "accentColor", "coverUrl", "reviewUrl", "perimeterLat", "perimeterLng", "logoUrl", "cuisine", "area"]) {
      if (typeof body[k] === "string") patch[k] = body[k];
    }
    if (typeof body.primaryColor === "string") {
      const problem = brandColourProblem(body.primaryColor);
      if (problem) return fail(400, problem);
    }
    if (body.themePreset !== undefined) {
      if (!(THEME_PRESETS as readonly string[]).includes(String(body.themePreset))) {
        return fail(400, "Unknown design preset");
      }
      patch.themePreset = String(body.themePreset);
    }
    if (body.listed !== undefined) patch.listed = body.listed ? 1 : 0;
    if (body.hours !== undefined) {
      const h = body.hours as { open?: unknown; close?: unknown };
      const hm = (v: unknown) => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null;
      const open = hm(h?.open), close = hm(h?.close);
      if (!open || !close) return fail(400, "Hours must be times like 09:00 and 22:00");
      patch.hoursJson = JSON.stringify({ open, close });
    }
    for (const k of ["gstBps", "pstBps", "liquorBps"] as const) {
      if (body[k] !== undefined) {
        const v = numInRange(body[k], 0, 10000);
        if (v === null) return fail(400, "Tax rates must be between 0 and 10000 basis points");
        patch[k] = Math.round(v);
      }
    }
    if (body.perimeterRadiusM !== undefined) {
      const v = numInRange(body.perimeterRadiusM, 10, 2000);
      if (v === null) return fail(400, "Perimeter radius must be between 10 and 2000 metres");
      patch.perimeterRadiusM = Math.round(v);
    }
    if (Array.isArray(body.tipPresets)) {
      const presets = body.tipPresets.map(Number);
      if (presets.length > 6 || presets.some((p: number) => !Number.isFinite(p) || p < 0 || p > 100)) {
        return fail(400, "Tip presets must be percentages between 0 and 100");
      }
      patch.tipPresets = JSON.stringify(presets);
    }
    if (body.orderReviewMode !== undefined) {
      if (!["auto", "manual"].includes(String(body.orderReviewMode))) {
        return fail(400, "Order review mode must be auto or manual");
      }
      patch.orderReviewMode = String(body.orderReviewMode);
    }
    if (body.testingMode !== undefined) patch.testingMode = body.testingMode ? 1 : 0;
    if (body.assistantEnabled !== undefined) patch.assistantEnabled = body.assistantEnabled ? 1 : 0;
    if (body.delivery) patch.deliveryJson = JSON.stringify(body.delivery);
    if (body.split) patch.splitJson = JSON.stringify(body.split);
    if (Object.keys(patch).length) { await db.update(T.restaurants).set(patch).where(eq(T.restaurants.id, r.id)); await invalidateKnowledge(r.id); void warmTenant(r.id); }
    await audit(r.id, actor, "settings.save", "restaurant", r.id, Object.keys(patch).join(","));
    return ok({ ok: true });
  }

  if (action === "chatTranscripts") {
    return ok({ transcripts: await listTranscripts(r.id) });
  }

  if (action === "chatTranscript") {
    const t = await getTranscript(r.id, Number(body.id));
    if (!t) return fail(404, "Chat not found");
    return ok({ transcript: t });
  }

  if (action === "setupStep") {
    const setup = J<Record<string, boolean>>(r.setupJson, {});
    setup[String(body.step)] = Boolean(body.done);
    await db.update(T.restaurants).set({ setupJson: JSON.stringify(setup) }).where(eq(T.restaurants.id, r.id));
    return ok({ ok: true });
  }

  if (action === "addCategory") {
    const [c] = await db.insert(T.menuCategories).values({ restaurantId: r.id, name: String(body.name ?? "New category"), sortOrder: 99 }).returning();
    return ok({ category: c });
  }
  if (action === "deleteCategory") {
    if (!(await ownCategory(Number(body.id)))) return fail(404, "Category not found");
    await db.delete(T.menuCategories).where(eq(T.menuCategories.id, Number(body.id)));
    return ok({ ok: true });
  }
  if (action === "saveItem") {
    const v = (body.item ?? {}) as Record<string, unknown>;
    const price = numInRange(v.priceCents, 0, 10000000);
    if (price === null) return fail(400, "Price must be a valid amount of $0 or more");
    if (!Number.isFinite(Number(v.categoryId)) || !Number.isFinite(Number(v.stationId))) {
      return fail(400, "Pick a category and a station");
    }
    const vals = {
      restaurantId: r.id, categoryId: Number(v.categoryId), name: String(v.name ?? "Item"),
      description: String(v.description ?? ""), priceCents: Math.round(price),
      photoUrl: String(v.photoUrl ?? ""), allergens: JSON.stringify(v.allergens ?? []),
      spiceLevel: Number(v.spiceLevel ?? 0), stationId: Number(v.stationId),
      isAlcohol: v.isAlcohol ? 1 : 0, is86ed: v.is86ed ? 1 : 0, active: v.active === false ? 0 : 1,
      tags: JSON.stringify(v.tags ?? []),
      isChefSpecial: v.isChefSpecial ? 1 : 0,
      newUntil: v.newUntil ? Number(v.newUntil) : null,
    };
    if (!(await ownCategory(Number(v.categoryId)))) return fail(400, "Pick one of your own categories");
    const station = (await db.select().from(T.stations).where(eq(T.stations.id, Number(v.stationId))).limit(1))[0];
    if (!station || station.restaurantId !== r.id) return fail(400, "Pick one of your own stations");
    if (v.id) {
      if (!(await ownItem(Number(v.id)))) return fail(404, "Item not found");
      await db.update(T.menuItems).set(vals).where(eq(T.menuItems.id, Number(v.id)));
      await invalidateKnowledge(r.id);
      void warmTenant(r.id);
      await audit(r.id, actor, "menu.save_item", "menu_item", Number(v.id), `${vals.name} ${vals.priceCents}`);
      return ok({ ok: true, id: v.id });
    }
    const [mi] = await db.insert(T.menuItems).values(vals).returning();
    await invalidateKnowledge(r.id);
    void warmTenant(r.id);
    await audit(r.id, actor, "menu.save_item", "menu_item", mi.id, `${vals.name} ${vals.priceCents}`);
    return ok({ ok: true, id: mi.id });
  }
  if (action === "savePromotion") {
    // Scheduled menu promotions (scope §22). All ids are ownership-checked:
    // a promotion can only target this restaurant's own items/categories.
    const v = (body.promotion ?? {}) as Record<string, unknown>;
    const name = String(v.name ?? "").trim();
    if (!name) return fail(400, "Give the promotion a name");
    const targetType = v.targetType === "category" ? "category" : "item";
    let itemId: number | null = null; let categoryId: number | null = null;
    if (targetType === "item") {
      if (!(await ownItem(Number(v.itemId)))) return fail(400, "Pick one of your own dishes");
      itemId = Number(v.itemId);
    } else {
      if (!(await ownCategory(Number(v.categoryId)))) return fail(400, "Pick one of your own categories");
      categoryId = Number(v.categoryId);
    }
    const kind = v.kind === "percent" ? "percent" : "price";
    const value = numInRange(v.value, kind === "percent" ? 1 : 0, kind === "percent" ? 90 : 10000000);
    if (value === null) return fail(400, kind === "percent" ? "Percent off must be between 1 and 90" : "Special price must be a valid amount");
    const days = (Array.isArray(v.days) ? v.days : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    const dateOk = (s: unknown) => s === undefined || s === null || (typeof s === "string" && (s === "" || /^\d{4}-\d{2}-\d{2}$/.test(s)));
    if (!dateOk(v.startDate) || !dateOk(v.endDate)) return fail(400, "Dates must be YYYY-MM-DD or empty");
    const minOk = (m: unknown) => m === null || m === undefined || (Number.isInteger(Number(m)) && Number(m) >= 0 && Number(m) <= 1439);
    if (!minOk(v.startMin) || !minOk(v.endMin)) return fail(400, "Times must be minutes of day or empty");
    const hasWindow = v.startMin !== null && v.startMin !== undefined && v.endMin !== null && v.endMin !== undefined;
    if (hasWindow && Number(v.endMin) <= Number(v.startMin)) return fail(400, "The end time must be after the start time");
    const vals = {
      restaurantId: r.id, name, targetType, itemId, categoryId, kind, value: Math.round(value),
      daysJson: JSON.stringify([...new Set(days)].sort()),
      startDate: String(v.startDate ?? ""), endDate: String(v.endDate ?? ""),
      startMin: hasWindow ? Number(v.startMin) : null, endMin: hasWindow ? Number(v.endMin) : null,
      active: v.active === false ? 0 : 1,
    };
    if (v.id) {
      const existing = (await db.select().from(T.menuPromotions).where(eq(T.menuPromotions.id, Number(v.id))).limit(1))[0];
      if (!existing || existing.restaurantId !== r.id) return fail(404, "Promotion not found");
      await db.update(T.menuPromotions).set(vals).where(eq(T.menuPromotions.id, Number(v.id)));
      await invalidateKnowledge(r.id);
      void warmTenant(r.id);
      await audit(r.id, actor, "promo.save", "menu_promotion", Number(v.id), name);
      return ok({ ok: true, id: v.id });
    }
    const [mp] = await db.insert(T.menuPromotions).values({ ...vals, createdAt: now() }).returning();
    await invalidateKnowledge(r.id);
    void warmTenant(r.id);
    await audit(r.id, actor, "promo.save", "menu_promotion", mp.id, name);
    return ok({ ok: true, id: mp.id });
  }
  if (action === "deletePromotion") {
    const existing = (await db.select().from(T.menuPromotions).where(eq(T.menuPromotions.id, Number(body.id))).limit(1))[0];
    if (!existing || existing.restaurantId !== r.id) return fail(404, "Promotion not found");
    await db.delete(T.menuPromotions).where(eq(T.menuPromotions.id, Number(body.id)));
    await invalidateKnowledge(r.id);
    void warmTenant(r.id);
    await audit(r.id, actor, "promo.delete", "menu_promotion", Number(body.id), existing.name);
    return ok({ ok: true });
  }
  if (action === "saveWebPromo") {
    // Website checkout promo codes (scope §27). Code is normalized to
    // uppercase; uniqueness is per restaurant (a duplicate save against
    // another row's code is rejected).
    const v = (body.webPromo ?? {}) as Record<string, unknown>;
    const code = String(v.code ?? "").trim().toUpperCase().replace(/\s+/g, "");
    if (!/^[A-Z0-9][A-Z0-9_-]{1,23}$/.test(code)) return fail(400, "Code must be 2–24 letters, numbers, dashes or underscores");
    const kind = v.kind === "amt" ? "amt" : "pct";
    const value = numInRange(v.value, 1, kind === "pct" ? 90 : 100000);
    if (value === null) return fail(400, kind === "pct" ? "Percent off must be between 1 and 90" : "Amount off must be between $0.01 and $1,000");
    const tsOk = (x: unknown) => x === null || x === undefined || x === "" || (Number.isFinite(Number(x)) && Number(x) > 0);
    if (!tsOk(v.startsAt) || !tsOk(v.endsAt)) return fail(400, "Window dates look wrong");
    const startsAt = v.startsAt ? Math.round(Number(v.startsAt)) : null;
    const endsAt = v.endsAt ? Math.round(Number(v.endsAt)) : null;
    if (startsAt !== null && endsAt !== null && endsAt <= startsAt) return fail(400, "The end must be after the start");
    const maxUses = v.maxUses === null || v.maxUses === undefined || v.maxUses === "" ? null : numInRange(v.maxUses, 1, 1000000);
    if (v.maxUses !== null && v.maxUses !== undefined && v.maxUses !== "" && maxUses === null) return fail(400, "Max uses must be a positive number or blank");
    const dup = (await db.select().from(T.webPromos).where(eq(T.webPromos.restaurantId, r.id)))
      .find((p) => p.code === code && p.id !== Number(v.id ?? 0));
    if (dup) return fail(400, "You already have a code with that name");
    const vals = { restaurantId: r.id, code, kind, value: Math.round(value), startsAt, endsAt, maxUses, active: v.active === false ? 0 : 1 };
    if (v.id) {
      const existing = (await db.select().from(T.webPromos).where(eq(T.webPromos.id, Number(v.id))).limit(1))[0];
      if (!existing || existing.restaurantId !== r.id) return fail(404, "Code not found");
      await db.update(T.webPromos).set(vals).where(eq(T.webPromos.id, Number(v.id)));
      await audit(r.id, actor, "webpromo.save", "web_promo", Number(v.id), code);
      return ok({ ok: true, id: v.id });
    }
    const [wp] = await db.insert(T.webPromos).values({ ...vals, createdAt: now() }).returning();
    await audit(r.id, actor, "webpromo.save", "web_promo", wp.id, code);
    return ok({ ok: true, id: wp.id });
  }
  if (action === "deleteWebPromo") {
    const existing = (await db.select().from(T.webPromos).where(eq(T.webPromos.id, Number(body.id))).limit(1))[0];
    if (!existing || existing.restaurantId !== r.id) return fail(404, "Code not found");
    await db.delete(T.webPromos).where(eq(T.webPromos.id, Number(body.id)));
    await audit(r.id, actor, "webpromo.delete", "web_promo", Number(body.id), existing.code);
    return ok({ ok: true });
  }
  if (action === "createShift") {
    const staffId = Number(body.staffId);
    const startsAt = Number(body.startsAt);
    const endsAt = Number(body.endsAt);
    const target = (await db.select().from(T.staffUsers).where(eq(T.staffUsers.id, staffId)).limit(1))[0];
    if (!target || target.restaurantId !== r.id || target.active !== 1) return fail(404, "Staff member not found");
    if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt || endsAt - startsAt > 24 * 60 * 60 * 1000) return fail(400, "Shift times are invalid");
    const [shift] = await db.insert(T.shifts).values({ restaurantId: r.id, staffId, startsAt, endsAt, notes: String(body.notes ?? ""), status: "scheduled", createdBy: staff.id, createdAt: now() }).returning();
    await audit(r.id, actor, "schedule.shift_create", "shift", shift.id, `${target.name}: ${startsAt}-${endsAt}`);
    return ok({ shift });
  }
  if (action === "createPurchaseOrder") {
    const rawItems = Array.isArray(body.items) ? body.items as { itemId?: unknown; qty?: unknown }[] : [];
    if (!rawItems.length || rawItems.length > 100) return fail(400, "Add between 1 and 100 items");
    const valid: { item: typeof T.menuItems.$inferSelect; qty: number }[] = [];
    for (const line of rawItems) {
      const item = await ownItem(Number(line.itemId));
      const qty = numInRange(line.qty, 1, 100000);
      if (!item || qty === null) return fail(400, "Every purchase item must be valid");
      valid.push({ item, qty: Math.round(qty) });
    }
    const [po] = await db.insert(T.purchaseOrders).values({ restaurantId: r.id, supplier: String(body.supplier ?? ""), status: "ordered", notes: String(body.notes ?? ""), createdAt: now(), createdBy: staff.id }).returning();
    for (const line of valid) await db.insert(T.purchaseOrderItems).values({ purchaseOrderId: po.id, menuItemId: line.item.id, nameSnapshot: line.item.name, qty: line.qty });
    await audit(r.id, actor, "inventory.purchase_order_create", "purchase_order", po.id, `${valid.length} items`);
    return ok({ purchaseOrder: { ...po, items: valid.map((line) => ({ menuItemId: line.item.id, nameSnapshot: line.item.name, qty: line.qty, receivedQty: 0 })) } });
  }
  if (action === "receivePurchaseOrder") {
    const po = (await db.select().from(T.purchaseOrders).where(eq(T.purchaseOrders.id, Number(body.id))).limit(1))[0];
    if (!po || po.restaurantId !== r.id) return fail(404, "Purchase order not found");
    if (po.status === "received") return ok({ ok: true, alreadyReceived: true });
    if (!["ordered", "draft"].includes(po.status)) return fail(400, "Purchase order cannot be received");
    const lines = await db.select().from(T.purchaseOrderItems).where(eq(T.purchaseOrderItems.purchaseOrderId, po.id));
    for (const line of lines) {
      const item = await ownItem(line.menuItemId);
      if (!item) continue;
      if (item.stockQty >= 0) await db.update(T.menuItems).set({ stockQty: item.stockQty + line.qty }).where(eq(T.menuItems.id, item.id));
      await db.update(T.purchaseOrderItems).set({ receivedQty: line.qty }).where(eq(T.purchaseOrderItems.id, line.id));
    }
    const receivedAt = now();
    await db.update(T.purchaseOrders).set({ status: "received", receivedAt }).where(eq(T.purchaseOrders.id, po.id));
    await audit(r.id, actor, "inventory.purchase_order_receive", "purchase_order", po.id, `${lines.length} items received`);
    return ok({ ok: true, id: po.id, receivedAt });
  }
  if (action === "updateStock") {
    const item = await ownItem(Number(body.id));
    if (!item) return fail(404, "Item not found");
    const stockQty = numInRange(body.stockQty, 0, 100000);
    const lowStockThreshold = numInRange(body.lowStockThreshold ?? item.lowStockThreshold, 0, 100000);
    if (stockQty === null || lowStockThreshold === null) return fail(400, "Stock values must be whole numbers from 0 to 100000");
    await db.update(T.menuItems).set({ stockQty: Math.round(stockQty), lowStockThreshold: Math.round(lowStockThreshold) }).where(eq(T.menuItems.id, item.id));
    await audit(r.id, actor, "inventory.stock_update", "menu_item", item.id, `${item.name}: ${Math.round(stockQty)} on hand; alert at ${Math.round(lowStockThreshold)}`);
    return ok({ ok: true, id: item.id, stockQty: Math.round(stockQty), lowStockThreshold: Math.round(lowStockThreshold), lowStock: stockQty >= 0 && stockQty <= lowStockThreshold });
  }
  if (action === "toggle86") {
    const item = await ownItem(Number(body.id));
    if (item) {
      await db.update(T.menuItems).set({ is86ed: item.is86ed ? 0 : 1 }).where(eq(T.menuItems.id, item.id));
      await invalidateKnowledge(r.id);
      void warmTenant(r.id);
    }
    return ok({ ok: true });
  }
  if (action === "deleteItem") {
    if (!(await ownItem(Number(body.id)))) return fail(404, "Item not found");
    await db.update(T.menuItems).set({ active: 0 }).where(eq(T.menuItems.id, Number(body.id)));
    await invalidateKnowledge(r.id);
    void warmTenant(r.id);
    return ok({ ok: true });
  }
  if (action === "addModifierGroup") {
    if (!(await ownItem(Number(body.itemId)))) return fail(404, "Item not found");
    const maxPicksRaw = numInRange(body.maxPicks ?? 1, 1, 20);
    if (maxPicksRaw === null) return fail(400, "Max picks must be between 1 and 20");
    const opts = (Array.isArray(body.options) ? body.options : []) as { name: string; priceDeltaCents: number }[];
    if (opts.length > 30) return fail(400, "Too many options in one group");
    for (const opt of opts) {
      if (numInRange(opt.priceDeltaCents ?? 0, -100000, 100000) === null) {
        return fail(400, "Option price changes must be within ±$1,000");
      }
    }
    const [grp] = await db.insert(T.modifierGroups).values({
      itemId: Number(body.itemId), name: String(body.name ?? "Options"),
      required: body.required ? 1 : 0, minPicks: body.required ? 1 : 0, maxPicks: Math.round(maxPicksRaw),
    }).returning();
    for (const opt of opts) {
      await db.insert(T.modifiers).values({ groupId: grp.id, name: String(opt.name ?? "Option"), priceDeltaCents: Math.round(Number(opt.priceDeltaCents ?? 0)) });
    }
    await audit(r.id, actor, "menu.modifier_group", "menu_item", Number(body.itemId), String(body.name ?? "Options"));
    return ok({ group: grp });
  }
  if (action === "deleteModifierGroup") {
    const grp = (await db.select().from(T.modifierGroups).where(eq(T.modifierGroups.id, Number(body.id))).limit(1))[0];
    if (!grp || !(await ownItem(grp.itemId))) return fail(404, "Option group not found");
    await db.delete(T.modifiers).where(eq(T.modifiers.groupId, Number(body.id)));
    await db.delete(T.modifierGroups).where(eq(T.modifierGroups.id, Number(body.id)));
    return ok({ ok: true });
  }

  if (action === "addTable") {
    const label = String(body.label ?? "");
    if (!label) return fail(400, "Label required");
    const [t] = await db.insert(T.diningTables).values({
      restaurantId: r.id, label, seats: Number(body.seats ?? 4), section: String(body.section ?? "Dining room"),
      qrToken: qrTokenFor(label),
    }).returning();
    await audit(r.id, actor, "table.add", "dining_table", t.id, label);
    return ok({ table: t });
  }
  if (action === "deleteTable") {
    if (!(await ownTable(Number(body.id)))) return fail(404, "Table not found");
    await db.update(T.diningTables).set({ active: 0 }).where(eq(T.diningTables.id, Number(body.id)));
    return ok({ ok: true });
  }
  if (action === "saveTableLayout") {
    // Floor plan (scope §14): positions are percentages of the section
    // zone. Every id must be one of this restaurant's own tables.
    const rows = Array.isArray(body.tables) ? body.tables as { id?: unknown; posX?: unknown; posY?: unknown; shape?: unknown }[] : [];
    if (rows.length === 0 || rows.length > 200) return fail(400, "Nothing to save");
    for (const row of rows) {
      const t = await ownTable(Number(row.id));
      if (!t) return fail(404, "Table not found");
      const x = Number(row.posX), y = Number(row.posY);
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 100 || y < 0 || y > 100) {
        return fail(400, "Table positions must be percentages between 0 and 100");
      }
      const shape = ["rect", "round", "square"].includes(String(row.shape)) ? String(row.shape) : "rect";
      await db.update(T.diningTables).set({ posX: x, posY: y, shape }).where(eq(T.diningTables.id, t.id));
    }
    await audit(r.id, actor, "floor.layout_save", "restaurant", r.id, `${rows.length} tables placed`);
    return ok({ ok: true, saved: rows.length });
  }
  if (action === "rotateToken") {
    const t = await ownTable(Number(body.id));
    if (!t) return fail(404, "Table not found");
    const nt = qrTokenFor(t.label);
    await db.update(T.diningTables).set({ qrToken: nt }).where(eq(T.diningTables.id, t.id));
    await audit(r.id, actor, "table.rotate_token", "dining_table", t.id, "");
    return ok({ qrToken: nt });
  }

  if (action === "addStaff") {
    const pin = String(body.pin ?? "");
    if (!/^\d{4,6}$/.test(pin)) return fail(400, "PIN must be 4–6 digits");
    const role = String(body.role ?? "server");
    if (!STAFF_ROLES.includes(role)) return fail(400, "Unknown role");
    // PINs are salted hashes: duplicate detection compares against each
    // row of THIS restaurant (sign-in is tenant-scoped, so a PIN only has
    // to be unique within the tenant).
    const all = await db.select().from(T.staffUsers).where(eq(T.staffUsers.restaurantId, r.id));
    if (all.some((x) => pinMatches(x.pinHash, pin))) return fail(400, "That PIN is already in use at your restaurant");
    const [u] = await db.insert(T.staffUsers).values({
      restaurantId: r.id, name: String(body.name ?? "Staff"), role, pinHash: pinHash(pin), active: 1,
    }).returning();
    await audit(r.id, actor, "staff.add", "staff_user", u.id, `${u.name} (${role})`);
    const { pinHash: _p, passwordHash: _w, ...safe } = u;
    return ok({ staff: safe });
  }
  if (action === "deactivateStaff") {
    if (Number(body.id) === staff.id) return fail(400, "You cannot deactivate your own sign-in");
    const target = (await db.select().from(T.staffUsers).where(eq(T.staffUsers.id, Number(body.id))).limit(1))[0];
    if (!target || target.restaurantId !== r.id) return fail(404, "Staff member not found");
    await db.update(T.staffUsers).set({ active: 0 }).where(eq(T.staffUsers.id, Number(body.id)));
    await audit(r.id, actor, "staff.deactivate", "staff_user", Number(body.id), "");
    return ok({ ok: true });
  }

  if (action === "addScreen") {
    const code = pairingCode();
    const [sc] = await db.insert(T.screens).values({
      restaurantId: r.id, name: String(body.name ?? "New screen"), role: String(body.role ?? "staff"),
      code, status: "pending", createdAt: now(),
    }).returning();
    await audit(r.id, actor, "screen.add", "screen", sc.id, sc.name);
    return ok({ screen: sc });
  }
  if (action === "pairThisDevice") {
    // One-step pairing for the browser the owner is signed in on (scope
    // §21): creates the screen record already paired and issues THIS
    // browser its device credential, so staff PINs work here immediately.
    const [sc] = await db.insert(T.screens).values({
      restaurantId: r.id, name: String(body.name ?? "This device"), role: "staff",
      code: pairingCode(), status: "paired", createdAt: now(), lastSeenAt: now(),
    }).returning();
    await issueDeviceCredential({ restaurantId: r.id, screenId: sc.id, name: sc.name, role: sc.role });
    await audit(r.id, actor, "screen.pair_this_device", "screen", sc.id, sc.name);
    return ok({ screen: sc });
  }
  if (action === "revokeScreen") {
    // Revoking kills the device's credential immediately (scope §21): its
    // staff PINs stop working until the device is paired again.
    const sc = (await db.select().from(T.screens).where(eq(T.screens.id, Number(body.id))).limit(1))[0];
    if (!sc || sc.restaurantId !== r.id) return fail(404, "Screen not found");
    await revokeDevicesForScreen(sc.id);
    await db.update(T.screens).set({ status: "revoked" }).where(eq(T.screens.id, sc.id));
    await audit(r.id, actor, "screen.revoke", "screen", sc.id, sc.name);
    return ok({ ok: true });
  }
  if (action === "removeScreen") {
    const sc = (await db.select().from(T.screens).where(eq(T.screens.id, Number(body.id))).limit(1))[0];
    if (!sc || sc.restaurantId !== r.id) return fail(404, "Screen not found");
    await revokeDevicesForScreen(sc.id);
    await db.delete(T.screens).where(eq(T.screens.id, Number(body.id)));
    await audit(r.id, actor, "screen.remove", "screen", Number(body.id), "");
    return ok({ ok: true });
  }

  /* ---- Custom domain (scope §20) ---- */
  if (action === "setDomain") {
    const domain = normaliseDomain(String(body.domain ?? ""));
    if (!domain) return fail(400, "That doesn't look like a domain — enter something like order.yourrestaurant.ca");
    if (domain === r.customDomain && r.domainVerified === 1) return ok({ ok: true, domain, verified: true });
    const clash = (await db.select().from(T.restaurants).where(eq(T.restaurants.customDomain, domain)).limit(1))[0];
    if (clash && clash.id !== r.id) return fail(409, "That domain is already claimed by another restaurant");
    const tok = token(12);
    await db.update(T.restaurants).set({ customDomain: domain, domainVerified: 0, domainToken: tok }).where(eq(T.restaurants.id, r.id));
    await audit(r.id, actor, "domain.set", "restaurant", r.id, domain);
    return ok({ ok: true, domain, verified: false, token: tok });
  }
  if (action === "verifyDomain") {
    if (!r.customDomain || !r.domainToken) return fail(400, "Set your domain first");
    const verified = await verifyDomainToken(r.customDomain, r.domainToken);
    if (!verified) {
      return fail(400, "We couldn't find the verification record yet. DNS can take a few minutes — check the TXT record is exactly right and try again.");
    }
    await db.update(T.restaurants).set({ domainVerified: 1 }).where(eq(T.restaurants.id, r.id));
    await audit(r.id, actor, "domain.verified", "restaurant", r.id, r.customDomain);
    return ok({ ok: true, domain: r.customDomain, verified: true });
  }
  if (action === "removeDomain") {
    await db.update(T.restaurants).set({ customDomain: "", domainVerified: 0, domainToken: "" }).where(eq(T.restaurants.id, r.id));
    await audit(r.id, actor, "domain.remove", "restaurant", r.id, r.customDomain);
    return ok({ ok: true });
  }

  /* ---- Featured promotion (scope §20) ---- */
  if (action === "buyPromotion") {
    const plan = PROMOTION_PLANS.find((p) => p.days === Number(body.days));
    if (!plan) return fail(400, "Pick a 7-day or 30-day Featured plan");
    if (r.listed !== 1) return fail(400, "Turn on your marketplace listing first — a Featured placement promotes your public listing");
    const pay = await createPayment({ amountCents: plan.amountCents, method: "card", cardToken: body.cardToken as string | undefined });
    if (pay.status !== "succeeded") return fail(402, pay.message);
    const [p] = await db.insert(T.payments).values({
      restaurantId: r.id, sessionId: null, orderId: null, provider: "sim-card",
      amountCents: plan.amountCents, tipCents: 0, status: "succeeded",
      idempotencyKey: `promo-${r.id}-${token(9)}`, createdAt: now(),
    }).returning();
    // Touching windows extend (the LocalEvents rule): a new boost bought
    // while one is live starts when the current one ends.
    const current = await activePromotion(r.id);
    const startsAt = current ? current.endsAt : now();
    const [promo] = await db.insert(T.promotions).values({
      restaurantId: r.id, planDays: plan.days, amountCents: plan.amountCents, status: "active",
      startsAt, endsAt: startsAt + plan.days * 24 * 3600 * 1000, paymentId: p.id, createdAt: now(),
    }).returning();
    await audit(r.id, actor, "promotion.buy", "promotion", promo.id, `${plan.days}d $${(plan.amountCents / 100).toFixed(2)} (simulated payment)`);
    return ok({ promotion: { id: promo.id, planDays: promo.planDays, amountCents: promo.amountCents, startsAt: promo.startsAt, endsAt: promo.endsAt } });
  }
  if (action === "cancelPromotion") {
    const promo = (await db.select().from(T.promotions).where(eq(T.promotions.id, Number(body.id))).limit(1))[0];
    if (!promo || promo.restaurantId !== r.id) return fail(404, "Promotion not found");
    await db.update(T.promotions).set({ status: "cancelled" }).where(eq(T.promotions.id, promo.id));
    await audit(r.id, actor, "promotion.cancel", "promotion", promo.id, "");
    return ok({ ok: true });
  }

  return fail(400, "Unknown action");
}
