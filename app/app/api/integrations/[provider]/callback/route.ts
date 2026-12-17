import { NextRequest, NextResponse } from "next/server";
import { oauthCallback, providerIsSupported } from "@/lib/services/integrations";
import { respond } from "@/lib/api/respond";

export async function GET(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider: raw } = await params;
  const provider = raw.toLowerCase();
  if (!providerIsSupported(provider)) return NextResponse.json({ error: "Unsupported provider" }, { status: 404 });
  const result = await oauthCallback(provider, req.nextUrl.searchParams.get("state") || "", req.nextUrl.searchParams.get("code") || "");
  if (result.status >= 400) return respond(result);
  return NextResponse.redirect(new URL(`/owner?integration=${provider}&status=authorized`, req.url));
}
