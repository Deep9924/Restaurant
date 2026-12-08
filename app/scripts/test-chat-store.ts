// Unit tests for the stored-chat return expiry (lib/client/chat-store.ts).
// Run: npx tsx scripts/test-chat-store.ts
import assert from "node:assert";
import { parseStoredChat, CHAT_INACTIVITY_EXPIRY_MS } from "../lib/client/chat-store";

let passed = 0;
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log(`PASS ${name}`); }
  catch (e) { console.error(`FAIL ${name}: ${e instanceof Error ? e.message : e}`); process.exitCode = 1; }
}

const NOW = 1_800_000_000_000;
const MIN = 60_000;
const msgs = [{ role: "user", text: "hi" }, { role: "assistant", text: "hello" }];
const blob = (fields: Record<string, unknown>) => JSON.stringify({ msgs, ...fields });

test("missing / corrupt / shapeless -> null", () => {
  assert.equal(parseStoredChat(null, NOW), null);
  assert.equal(parseStoredChat("{nope", NOW), null);
  assert.equal(parseStoredChat(JSON.stringify({ savedAt: NOW }), NOW), null);
  assert.equal(parseStoredChat(JSON.stringify({ msgs: "nope" }), NOW), null);
});

test("10 minutes inactive -> restored, not expired", () => {
  const s = parseStoredChat(blob({ savedAt: NOW - 10 * MIN, lastActivityAt: NOW - 10 * MIN }), NOW);
  assert.ok(s);
  assert.equal(s.expired, false);
  assert.equal(s.msgs.length, 2);
  assert.equal(s.lastActivityAt, NOW - 10 * MIN);
});

test("31 minutes inactive -> expired", () => {
  const s = parseStoredChat(blob({ savedAt: NOW - 31 * MIN, lastActivityAt: NOW - 31 * MIN }), NOW);
  assert.ok(s);
  assert.equal(s.expired, true);
});

test("exactly 30 minutes -> not expired (rule is strictly greater)", () => {
  const s = parseStoredChat(blob({ savedAt: NOW - CHAT_INACTIVITY_EXPIRY_MS, lastActivityAt: NOW - CHAT_INACTIVITY_EXPIRY_MS }), NOW);
  assert.equal(s?.expired, false);
});

test("legacy blob (savedAt only) uses savedAt as last activity", () => {
  assert.equal(parseStoredChat(blob({ savedAt: NOW - 31 * MIN }), NOW)?.expired, true);
  assert.equal(parseStoredChat(blob({ savedAt: NOW - 5 * MIN }), NOW)?.expired, false);
});

test("lastActivityAt wins over an older savedAt", () => {
  const s = parseStoredChat(blob({ savedAt: NOW - 90 * MIN, lastActivityAt: NOW - 5 * MIN }), NOW);
  assert.equal(s?.expired, false);
  assert.equal(s?.lastActivityAt, NOW - 5 * MIN);
});

console.log(`\n${passed} tests passed${process.exitCode ? " (with failures above)" : ""}`);
