import * as T from "@/lib/db/schema";
import { J } from "@/lib/core/json";
import { defaultDelivery, type DeliverySettings } from "@/lib/services/delivery";
import { resolveTenant, fallbackRestaurant, restaurantById } from "@/lib/services/tenancy";

export { restaurantById };

/** The restaurant for the current request: the tenant resolved from the
    Host (subdomain / verified custom domain), falling back to the first
    restaurant on the platform host (scope §20). Staff- and owner-facing
    services do NOT use this — they take the restaurant from the signed-in
    staff member, so a login can never be steered into another tenant by
    changing the Host header. */
export async function getRestaurant() {
  const { tenant } = await resolveTenant();
  if (tenant) return tenant;
  return fallbackRestaurant();
}

export function deliverySettingsFor(r: typeof T.restaurants.$inferSelect): DeliverySettings {
  const d = defaultDelivery();
  const stored = J<Partial<DeliverySettings> & { feePayer?: string }>(r.deliveryJson, {});
  const merged: DeliverySettings = { ...d, ...stored, providers: { ...d.providers, ...(stored.providers ?? {}) } };
  // Migrate the retired who-pays setting (guest / split / restaurant) onto
  // the fee-mode setting the first time old JSON is read.
  if (!stored.feeMode && stored.feePayer) {
    merged.feeMode = stored.feePayer === "restaurant" ? "absorb" : "pass";
  }
  if (!["pass", "flat", "absorb"].includes(merged.feeMode)) merged.feeMode = "pass";
  merged.flatFeeCents = Number.isFinite(merged.flatFeeCents) && merged.flatFeeCents >= 0 ? Math.round(merged.flatFeeCents) : d.flatFeeCents;
  merged.freeOverCents = merged.freeOverCents === null || merged.freeOverCents === undefined
    ? null
    : (Number.isFinite(merged.freeOverCents) && merged.freeOverCents > 0 ? Math.round(merged.freeOverCents) : null);
  return merged;
}

export type OrderReviewMode = "auto" | "manual";
export function orderReviewModeFor(r: typeof T.restaurants.$inferSelect): OrderReviewMode {
  return r.orderReviewMode === "manual" ? "manual" : "auto";
}
