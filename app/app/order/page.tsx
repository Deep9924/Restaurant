import OrderSite from "@/components/web/OrderSite";

/** Website ordering on the restaurant's own host (their subdomain or
    custom domain resolves the tenant; the platform host falls back to
    the first tenant). The experience itself is the shared OrderSite —
    /site/<slug> and /embed/<slug> render the same component. */
export default function WebOrderPage() {
  return <OrderSite />;
}
