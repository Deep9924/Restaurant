import type { getDb } from "./db/client";

/**
 * Platform seed hook. Tenant/platform records are created through the admin
 * workflow, so a fresh database does not need a second hard-coded restaurant.
 * Keeping this hook idempotent preserves the startup contract used by older
 * deployments without inventing demo credentials or tenant data.
 */
export async function seedPlatform(_db: ReturnType<typeof getDb>): Promise<void> {
  // Intentionally empty: platform admins and tenants are provisioned through
  // the authenticated admin service and environment-backed setup.
}
