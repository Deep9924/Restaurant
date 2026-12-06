import type { NextRequest } from "next/server";

// Parse a JSON request body, tolerating empty/invalid bodies as {} —
// the same contract every route used inline before the refactor.
export async function readBody(req: NextRequest): Promise<Record<string, unknown>> {
  return (await req.json().catch(() => ({}))) as Record<string, unknown>;
}
