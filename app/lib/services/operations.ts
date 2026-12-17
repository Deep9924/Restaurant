import { and, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { now } from "@/lib/core/time";
import { token } from "@/lib/core/crypto";
import { ok, fail, type SvcResult } from "@/lib/api/respond";
import { audit } from "@/lib/services/audit";
import type { StaffSafe } from "@/lib/services/auth";

const manager = (staff: StaffSafe) => ["owner", "manager"].includes(staff.role);
const ownGuest = async (restaurantId: number, id: number) => {
  const row = (await getDb().select().from(T.retentionGuests).where(eq(T.retentionGuests.id, id)).limit(1))[0];
  return row && row.restaurantId === restaurantId ? row : null;
};

export async function operationsView(staff: StaffSafe) {
  const db = getDb(); const restaurantId = staff.restaurantId;
  const [reservations, waitlist, guests, guestNotes, integrations, shifts, entries, orders, payments] = await Promise.all([
    db.select().from(T.reservations).where(eq(T.reservations.restaurantId, restaurantId)).orderBy(T.reservations.startsAt),
    db.select().from(T.waitlistEntries).where(eq(T.waitlistEntries.restaurantId, restaurantId)).orderBy(T.waitlistEntries.joinedAt),
    db.select().from(T.retentionGuests).where(eq(T.retentionGuests.restaurantId, restaurantId)).orderBy(T.retentionGuests.createdAt),
    db.select().from(T.guestNotes).where(eq(T.guestNotes.restaurantId, restaurantId)).orderBy(T.guestNotes.createdAt),
    db.select().from(T.posIntegrations).where(eq(T.posIntegrations.restaurantId, restaurantId)).orderBy(T.posIntegrations.provider),
    db.select().from(T.shifts).where(eq(T.shifts.restaurantId, restaurantId)).orderBy(T.shifts.startsAt),
    db.select().from(T.timeEntries).where(eq(T.timeEntries.restaurantId, restaurantId)).orderBy(T.timeEntries.clockInAt),
    db.select().from(T.orders).where(eq(T.orders.restaurantId, restaurantId)).orderBy(T.orders.createdAt),
    db.select().from(T.payments).where(and(eq(T.payments.restaurantId, restaurantId), eq(T.payments.status, "succeeded"))).orderBy(T.payments.createdAt),
  ]);
  const revenue = payments.reduce((sum, p) => sum + p.amountCents, 0);
  const tips = payments.reduce((sum, p) => sum + p.tipCents, 0);
  const completedOrders = orders.filter((o) => ["served", "completed"].includes(o.status));
  const averageOrderCents = completedOrders.length ? Math.round(completedOrders.reduce((sum, o) => sum + o.subtotalCents + o.taxCents, 0) / completedOrders.length) : 0;
  const laborMs = entries.reduce((sum, e) => sum + Math.max(0, (e.clockOutAt ?? now()) - e.clockInAt), 0);
  const reservationsByStatus = reservations.reduce<Record<string, number>>((out, r) => { out[r.status] = (out[r.status] ?? 0) + 1; return out; }, {});
  return { reservations, waitlist, guests, guestNotes, integrations, shifts, timeEntries: entries, report: { orders: orders.length, completedOrders: completedOrders.length, revenueCents: revenue, tipsCents: tips, averageOrderCents, laborHours: Number((laborMs / 3600000).toFixed(2)), reservationsByStatus }, adapters: { square: "ready", clover: "ready", toast: "partner-gated" } };
}

export async function operationsAction(staff: StaffSafe, body: Record<string, unknown>): Promise<SvcResult> {
  const db = getDb(); const restaurantId = staff.restaurantId; const action = String(body.action ?? ""); const actor = `${staff.name} (${staff.role})`;
  if (["createReservation", "updateReservation", "cancelReservation", "seatWaitlist", "saveGuest", "addGuestNote", "configureIntegration", "syncIntegration", "updateShift", "cancelShift", "createShift", "exportReport", "createLocationGroup"].includes(action) && !manager(staff)) return fail(403, "Manager or owner access required");
  if (action === "createReservation") {
    const guestName = String(body.guestName ?? "").trim(); const startsAt = Number(body.startsAt); const partySize = Number(body.partySize ?? 2);
    if (!guestName || !Number.isFinite(startsAt) || !Number.isInteger(partySize) || partySize < 1 || partySize > 30) return fail(400, "Guest, time, and party size are required");
    const conflict = await db.select().from(T.reservations).where(and(eq(T.reservations.restaurantId, restaurantId), eq(T.reservations.status, "booked"), gte(T.reservations.startsAt, startsAt - 90 * 60000), lte(T.reservations.startsAt, startsAt + 90 * 60000)));
    if (conflict.length >= 20) return fail(409, "That time is at capacity");
    const [reservation] = await db.insert(T.reservations).values({ restaurantId, guestName, phone: body.phone ? String(body.phone) : null, email: body.email ? String(body.email) : null, partySize, startsAt, notes: String(body.notes ?? ""), tableId: body.tableId ? Number(body.tableId) : null, createdBy: staff.id, createdAt: now() }).returning();
    await audit(restaurantId, actor, "reservation.create", "reservation", reservation.id, guestName); return ok({ reservation });
  }
  if (action === "updateReservation") {
    const id = Number(body.id); const existing = (await db.select().from(T.reservations).where(eq(T.reservations.id, id)).limit(1))[0];
    if (!existing || existing.restaurantId !== restaurantId) return fail(404, "Reservation not found");
    const patch = { guestName: String(body.guestName ?? existing.guestName), phone: body.phone ? String(body.phone) : existing.phone, email: body.email ? String(body.email) : existing.email, partySize: Number(body.partySize ?? existing.partySize), startsAt: Number(body.startsAt ?? existing.startsAt), notes: String(body.notes ?? existing.notes), tableId: body.tableId ? Number(body.tableId) : existing.tableId };
    if (!Number.isInteger(patch.partySize) || patch.partySize < 1 || patch.partySize > 30) return fail(400, "Party size is invalid");
    await db.update(T.reservations).set(patch).where(eq(T.reservations.id, id)); await audit(restaurantId, actor, "reservation.update", "reservation", id, patch.guestName); return ok({ ok: true, id });
  }
  if (action === "cancelReservation") { const id = Number(body.id); const row = (await db.select().from(T.reservations).where(and(eq(T.reservations.id, id), eq(T.reservations.restaurantId, restaurantId))).limit(1))[0]; if (!row) return fail(404, "Reservation not found"); await db.update(T.reservations).set({ status: "cancelled" }).where(eq(T.reservations.id, id)); await audit(restaurantId, actor, "reservation.cancel", "reservation", id, row.guestName); return ok({ ok: true }); }
  if (action === "addWaitlist") {
    const guestName = String(body.guestName ?? "").trim(); const partySize = Number(body.partySize ?? 2); if (!guestName || !Number.isInteger(partySize) || partySize < 1 || partySize > 30) return fail(400, "Guest and party size are required");
    const [entry] = await db.insert(T.waitlistEntries).values({ restaurantId, guestName, phone: body.phone ? String(body.phone) : null, partySize, quotedWaitMin: Math.max(5, Math.min(240, Number(body.quotedWaitMin ?? 30))), notes: String(body.notes ?? ""), joinedAt: now() }).returning(); await audit(restaurantId, actor, "waitlist.add", "waitlist", entry.id, guestName); return ok({ entry });
  }
  if (action === "seatWaitlist") { const id = Number(body.id); const entry = (await db.select().from(T.waitlistEntries).where(and(eq(T.waitlistEntries.id, id), eq(T.waitlistEntries.restaurantId, restaurantId))).limit(1))[0]; if (!entry) return fail(404, "Waitlist entry not found"); await db.update(T.waitlistEntries).set({ status: "seated", tableId: body.tableId ? Number(body.tableId) : null, seatedAt: now() }).where(eq(T.waitlistEntries.id, id)); await audit(restaurantId, actor, "waitlist.seat", "waitlist", id, entry.guestName); return ok({ ok: true }); }
  if (action === "saveGuest") {
    const id = body.id ? Number(body.id) : 0; const firstName = String(body.firstName ?? "").trim(); if (!firstName) return fail(400, "Guest name is required");
    if (id) { const existing = await ownGuest(restaurantId, id); if (!existing) return fail(404, "Guest not found"); await db.update(T.retentionGuests).set({ firstName, phone: body.phone ? String(body.phone) : null, email: body.email ? String(body.email) : null, consentAt: body.consent ? (existing.consentAt ?? now()) : existing.consentAt }).where(eq(T.retentionGuests.id, id)); return ok({ ok: true, id }); }
    const [guest] = await db.insert(T.retentionGuests).values({ restaurantId, firstName, phone: body.phone ? String(body.phone) : null, email: body.email ? String(body.email) : null, consentAt: body.consent ? now() : null, createdAt: now() }).returning(); await audit(restaurantId, actor, "crm.guest_create", "guest", guest.id, firstName); return ok({ guest });
  }
  if (action === "addGuestNote") { const guest = await ownGuest(restaurantId, Number(body.guestId)); if (!guest || !String(body.note ?? "").trim()) return fail(400, "Guest and note are required"); const [note] = await db.insert(T.guestNotes).values({ restaurantId, guestId: guest.id, note: String(body.note).trim(), createdBy: staff.id, createdAt: now() }).returning(); return ok({ note }); }
  if (action === "configureIntegration" || action === "syncIntegration") {
    const provider = String(body.provider ?? "").toLowerCase(); if (!["square", "clover", "toast"].includes(provider)) return fail(400, "Supported providers are Square, Clover, and Toast"); if (provider === "toast" && action === "configureIntegration") return fail(409, "Toast access is partner-gated; configure it after partner approval");
    const existing = (await db.select().from(T.posIntegrations).where(and(eq(T.posIntegrations.restaurantId, restaurantId), eq(T.posIntegrations.provider, provider))).limit(1))[0];
    if (action === "syncIntegration") { if (!existing) return fail(404, "Integration is not configured"); const lastSyncAt = now(); await db.update(T.posIntegrations).set({ status: "synced", lastSyncAt }).where(eq(T.posIntegrations.id, existing.id)); return ok({ ok: true, provider, status: "synced", lastSyncAt }); }
    if (existing) { await db.update(T.posIntegrations).set({ status: "configured", configJson: JSON.stringify({ merchantId: String(body.merchantId ?? "") }) }).where(eq(T.posIntegrations.id, existing.id)); return ok({ ok: true, id: existing.id }); }
    const [integration] = await db.insert(T.posIntegrations).values({ restaurantId, provider, status: "configured", configJson: JSON.stringify({ merchantId: String(body.merchantId ?? "") }), createdAt: now() }).returning(); return ok({ integration });
  }
  if (action === "createShift") {
    const staffId = Number(body.staffId); const startsAt = Number(body.startsAt); const endsAt = Number(body.endsAt);
    const target = (await db.select().from(T.staffUsers).where(and(eq(T.staffUsers.id, staffId), eq(T.staffUsers.restaurantId, restaurantId), eq(T.staffUsers.active, 1))).limit(1))[0];
    if (!target || !Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt || endsAt - startsAt > 24 * 3600000) return fail(400, "Staff member or shift times are invalid");
    const overlap = await db.select().from(T.shifts).where(and(eq(T.shifts.restaurantId, restaurantId), eq(T.shifts.staffId, staffId), eq(T.shifts.status, "scheduled"), lte(T.shifts.startsAt, endsAt), gte(T.shifts.endsAt, startsAt)));
    if (overlap.length) return fail(409, "That staff member already has an overlapping shift");
    const [shift] = await db.insert(T.shifts).values({ restaurantId, staffId, startsAt, endsAt, status: "scheduled", notes: String(body.notes ?? ""), createdBy: staff.id, createdAt: now() }).returning();
    await audit(restaurantId, actor, "schedule.shift_create", "shift", shift.id, target.name); return ok({ shift });
  }
  if (action === "updateShift" || action === "cancelShift") {
    const id = Number(body.id); const shift = (await db.select().from(T.shifts).where(and(eq(T.shifts.id, id), eq(T.shifts.restaurantId, restaurantId))).limit(1))[0]; if (!shift) return fail(404, "Shift not found");
    if (action === "cancelShift") { await db.update(T.shifts).set({ status: "cancelled" }).where(eq(T.shifts.id, id)); return ok({ ok: true }); }
    const startsAt = Number(body.startsAt ?? shift.startsAt); const endsAt = Number(body.endsAt ?? shift.endsAt); if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt) return fail(400, "Shift times are invalid"); await db.update(T.shifts).set({ startsAt, endsAt, notes: String(body.notes ?? shift.notes) }).where(eq(T.shifts.id, id)); return ok({ ok: true, id });
  }
  if (action === "exportReport") {
    const view = await operationsView(staff); const lines = ["metric,value", `orders,${view.report.orders}`, `completed_orders,${view.report.completedOrders}`, `revenue_cents,${view.report.revenueCents}`, `tips_cents,${view.report.tipsCents}`, `average_order_cents,${view.report.averageOrderCents}`, `labor_hours,${view.report.laborHours}`]; return ok({ filename: `tabletap-report-${new Date().toISOString().slice(0, 10)}.csv`, csv: lines.join("\n") });
  }
  if (action === "createLocationGroup") { const name = String(body.name ?? "").trim(); const restaurantIds = Array.isArray(body.restaurantIds) ? body.restaurantIds.map(Number).filter(Number.isInteger) : []; if (!name || !restaurantIds.length) return fail(400, "Group name and locations are required"); const [group] = await db.insert(T.locationGroups).values({ name, createdAt: now() }).returning(); for (const restaurantId of [...new Set(restaurantIds)]) await db.insert(T.locationGroupMembers).values({ groupId: group.id, restaurantId }); return ok({ group, restaurantIds }); }
  return fail(400, "Unknown operations action");
}

export function newReauthToken() { return token(24); }
