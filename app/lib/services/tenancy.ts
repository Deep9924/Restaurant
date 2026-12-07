import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";

// Tenant resolution (scope §20). Every restaurant is a tenant, resolved
// from the request Host on every request:
//   <slug>.<PLATFORM_DOMAIN>   → tenant by subdomain slug
//   a verified custom domain   → that tenant
//   the platform host itself   → the marketplace; tenant-scoped routes fall
//                                back to the first restaurant so the demo
//                                links that predate tenancy keep working.
// PLATFORM_DOMAIN defaults to the production DuckDNS name; additional
// platform hosts (the Tailscale IP, localhost) never resolve a tenant.

export const PLATFORM_DOMAIN = (process.env.PLATFORM_DOMAIN || "ontable.duckdns.org").toLowerCase();
const PLATFORM_HOSTS = new Set(
  (process.env.PLATFORM_HOSTS || "ontable.duckdns.org")
    .split(",").map((h) => h.trim().toLowerCase()).filter(Boolean),
);

export type TenantResolution = {
  host: string;
  via: "subdomain" | "domain" | "platform";
  tenant: typeof T.restaurants.$inferSelect | null;
};

export function hostOf(h: Headers): string {
  const raw = h.get("x-forwarded-host") || h.get("host") || "";
  return raw.split(",")[0].trim().toLowerCase().split(":")[0];
}

export async function resolveTenantByHost(host: string): Promise<TenantResolution> {
  const db = getDb();
  if (host && host !== PLATFORM_DOMAIN && host.endsWith(`.${PLATFORM_DOMAIN}`)) {
    const slug = host.slice(0, -(PLATFORM_DOMAIN.length + 1)).split(".")[0];
    if (slug) {
      const row = (await db.select().from(T.restaurants).where(eq(T.restaurants.slug, slug)).limit(1))[0];
      if (row) return { host, via: "subdomain", tenant: row };
    }
    return { host, via: "subdomain", tenant: null };
  }
  if (!host || PLATFORM_HOSTS.has(host) || host === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    return { host, via: "platform", tenant: null };
  }
  const row = (await db.select().from(T.restaurants)
    .where(eq(T.restaurants.customDomain, host)).limit(1))[0];
  if (row && row.domainVerified === 1) return { host, via: "domain", tenant: row };
  return { host, via: "platform", tenant: null };
}

/** Resolve the tenant for the current request (server components, route
    handlers, services). Outside a request (seed scripts) there are no
    headers — resolution degrades to the platform fallback. */
export async function resolveTenant(): Promise<TenantResolution> {
  try {
    const h = await headers();
    return await resolveTenantByHost(hostOf(h));
  } catch {
    return { host: "", via: "platform", tenant: null };
  }
}

/** The platform's fallback tenant: the first restaurant ever seeded. Used
    on the platform host so pre-tenancy demo links keep working. */
export async function fallbackRestaurant() {
  const db = getDb();
  const rows = await db.select().from(T.restaurants).orderBy(T.restaurants.id).limit(1);
  return rows[0];
}

export async function restaurantBySlug(slug: string) {
  const db = getDb();
  return (await db.select().from(T.restaurants).where(eq(T.restaurants.slug, slug)).limit(1))[0] ?? null;
}

export async function restaurantById(id: number) {
  const db = getDb();
  return (await db.select().from(T.restaurants).where(eq(T.restaurants.id, id)).limit(1))[0] ?? null;
}

/** Public base URL for a tenant's own site (their subdomain). */
export function tenantSiteUrl(r: { slug: string; customDomain: string; domainVerified: number }): string {
  if (r.customDomain && r.domainVerified === 1) return `https://${r.customDomain}`;
  return `https://${r.slug}.${PLATFORM_DOMAIN}`;
}

export function tenantEmbedUrl(r: { slug: string }): string {
  return `https://${PLATFORM_DOMAIN}/embed/${r.slug}`;
}
