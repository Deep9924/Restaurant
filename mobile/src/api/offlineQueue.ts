import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ApiResult } from "./client";

const QUEUE_KEY = "tabletap.mobile.offline-actions";
const SAFE_ACTIONS = new Set(["callAck", "callClear", "bumpItem", "approveOrder", "rejectOrder"]);

export interface QueuedAction { id: string; body: Record<string, unknown>; createdAt: string; state: "queued" | "conflict"; error?: string }

async function readQueue(): Promise<QueuedAction[]> {
  const raw = await AsyncStorage.getItem(QUEUE_KEY);
  if (!raw) return [];
  try { return JSON.parse(raw) as QueuedAction[]; } catch { return []; }
}

async function writeQueue(items: QueuedAction[]) { await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(items)); }

export async function queueSafeAction(body: Record<string, unknown>, error = "Waiting for connection") {
  if (typeof body.action !== "string" || !SAFE_ACTIONS.has(body.action)) throw new Error("This action is not safe to queue offline");
  const items = await readQueue();
  items.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, body, createdAt: new Date().toISOString(), state: "queued", error });
  await writeQueue(items);
}

export async function queueSummary() {
  const items = await readQueue();
  return { queued: items.filter((item) => item.state === "queued").length, conflicts: items.filter((item) => item.state === "conflict").length };
}

export async function flushSafeActions(send: (body: Record<string, unknown>) => Promise<ApiResult<Record<string, unknown>>>) {
  const items = await readQueue();
  const remaining: QueuedAction[] = [];
  for (const item of items) {
    if (item.state === "conflict") { remaining.push(item); continue; }
    try {
      const result = await send(item.body);
      if (result.ok) continue;
      remaining.push({ ...item, state: "conflict", error: String(result.data.error ?? "The server rejected this queued action") });
    } catch (error) {
      remaining.push({ ...item, error: error instanceof Error ? error.message : "Still offline" });
    }
  }
  await writeQueue(remaining);
  return { queued: remaining.filter((item) => item.state === "queued").length, conflicts: remaining.filter((item) => item.state === "conflict").length };
}
