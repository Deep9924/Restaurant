import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/db/client";
import { readBody } from "@/lib/api/request";
import { respond } from "@/lib/api/respond";
import { serverError } from "@/lib/api/errors";
import { authenticate, currentStaff } from "@/lib/services/auth";
import { currentPairedDevice } from "@/lib/services/devices";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { getRestaurant } from "@/lib/services/restaurants";

export async function POST(req: NextRequest) {
  try {
    await ensureSeeded();
    return respond(await authenticate(req, await readBody(req)));
  } catch (e) {
    return serverError("auth POST failed", e);
  }
}
export async function GET() {
  await ensureSeeded();
  const staff = await currentStaff();
  // Device status for the login screens (scope §21): the PIN pad is only
  // offered when THIS browser holds a live paired-device credential for
  // the tenant resolved from the Host.
  const tenant = await getRestaurant();
  const device = await currentPairedDevice();
  const paired = Boolean(device && device.restaurantId === tenant.id);
  // Testing mode (owner setting): when ON, the login screen offers
  // tap-your-name entry, so it needs the tenant's active non-owner staff.
  let testing: { on: boolean; staff: { id: number; name: string; role: string }[] } = { on: false, staff: [] };
  if (tenant.testingMode === 1) {
    const db = getDb();
    const rows = await db.select().from(T.staffUsers)
      .where(and(eq(T.staffUsers.restaurantId, tenant.id), eq(T.staffUsers.active, 1)));
    testing = { on: true, staff: rows.filter((x) => x.role !== "owner").map((x) => ({ id: x.id, name: x.name, role: x.role })) };
  }
  return NextResponse.json({
    staff,
    device: paired && device ? { paired: true, name: device.name, role: device.role } : { paired: false },
    testing,
  }, { headers: { "Cache-Control": "no-store" } });
}
