import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/db/client";
import { ensureWarmed } from "@/lib/services/warm";
import { marketplaceData } from "@/lib/services/marketplace";

export async function GET(req: NextRequest) {
  await ensureSeeded();
  ensureWarmed();
  const { data, hit } = await marketplaceData(req.nextUrl.searchParams.get("q") ?? "");
  return NextResponse.json(data, { headers: { "X-Cache": hit ? "HIT" : "MISS", "Cache-Control": "public, max-age=30, stale-while-revalidate=120" } });
}
