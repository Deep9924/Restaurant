import { NextResponse } from "next/server";

// Services return a plain result; route files turn it into a response.
// This keeps every route a thin parse → guard → service → respond shell
// and keeps HTTP concerns out of the service layer's callers.
export interface SvcResult { status: number; body: unknown }
export const ok = (body: unknown): SvcResult => ({ status: 200, body });
export const fail = (status: number, message: string): SvcResult => ({ status, body: { error: message } });
export const respond = (r: SvcResult) => NextResponse.json(r.body as Record<string, unknown>, { status: r.status });
