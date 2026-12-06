import { NextRequest, NextResponse } from "next/server";
import { eq, and, gte, inArray } from "drizzle-orm";
import { ensureSeeded, getDb, tables as T } from "@/lib/db";
import { J, now, pinHash, token } from "@/lib/core";
import { currentStaff } from "@/lib/auth";
import { getRestaurant, audit } from "@/lib/service";

async function guard() {
  await ensureSeeded();
  const staff = await currentStaff();
  if (!staff) return { err: NextResponse.json({ error: "Sign in first" }, { status: 401 }) };
  if (!["owner", "manager"].includes(staff.role)) return { err: NextResponse.json({ error: "Owner or manager only" }, { status: 403 }) };
  return { staff };
}

export async function GET() {
  const g = await guard(); if (g.err) return g.err;
  const r = await getRestaurant();
  const db = getDb();
  const cats = await db.select().from(T.menuCategories).where(eq(T.menuCategories.restaurantId, r.id)).orderBy(T.menuCategories.sortOrder);
  const items = await db.select().from(T.menuItems).where(eq(T.menuItems.restaurantId, r.id)).orderBy(T.menuItems.sortOrder);
  const groups = await db.select().from(T.modifierGroups);
  const mods = await db.select().from(T.modifiers);
  const menu = cats.map((c) => ({
    ...c, items: items.filter((i) => i.categoryId === c.id).map((i) => ({
      ...i, allergens: J(i.allergens, []), tags: J(i.tags, []),
      modifierGroups: groups.filter((gr) => gr.itemId === i.id).map((gr) => ({ ...gr, options: mods.filter((m) => m.groupId === gr.id) })),
    })),
  }));
  const tables = await db.select().from(T.diningTables).where(eq(T.diningTables.restaurantId, r.id)).orderBy(T.diningTables.id);
  const staffRows = (await db.select().from(T.staffUsers).where(eq(T.staffUsers.restaurantId, r.id)))
    .map(({ pinHash: _p, passwordHash: _w, ...rest }) => rest);
  const scr = await db.select().from(T.screens).where(eq(T.screens.restaurantId, r.id)).orderBy(T.screens.id);
  const stations = await db.select().from(T.stations).where(eq(T.stations.restaurantId, r.id)).orderBy(T.stations.sortOrder);
  // Daily report (today, restaurant-local approximated by server local day)
  const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
  const todaysOrders = await db.select().from(T.orders).where(gte(T.orders.createdAt, dayStart.getTime()));
  const todaysPays = await db.select().from(T.payments).where(and(gte(T.payments.createdAt, dayStart.getTime()), eq(T.payments.status, "succeeded")));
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
    staff: staffRows.length >= 2, payments: Boolean(setup.payments),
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
    if (Number.isFinite(body.gstBps)) patch.gstBps = Number(body.gstBps);
    if (Number.isFinite(body.pstBps)) patch.pstBps = Number(body.pstBps);
    if (Number.isFinite(body.liquorBps)) patch.liquorBps = Number(body.liquorBps);
    if (Number.isFinite(body.perimeterRadiusM)) patch.perimeterRadiusM = Number(body.perimeterRadiusM);
    if (Array.isArray(body.tipPresets)) patch.tipPresets = JSON.stringify(body.tipPresets.map(Number));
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
    const vals = {
      restaurantId: r.id, categoryId: Number(v.categoryId), name: String(v.name ?? "Item"),
      description: String(v.description ?? ""), priceCents: Math.round(Number(v.priceCents ?? 0)),
      photoUrl: String(v.photoUrl ?? ""), allergens: JSON.stringify(v.allergens ?? []),
      spiceLevel: Number(v.spiceLevel ?? 0), stationId: Number(v.stationId),
      isAlcohol: v.isAlcohol ? 1 : 0, is86ed: v.is86ed ? 1 : 0, active: v.active === false ? 0 : 1,
      tags: JSON.stringify(v.tags ?? []),
    };
    if (v.id) { await db.update(T.menuItems).set(vals).where(eq(T.menuItems.id, Number(v.id))); return NextResponse.json({ ok: true, id: v.id }); }
    const [mi] = await db.insert(T.menuItems).values(vals).returning();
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
    const [grp] = await db.insert(T.modifierGroups).values({
      itemId: Number(body.itemId), name: String(body.name ?? "Options"),
      required: body.required ? 1 : 0, minPicks: body.required ? 1 : 0, maxPicks: Number(body.maxPicks ?? 1),
    }).returning();
    for (const opt of (body.options ?? []) as { name: string; priceDeltaCents: number }[]) {
      await db.insert(T.modifiers).values({ groupId: grp.id, name: opt.name, priceDeltaCents: Math.round(Number(opt.priceDeltaCents ?? 0)) });
    }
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
      qrToken: `eo7-${label.toLowerCase().replace(/[^a-z0-9]/g, "")}-${token(3).toLowerCase()}`,
    }).returning();
    return NextResponse.json({ table: t });
  }
  if (action === "deleteTable") {
    await db.update(T.diningTables).set({ active: 0 }).where(eq(T.diningTables.id, Number(body.id)));
    return NextResponse.json({ ok: true });
  }
  if (action === "rotateToken") {
    const t = (await db.select().from(T.diningTables).where(eq(T.diningTables.id, Number(body.id))).limit(1))[0];
    if (!t) return NextResponse.json({ error: "Table not found" }, { status: 404 });
    const nt = `eo7-${t.label.toLowerCase().replace(/[^a-z0-9]/g, "")}-${token(3).toLowerCase()}`;
    await db.update(T.diningTables).set({ qrToken: nt }).where(eq(T.diningTables.id, t.id));
    await audit(r.id, actor, "table.rotate_token", "dining_table", t.id, "");
    return NextResponse.json({ qrToken: nt });
  }

  if (action === "addStaff") {
    const pin = String(body.pin ?? "");
    if (!/^\d{4,6}$/.test(pin)) return NextResponse.json({ error: "PIN must be 4–6 digits" }, { status: 400 });
    const dupe = await db.select().from(T.staffUsers).where(eq(T.staffUsers.pinHash, pinHash(pin))).limit(1);
    if (dupe.length) return NextResponse.json({ error: "That PIN is already in use" }, { status: 400 });
    const [u] = await db.insert(T.staffUsers).values({
      restaurantId: r.id, name: String(body.name ?? "Staff"), role: String(body.role ?? "server"), pinHash: pinHash(pin), active: 1,
    }).returning();
    const { pinHash: _p, passwordHash: _w, ...safe } = u;
    return NextResponse.json({ staff: safe });
  }
  if (action === "deactivateStaff") {
    await db.update(T.staffUsers).set({ active: 0 }).where(eq(T.staffUsers.id, Number(body.id)));
    return NextResponse.json({ ok: true });
  }

  if (action === "addScreen") {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const [sc] = await db.insert(T.screens).values({
      restaurantId: r.id, name: String(body.name ?? "New screen"), role: String(body.role ?? "staff"),
      code, status: "pending", createdAt: now(),
    }).returning();
    return NextResponse.json({ screen: sc });
  }
  if (action === "removeScreen") {
    await db.delete(T.screens).where(eq(T.screens.id, Number(body.id)));
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
