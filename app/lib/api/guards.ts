import { NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/db/client";
import { currentStaff, type StaffSafe } from "@/lib/services/auth";

// Auth guards for route files. Each returns either the signed-in staff
// member (hashes already stripped) or a ready-to-return error response.
export type GuardResult = { staff: StaffSafe; err?: undefined } | { staff?: undefined; err: NextResponse };

export async function requireStaff(): Promise<GuardResult> {
  await ensureSeeded();
  const staff = await currentStaff();
  if (!staff) return { err: NextResponse.json({ error: "Sign in with a staff PIN" }, { status: 401 }) };
  return { staff };
}

export async function requireOwner(): Promise<GuardResult> {
  await ensureSeeded();
  const staff = await currentStaff();
  if (!staff) return { err: NextResponse.json({ error: "Sign in first" }, { status: 401 }) };
  // Owner-only (scope §§2–3): menu, settings, tax, staff/roles, tables and
  // QR tokens are the owner's. Managers run the floor via the staff API.
  if (staff.role !== "owner") return { err: NextResponse.json({ error: "Owner only" }, { status: 403 }) };
  return { staff };
}
