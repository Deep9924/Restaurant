import { notFound } from "next/navigation";
import { ensureSeeded } from "@/lib/db/client";
import { restaurantBySlug } from "@/lib/services/tenancy";
import OrderSite from "@/components/web/OrderSite";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const tenant = await restaurantBySlug(slug).catch(() => null);
  return { title: tenant ? `Order — ${tenant.name}` : "Order" };
}

/** The embeddable ordering widget (scope §20): the tenant's menu +
    ordering with no site chrome, built to sit in an iframe on the
    restaurant's own website. Frame headers are relaxed for this path
    only (middleware.ts) — every other page keeps its protections. */
export default async function EmbedPage({ params }: { params: Promise<{ slug: string }> }) {
  await ensureSeeded();
  const { slug } = await params;
  const tenant = await restaurantBySlug(slug);
  if (!tenant) notFound();
  return <OrderSite tenantSlug={tenant.slug} embed />;
}
