import { NextRequest } from "next/server";
import { ensureSeeded } from "@/lib/db/client";
import { readBody } from "@/lib/api/request";
import { respond } from "@/lib/api/respond";
import { serverError } from "@/lib/api/errors";
import { redeemPairingCode } from "@/lib/services/screens";

export async function POST(req: NextRequest) {
  try {
    await ensureSeeded();
    return respond(await redeemPairingCode(req, await readBody(req)));
  } catch (e) {
    return serverError("pair POST failed", e);
  }
}
