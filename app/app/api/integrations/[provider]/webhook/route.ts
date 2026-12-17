import { NextRequest } from "next/server";
import { respond } from "@/lib/api/respond";
import { serverError } from "@/lib/api/errors";
import { handleWebhook, providerIsSupported } from "@/lib/services/integrations";

export async function POST(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  try { const { provider: raw } = await params; const provider = raw.toLowerCase(); if (!providerIsSupported(provider)) return respond({ status: 404, body: { error: "Unsupported provider" } }); const body = await req.text(); const signature = req.headers.get("x-square-hmacsha256-signature") ?? req.headers.get("x-clover-signature") ?? req.headers.get("x-toast-signature"); return respond(await handleWebhook(provider, body, signature)); } catch (e) { return serverError("provider webhook failed", e); }
}
