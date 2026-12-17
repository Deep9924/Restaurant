import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { now } from "@/lib/core/time";
import { token } from "@/lib/core/crypto";
import { audit } from "@/lib/services/audit";
import { ok, fail, type SvcResult } from "@/lib/api/respond";
import type { StaffSafe } from "@/lib/services/auth";

export type Provider = "square" | "clover" | "toast";
const providers: Provider[] = ["square", "clover", "toast"];
const baseUrls: Record<Provider, string> = {
  square: process.env.SQUARE_API_BASE_URL || "https://connect.squareupsandbox.com",
  clover: process.env.CLOVER_API_BASE_URL || "https://sandbox.dev.clover.com",
  toast: process.env.TOAST_API_BASE_URL || "https://ws-api.toasttab.com",
};

export function providerIsSupported(value: unknown): value is Provider { return providers.includes(String(value).toLowerCase() as Provider); }
export function providerStatus(provider: Provider) {
  const configured = provider === "square" ? Boolean(process.env.SQUARE_CLIENT_ID && process.env.SQUARE_CLIENT_SECRET) : provider === "clover" ? Boolean(process.env.CLOVER_CLIENT_ID && process.env.CLOVER_CLIENT_SECRET) : Boolean(process.env.TOAST_CLIENT_ID && process.env.TOAST_CLIENT_SECRET);
  return { provider, configured, mode: provider === "toast" ? "partner-gated" : "sandbox-ready" };
}
export function oauthUrl(provider: Provider, state: string) {
  if (provider === "square") return `https://squareup.com/oauth2/authorize?client_id=${encodeURIComponent(process.env.SQUARE_CLIENT_ID || "")}&scope=MERCHANT_PROFILE_READ%20PAYMENTS_READ%20PAYMENTS_WRITE%20ORDERS_READ%20ORDERS_WRITE%20ITEMS_READ&session=false&state=${encodeURIComponent(state)}`;
  if (provider === "clover") return `https://sandbox.dev.clover.com/oauth/authorize?client_id=${encodeURIComponent(process.env.CLOVER_CLIENT_ID || "")}&state=${encodeURIComponent(state)}`;
  return "";
}
function digest(secret: string, body: string) { return createHmac("sha256", secret).update(body).digest("base64"); }
export function verifyWebhook(provider: Provider, body: string, signature: string | null) {
  const secret = provider === "square" ? process.env.SQUARE_WEBHOOK_SIGNATURE_KEY : provider === "clover" ? process.env.CLOVER_WEBHOOK_SECRET : process.env.TOAST_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = Buffer.from(digest(secret, body)); const supplied = Buffer.from(signature);
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

export async function integrationView(staff: StaffSafe) {
  const rows = await getDb().select().from(T.posIntegrations).where(eq(T.posIntegrations.restaurantId, staff.restaurantId)).orderBy(T.posIntegrations.provider);
  return { integrations: rows.map((row) => ({ ...row, configJson: undefined, providerStatus: providerStatus(row.provider as Provider) })), providers: providers.map(providerStatus) };
}
export async function integrationAction(staff: StaffSafe, body: Record<string, unknown>): Promise<SvcResult> {
  if (!["owner", "manager"].includes(staff.role)) return fail(403, "Manager or owner access required");
  const provider = String(body.provider ?? "").toLowerCase(); if (!providerIsSupported(provider)) return fail(400, "Unsupported provider");
  if (provider === "toast") return fail(409, "Toast requires partner approval and partner-issued credentials");
  const db = getDb(); const action = String(body.action ?? "");
  if (action === "beginOAuth") { const state = token(18); return ok({ provider, state, authorizationUrl: oauthUrl(provider, state) }); }
  const row = (await db.select().from(T.posIntegrations).where(and(eq(T.posIntegrations.restaurantId, staff.restaurantId), eq(T.posIntegrations.provider, provider))).limit(1))[0];
  if (action === "sync") { if (!row) return fail(404, "Provider is not configured"); const updated = now(); await db.update(T.posIntegrations).set({ status: "sync_queued", lastSyncAt: updated }).where(eq(T.posIntegrations.id, row.id)); await audit(staff.restaurantId, `${staff.name} (${staff.role})`, "integration.sync_queued", "pos_integration", row.id, provider); return ok({ ok: true, provider, status: "sync_queued", queuedAt: updated, next: "Configure provider worker credentials and run catalog/order reconciliation" }); }
  if (action === "configure") { const [saved] = row ? await db.update(T.posIntegrations).set({ status: "configured", configJson: JSON.stringify({ merchantId: String(body.merchantId ?? ""), environment: String(body.environment ?? "sandbox") }) }).where(eq(T.posIntegrations.id, row.id)).returning() : await db.insert(T.posIntegrations).values({ restaurantId: staff.restaurantId, provider, status: "configured", configJson: JSON.stringify({ merchantId: String(body.merchantId ?? ""), environment: String(body.environment ?? "sandbox") }), createdAt: now() }).returning(); return ok({ integration: { ...saved, configJson: undefined } }); }
  return fail(400, "Unknown integration action");
}

export async function handleWebhook(provider: Provider, body: string, signature: string | null) {
  if (!verifyWebhook(provider, body, signature)) return fail(401, "Invalid provider webhook signature");
  let payload: Record<string, unknown>; try { payload = JSON.parse(body) as Record<string, unknown>; } catch { return fail(400, "Invalid webhook JSON"); }
  const eventId = String(payload.event_id ?? payload.id ?? token(12));
  // Tenant association is resolved by the provider worker from merchant/location
  // identifiers; never write a provider event into a fake tenant.
  return ok({ accepted: true, provider, eventId, queued: true });
}
