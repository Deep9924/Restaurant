import { and, eq, gt } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { now } from "@/lib/core/time";
import { passwordMatches } from "@/lib/core/crypto";
import { newReauthToken } from "@/lib/services/operations";
import { ok, fail, type SvcResult } from "@/lib/api/respond";
import type { StaffSafe } from "@/lib/services/auth";

export async function reauthenticate(staff: StaffSafe, body: Record<string, unknown>): Promise<SvcResult> {
  if (!["owner", "manager"].includes(staff.role)) return fail(403, "Manager or owner re-authentication required");
  const email = String(body.email ?? "").trim(); const password = String(body.password ?? "");
  const row = (await getDb().select().from(T.staffUsers).where(and(eq(T.staffUsers.id, staff.id), eq(T.staffUsers.email, email))).limit(1))[0];
  if (!row || !passwordMatches(row.passwordHash, password)) return fail(401, "Re-authentication failed");
  const token = newReauthToken(); const createdAt = now();
  await getDb().insert(T.reauthSessions).values({ token, staffId: staff.id, createdAt, expiresAt: createdAt + 10 * 60 * 1000 });
  return ok({ token, expiresAt: createdAt + 10 * 60 * 1000 });
}

export async function validReauth(staff: StaffSafe, supplied: unknown) {
  if (!["owner", "manager"].includes(staff.role) || typeof supplied !== "string" || !supplied) return false;
  const row = (await getDb().select().from(T.reauthSessions).where(and(eq(T.reauthSessions.token, supplied), eq(T.reauthSessions.staffId, staff.id), gt(T.reauthSessions.expiresAt, now()))).limit(1))[0];
  return Boolean(row);
}
