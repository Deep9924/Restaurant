import type { PosProviderAdapter, ProviderRequest, ProviderResult } from "./provider-types";

const resources = { catalog: "/v2/catalog/list", orders: "/v2/orders/search", payments: "/v2/payments", refunds: "/v2/refunds" } as const;
const cloverResources = { catalog: "/v3/merchants/{merchantId}/items", orders: "/v3/merchants/{merchantId}/orders", payments: "/v3/merchants/{merchantId}/payments", refunds: "/v3/merchants/{merchantId}/refunds" } as const;

async function call(provider: PosProviderAdapter["provider"], base: string, headers: Record<string, string>, input: ProviderRequest, paths: Record<string, string>): Promise<ProviderResult> {
  const path = paths[input.resource as keyof typeof paths];
  const url = `${base.replace(/\/$/, "")}${path}${input.externalId ? `/${encodeURIComponent(input.externalId)}` : ""}`;
  const response = await fetch(url, { method: input.payload ? "POST" : "GET", headers: { accept: "application/json", ...headers, ...(input.payload ? { "content-type": "application/json" } : {}) }, body: input.payload ? JSON.stringify(input.payload) : undefined, signal: AbortSignal.timeout(12_000) });
  let data: unknown; try { data = await response.json(); } catch { data = { text: await response.text() }; }
  return { provider, resource: input.resource, status: response.status, data };
}

export const squareAdapter: PosProviderAdapter = {
  provider: "square",
  health: () => call("square", process.env.SQUARE_API_BASE_URL || "https://connect.squareupsandbox.com", { authorization: `Bearer ${process.env.SQUARE_ACCESS_TOKEN || ""}` }, { resource: "catalog" }, { catalog: "/v2/catalog/list", orders: "/v2/orders/search", payments: "/v2/payments", refunds: "/v2/refunds" }),
  request: (input) => call("square", process.env.SQUARE_API_BASE_URL || "https://connect.squareupsandbox.com", { authorization: `Bearer ${process.env.SQUARE_ACCESS_TOKEN || ""}` }, input, resources),
};

export const cloverAdapter: PosProviderAdapter = {
  provider: "clover",
  health: () => cloverAdapter.request({ resource: "catalog" }),
  request: (input) => call("clover", process.env.CLOVER_API_BASE_URL || "https://sandbox.dev.clover.com", { authorization: `Bearer ${process.env.CLOVER_ACCESS_TOKEN || ""}` }, input, Object.fromEntries(Object.entries(cloverResources).map(([k, v]) => [k, v.replace("{merchantId}", process.env.CLOVER_MERCHANT_ID || "")])))
};

export const toastAdapter: PosProviderAdapter = {
  provider: "toast",
  health: () => Promise.resolve({ provider: "toast", resource: "catalog", status: 409, data: { error: "Toast partner credentials and restaurant access are required" } }),
  request: () => Promise.resolve({ provider: "toast", resource: "catalog", status: 409, data: { error: "Toast partner credentials and restaurant access are required" } }),
};

export const adapters = { square: squareAdapter, clover: cloverAdapter, toast: toastAdapter } as const;
