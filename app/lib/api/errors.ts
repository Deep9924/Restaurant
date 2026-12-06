import { NextResponse } from "next/server";

// Domain errors from the service layer carry guest-safe messages; anything
// else (DB constraint text etc.) is replaced with the given fallback.
export function safeMessage(e: unknown, fallback: string): string {
  const m = e instanceof Error ? e.message : "";
  return m && !/sqlite|unique constraint|sql/i.test(m) ? m : fallback;
}
export function publicError(e: unknown): string {
  return safeMessage(e, "Something went wrong — please try again");
}

// Top-level route failure: log the real error server-side, return a
// sanitized 500 — raw internal/SQLite messages never reach clients.
export function serverError(label: string, e: unknown) {
  console.error(label, e);
  return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
}
