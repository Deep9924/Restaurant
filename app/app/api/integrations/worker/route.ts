import { NextRequest } from "next/server";
import { runSyncWorker } from "@/lib/services/integrations";

export async function POST(req: NextRequest) {
  const expected = process.env.INTEGRATION_WORKER_SECRET;
  if (!expected || req.headers.get("authorization") !== `Bearer ${expected}`) return Response.json({ error: "Worker authorization required" }, { status: 401 });
  const body = await req.json().catch(() => ({})) as { limit?: number };
  return Response.json(await runSyncWorker(Math.min(Math.max(Number(body.limit || 10), 1), 50)), { headers: { "Cache-Control": "no-store" } });
}
