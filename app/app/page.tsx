import { ensureSeeded } from "@/lib/db/client";
import { resolveTenant } from "@/lib/services/tenancy";
import MarketplaceHome from "@/components/marketplace/MarketplaceHome";
import OrderSite from "@/components/web/OrderSite";

/** The root is host-aware (scope §20): on the platform host it is the
    marketplace; on a tenant's subdomain or verified custom domain it is
    that restaurant's own ordering site. */
export default async function Home() {
  await ensureSeeded();
  const t = await resolveTenant();
  if (t.via !== "platform" && t.tenant) return <OrderSite />;
  return <MarketplaceHome />;
}
