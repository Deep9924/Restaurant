import { NextRequest, NextResponse } from "next/server";
import { eq, and, gte, inArray } from "drizzle-orm";
import { ensureSeeded, getDb, tables as T } from "@/lib/db";
import { J, now, pinHash, pinMatches, qrTokenFor, pairingCode, dayStartInTimezone, numInRange } from "@/lib/core";
import { currentStaff } from "@/lib/auth";
import { getRestaurant, menuFull, audit } from "@/lib/service";

const STAFF_ROLES = ["owner", "manager", "server", "kitchen"];

async function guard() {
  await ensureSeeded();
  const staff = await currentStaff();
  if (!staff) return { err: NextResponse.json({ error: "Sign in first" }, { status: 401 }) };
  // Owner-only (scope §§2–3): menu, settings, tax, staff/roles, tables and
  // QR tokens are the owner's. Managers run the floor via the staff API.
  if (staff.role !== "owner") return { err: NextResponse.json({ error: "Owner only" }, { status: 403 }) };
  return { staff };
}

export async function GET() {
  const g = await guard(); if (g.err) return g.err;
  const r = await getRestaurant();
  const db = getDb();
  const items = await db.select().from(T.menuItems).where(eq(T.menuItems.restaurantId, r.id)).orderBy(T.menuItems.sortOrder);
  // Same assembly the guest/staff/web routes use (menuFull) — one source of
  // truth for the menu shape. Soft-deleted (inactive) items drop off the
  // owner's list too, which matches delete being a removal.
  const menu = await menuFull(r.id);
  const tables = await db.select().from(T.diningTables).where(eq(T.diningTables.restaurantId, r.id)).orderBy(T.diningTables.id);
  const staffRows = (await db.select().from(T.staffUsers).where(eq(T.staffUsers.restaurantId, r.id)))
    .map(({ pinHash: _p, passwordHash: _w, ...rest }) => rest);
  const scr = await db.select().from(T.screens).where(eq(T.screens.restaurantId, r.id)).orderBy(T.screens.id);
  const stations = await db.select().from(T.stations).where(eq(T.stations.restaurantId, r.id)).orderBy(T.stations.sortOrder);
  // Daily report: "today" is the restaurant's day, in its own timezone —
  // not the server's.
  const dayStartMs = dayStartInTimezone(r.timezone || "America/Regina");
  const todaysOrders = await db.select().from(T.orders).where(gte(T.orders.createdAt, dayStartMs));
  const todaysPays = await db.select().from(T.payments).where(and(gte(T.payments.createdAt, dayStartMs), eq(T.payments.status, "succeeded")));
  const anyPay = await db.select({ id: T.payments.id }).from(T.payments).where(eq(T.payments.status, "succeeded")).limit(1);
  const salesCents = todaysPays.reduce((a, p) => a + p.amountCents, 0);
  const tipsCents = todaysPays.reduce((a, p) => a + p.tipCents, 0);
  const byKind: Record<string, number> = {};
  for (const o of todaysOrders) byKind[o.kind] = (byKind[o.kind] ?? 0) + 1;
  const rewardsIssued = (await db.select().from(T.rewards)).length;
  const auditRows = await db.select().from(T.auditLog).where(eq(T.auditLog.restaurantId, r.id)).orderBy(T.auditLog.id).limit(50);
  const setup = J<Record<string, boolean>>(r.setupJson, {});
  const setupDerived = {
    business: Boolean(r.address), branding: Boolean(r.coverUrl),
    floor: tables.length > 0, perimeter: Boolean(r.perimeterLat),
    menu: items.length >= 5, tablesQr: tables.length > 0,
    staff: staffRows.length >= 2, payments: Boolean(setup.payments) || anyPay.length > 0,
    testRun: todaysPays.length > 0 || Boolean(setup.testRun), goLive: Boolean(setup.goLive),
  };
  return NextResponse.json({
    restaurant: { ...r, tipPresets: J(r.tipPresets, [10, 15, 18, 20]), delivery: J(r.deliveryJson, {}), split: J(r.splitJson, { allowed: true }) },
    menu, tables, staff: staffRows, screens: scr, stations,
    report: { ordersToday: todaysOrders.length, salesCents, tipsCents, paymentsToday: todaysPays.length, byKind, rewardsIssued },
    setup: setupDerived, audit: auditRows.slice(-20).reverse(),
  });
}

