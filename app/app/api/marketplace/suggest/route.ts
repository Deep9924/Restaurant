import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/db/client";
import { marketplaceSuggest } from "@/lib/services/search";
import { cached } from "@/lib/services/cache";

export async function GET(req: NextRequest) {
  await ensureSeeded();
  const q = req.nextUrl.searchParams.get("q") ?? "";
  const { data, hit } = await cached(`mktsug:${q.trim().toLowerCase()}`, "marketplace", 120000, () => marketplaceSuggest(q));
  return NextResponse.json({ suggestions: data }, { headers: { "X-Cache": hit ? "HIT" : "MISS", "Cache-Control": "public, max-age=30, stale-while-revalidate=120" } });
}
