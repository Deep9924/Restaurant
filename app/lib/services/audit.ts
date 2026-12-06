import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { now } from "@/lib/core/time";

export async function audit(restaurantId: number, actor: string, action: string, entity: string, entityId: number | null, detail = "") {
  const db = getDb();
  await db.insert(T.auditLog).values({ restaurantId, actor, action, entity, entityId, detail, createdAt: now() });
}