export async function POST(req: NextRequest) {
  try {
    return await postInner(req);
  } catch (e) {
    console.error("owner POST failed", e);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}

async function postInner(req: NextRequest) {
  const g = await guard(); if (g.err) return g.err;
  const staff = g.staff!;
  const r = await getRestaurant();
  const db = getDb();
  const body = await req.json().catch(() => ({}));
  const action = String(body.action ?? "");
  const actor = `${staff.name} (${staff.role})`;

  if (action === "saveSettings") {
    const patch: Record<string, unknown> = {};
    for (const k of ["name", "tagline", "address", "primaryColor", "accentColor", "coverUrl", "reviewUrl", "perimeterLat", "perimeterLng"]) {
      if (typeof body[k] === "string") patch[k] = body[k];
    }
    for (const k of ["gstBps", "pstBps", "liquorBps"] as const) {
      if (body[k] !== undefined) {
        const v = numInRange(body[k], 0, 10000);
        if (v === null) return NextResponse.json({ error: "Tax rates must be between 0 and 10000 basis points" }, { status: 400 });
        patch[k] = Math.round(v);
      }
    }
    if (body.perimeterRadiusM !== undefined) {
      const v = numInRange(body.perimeterRadiusM, 10, 2000);
      if (v === null) return NextResponse.json({ error: "Perimeter radius must be between 10 and 2000 metres" }, { status: 400 });
      patch.perimeterRadiusM = Math.round(v);
    }
    if (Array.isArray(body.tipPresets)) {
      const presets = body.tipPresets.map(Number);
      if (presets.length > 6 || presets.some((p: number) => !Number.isFinite(p) || p < 0 || p > 100)) {
        return NextResponse.json({ error: "Tip presets must be percentages between 0 and 100" }, { status: 400 });
      }
      patch.tipPresets = JSON.stringify(presets);
    }
    if (body.delivery) patch.deliveryJson = JSON.stringify(body.delivery);
    if (body.split) patch.splitJson = JSON.stringify(body.split);
    if (Object.keys(patch).length) await db.update(T.restaurants).set(patch).where(eq(T.restaurants.id, r.id));
    await audit(r.id, actor, "settings.save", "restaurant", r.id, Object.keys(patch).join(","));
    return NextResponse.json({ ok: true });
  }

  if (action === "setupStep") {
    const setup = J<Record<string, boolean>>(r.setupJson, {});
    setup[String(body.step)] = Boolean(body.done);
    await db.update(T.restaurants).set({ setupJson: JSON.stringify(setup) }).where(eq(T.restaurants.id, r.id));
    return NextResponse.json({ ok: true });
  }

  if (action === "addCategory") {
    const [c] = await db.insert(T.menuCategories).values({ restaurantId: r.id, name: String(body.name ?? "New category"), sortOrder: 99 }).returning();
    return NextResponse.json({ category: c });
  }
  if (action === "deleteCategory") {
    await db.delete(T.menuCategories).where(eq(T.menuCategories.id, Number(body.id)));
    return NextResponse.json({ ok: true });
  }
  if (action === "saveItem") {
    const v = body.item ?? {};
    const price = numInRange(v.priceCents, 0, 10000000);
    if (price === null) return NextResponse.json({ error: "Price must be a valid amount of $0 or more" }, { status: 400 });
    if (!Number.isFinite(Number(v.categoryId)) || !Number.isFinite(Number(v.stationId))) {
      return NextResponse.json({ error: "Pick a category and a station" }, { status: 400 });
    }
    const vals = {
      restaurantId: r.id, categoryId: Number(v.categoryId), name: String(v.name ?? "Item"),
      description: String(v.description ?? ""), priceCents: Math.round(price),
      photoUrl: String(v.photoUrl ?? ""), allergens: JSON.stringify(v.allergens ?? []),
      spiceLevel: Number(v.spiceLevel ?? 0), stationId: Number(v.stationId),
      isAlcohol: v.isAlcohol ? 1 : 0, is86ed: v.is86ed ? 1 : 0, active: v.active === false ? 0 : 1,
      tags: JSON.stringify(v.tags ?? []),
    };
    if (v.id) {
      await db.update(T.menuItems).set(vals).where(eq(T.menuItems.id, Number(v.id)));
      await audit(r.id, actor, "menu.save_item", "menu_item", Number(v.id), `${vals.name} ${vals.priceCents}`);
      return NextResponse.json({ ok: true, id: v.id });
    }
    const [mi] = await db.insert(T.menuItems).values(vals).returning();
    await audit(r.id, actor, "menu.save_item", "menu_item", mi.id, `${vals.name} ${vals.priceCents}`);
    return NextResponse.json({ ok: true, id: mi.id });
  }
  if (action === "toggle86") {
    const item = (await db.select().from(T.menuItems).where(eq(T.menuItems.id, Number(body.id))).limit(1))[0];
    if (item) await db.update(T.menuItems).set({ is86ed: item.is86ed ? 0 : 1 }).where(eq(T.menuItems.id, item.id));
    return NextResponse.json({ ok: true });
  }
  if (action === "deleteItem") {
    await db.update(T.menuItems).set({ active: 0 }).where(eq(T.menuItems.id, Number(body.id)));
    return NextResponse.json({ ok: true });
  }
  if (action === "addModifierGroup") {
    const maxPicksRaw = numInRange(body.maxPicks ?? 1, 1, 20);
    if (maxPicksRaw === null) return NextResponse.json({ error: "Max picks must be between 1 and 20" }, { status: 400 });
    const opts = (Array.isArray(body.options) ? body.options : []) as { name: string; priceDeltaCents: number }[];
    if (opts.length > 30) return NextResponse.json({ error: "Too many options in one group" }, { status: 400 });
    for (const opt of opts) {
      if (numInRange(opt.priceDeltaCents ?? 0, -100000, 100000) === null) {
        return NextResponse.json({ error: "Option price changes must be within ±$1,000" }, { status: 400 });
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
    return NextResponse.json({ group: grp });
  }
  if (action === "deleteModifierGroup") {
    await db.delete(T.modifiers).where(eq(T.modifiers.groupId, Number(body.id)));
    await db.delete(T.modifierGroups).where(eq(T.modifierGroups.id, Number(body.id)));
    return NextResponse.json({ ok: true });
  }

  if (action === "addTable") {
    const label = String(body.label ?? "");
    if (!label) return NextResponse.json({ error: "Label required" }, { status: 400 });
    const [t] = await db.insert(T.diningTables).values({
      restaurantId: r.id, label, seats: Number(body.seats ?? 4), section: String(body.section ?? "Dining room"),
      qrToken: qrTokenFor(label),
    }).returning();
    await audit(r.id, actor, "table.add", "dining_table", t.id, label);
    return NextResponse.json({ table: t });
  }
  if (action === "deleteTable") {
    await db.update(T.diningTables).set({ active: 0 }).where(eq(T.diningTables.id, Number(body.id)));
    return NextResponse.json({ ok: true });
  }
  if (action === "rotateToken") {
    const t = (await db.select().from(T.diningTables).where(eq(T.diningTables.id, Number(body.id))).limit(1))[0];
    if (!t) return NextResponse.json({ error: "Table not found" }, { status: 404 });
    const nt = qrTokenFor(t.label);
    await db.update(T.diningTables).set({ qrToken: nt }).where(eq(T.diningTables.id, t.id));
    await audit(r.id, actor, "table.rotate_token", "dining_table", t.id, "");
    return NextResponse.json({ qrToken: nt });
  }

  if (action === "addStaff") {
    const pin = String(body.pin ?? "");
    if (!/^\d{4,6}$/.test(pin)) return NextResponse.json({ error: "PIN must be 4–6 digits" }, { status: 400 });
    const role = String(body.role ?? "server");
    if (!STAFF_ROLES.includes(role)) return NextResponse.json({ error: "Unknown role" }, { status: 400 });
    // PINs are salted hashes: duplicate detection compares against each row.
    const all = await db.select().from(T.staffUsers);
    if (all.some((x) => pinMatches(x.pinHash, pin))) return NextResponse.json({ error: "That PIN is already in use" }, { status: 400 });
    const [u] = await db.insert(T.staffUsers).values({
      restaurantId: r.id, name: String(body.name ?? "Staff"), role, pinHash: pinHash(pin), active: 1,
    }).returning();
    await audit(r.id, actor, "staff.add", "staff_user", u.id, `${u.name} (${role})`);
    const { pinHash: _p, passwordHash: _w, ...safe } = u;
    return NextResponse.json({ staff: safe });
  }
  if (action === "deactivateStaff") {
    if (Number(body.id) === staff.id) return NextResponse.json({ error: "You cannot deactivate your own sign-in" }, { status: 400 });
    await db.update(T.staffUsers).set({ active: 0 }).where(eq(T.staffUsers.id, Number(body.id)));
    await audit(r.id, actor, "staff.deactivate", "staff_user", Number(body.id), "");
    return NextResponse.json({ ok: true });
  }

  if (action === "addScreen") {
    const code = pairingCode();
    const [sc] = await db.insert(T.screens).values({
      restaurantId: r.id, name: String(body.name ?? "New screen"), role: String(body.role ?? "staff"),
      code, status: "pending", createdAt: now(),
    }).returning();
    await audit(r.id, actor, "screen.add", "screen", sc.id, sc.name);
    return NextResponse.json({ screen: sc });
  }
  if (action === "removeScreen") {
    await db.delete(T.screens).where(eq(T.screens.id, Number(body.id)));
    await audit(r.id, actor, "screen.remove", "screen", Number(body.id), "");
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
