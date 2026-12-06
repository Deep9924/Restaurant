import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { J } from "@/lib/core/json";
import { defaultDelivery, type DeliverySettings } from "@/lib/services/delivery";

export async function getRestaurant() {
  const db = getDb();
  const rows = await db.select().from(T.restaurants).limit(1);
  return rows[0];
}

export function deliverySettingsFor(r: typeof T.restaurants.$inferSelect): DeliverySettings {
  const d = defaultDelivery();
  const stored = J<Partial<DeliverySettings>>(r.deliveryJson, {});
  return { ...d, ...stored, providers: { ...d.providers, ...(stored.providers ?? {}) } };
}
