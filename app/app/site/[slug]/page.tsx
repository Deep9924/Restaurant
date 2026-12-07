import { notFound } from "next/navigation";
import { ensureSeeded } from "@/lib/db/client";
import { restaurantBySlug } from "@/lib/services/tenancy";
import OrderSite from "@/components/web/OrderSite";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const tenant = await restaurantBySlug(slug).catch(() => null);
  return { title: tenant ? `Order online — ${tenant.name}` : "Order online" };
}

/** A tenant's ordering site on the platform host (also what their
    subdomain serves at /order, and what a verified custom domain
    serves). Unknown slugs 404 — no tenant data leaks through guesses. */
export default async function TenantSitePage({ params }: { params: Promise<{ slug: string }> }) {
  await ensureSeeded();
  const { slug } = await params;
  const tenant = await restaurantBySlug(slug);
  if (!tenant) notFound();
  return <OrderSite tenantSlug={tenant.slug} />;
}
