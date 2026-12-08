// Unit tests for the AI provider chain (lib/core/ai-chain.ts) with
// mocked provider attempts — no network, no DB. Run:
//   npx tsx scripts/test-ai-chain.ts
import assert from "node:assert";
import { providerDefs, providerConfigured, resolveChain, runChain, chatSurface, PreTokenFailure, HttpFailure, type AttemptRecord, type ChainAttempt, type ChainSurface } from "../lib/core/ai-chain";

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  try { await fn(); passed++; console.log(`PASS ${name}`); }
  catch (e) { console.error(`FAIL ${name}: ${e instanceof Error ? e.message : e}`); process.exitCode = 1; }
}

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((res, rej) => {
  const t = setTimeout(res, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); rej(new Error("aborted")); }, { once: true });
});

interface Behavior { delayMs?: number; text?: string; fail?: boolean; failHttp?: number; started?: string[] }
function att(id: string, b: Behavior = {}): ChainAttempt {
  return {
    providerId: id,
    model: `${id}-model`,
    run: (signal) => (async function* (): AsyncGenerator<string, string> {
      b.started?.push(id);
      if (b.delayMs) await sleep(b.delayMs, signal);
      if (b.failHttp) throw new HttpFailure(b.failHttp);
      if (b.fail) throw new Error("HTTP 429");
      const text = b.text ?? `${id} answer.`;
      yield text;
      return text;
    })(),
  };
}

async function collect(attempts: ChainAttempt[], surface: ChainSurface, validate: (f: string) => boolean = () => true) {
  const records: AttemptRecord[] = [];
  const gen = runChain(attempts, { surface, validate, onAttempt: (r) => records.push(r) });
  const deltas: string[] = [];
  for (;;) {
    const n = await gen.next();
    if (n.done) return { deltas, result: n.value, records };
    deltas.push(n.value);
  }
}

const surface = (over: Partial<ChainSurface> = {}): ChainSurface => ({
  name: "chat", order: ["groq", "nvidia", "gemini", "cloudflare", "ollama"],
  firstTokenTimeoutMs: 50, totalBudgetMs: 5000, hedgeLocal: false, noTrainProviders: false, ...over,
});

async function main() {
  await test("resolveChain: no keys -> local only", () => {
    const chain = resolveChain(chatSurface({}), {});
    assert.deepEqual(chain.map((d) => d.id), ["ollama"]);
  });

  await test("resolveChain: configured providers in order, unconfigured skipped", () => {
    const env = { GROQ_API_KEY: "x", GEMINI_API_KEY: "y" };
    const chain = resolveChain(chatSurface(env), env);
    assert.deepEqual(chain.map((d) => d.id), ["groq", "gemini", "ollama"]);
  });

  await test("resolveChain: cloudflare needs account id too", () => {
    const env = { CLOUDFLARE_API_KEY: "x" };
    assert.equal(providerConfigured(providerDefs(env).find((d) => d.id === "cloudflare")!, env), false);
    const env2 = { CLOUDFLARE_API_KEY: "x", CLOUDFLARE_ACCOUNT_ID: "acc" };
    assert.equal(providerConfigured(providerDefs(env2).find((d) => d.id === "cloudflare")!, env2), true);
  });

  await test("resolveChain: noTrainProviders skips gemini even with a key", () => {
    const env = { GEMINI_API_KEY: "y", GROQ_API_KEY: "x" };
    const chain = resolveChain({ ...chatSurface(env), noTrainProviders: true }, env);
    assert.deepEqual(chain.map((d) => d.id), ["groq", "ollama"]);
  });

  await test("order: first success wins, later attempts never start", async () => {
    const started: string[] = [];
    const { result } = await collect([att("groq", { started }), att("nvidia", { started }), att("ollama", { started })], surface());
    assert.equal(result?.providerId, "groq");
    assert.deepEqual(started, ["groq"]);
  });

  await test("429 fallthrough: pre-token HTTP error moves to next provider", async () => {
    const { result } = await collect([att("groq", { fail: true }), att("nvidia"), att("ollama")], surface());
    assert.equal(result?.providerId, "nvidia");
    assert.equal(result?.full, "nvidia answer.");
  });

  await test("timeout fallthrough: slow first token moves to next provider", async () => {
    const { result } = await collect([att("groq", { delayMs: 400 }), att("nvidia"), att("ollama")], surface());
    assert.equal(result?.providerId, "nvidia");
  });

  await test("validation fallthrough: bad reply rejected, next provider serves", async () => {
    const validate = (f: string) => f.includes("good");
    const { result } = await collect(
      [att("groq", { text: "bad invented $99.99 price." }), att("nvidia", { text: "good answer." }), att("ollama")],
      surface(), validate);
    assert.equal(result?.providerId, "nvidia");
    assert.equal(result?.full, "good answer.");
  });

  await test("all cloud down -> local floor serves", async () => {
    const { result } = await collect([att("groq", { fail: true }), att("nvidia", { fail: true }), att("ollama")], surface());
    assert.equal(result?.providerId, "ollama");
  });

  await test("all attempts fail -> null", async () => {
    const { result } = await collect([att("groq", { fail: true }), att("ollama", { fail: true })], surface());
    assert.equal(result, null);
  });

  await test("all produced but invalid -> first produced text returned (caller builds safe fallback)", async () => {
    const validate = () => false;
    const { result } = await collect([att("groq", { text: "first." }), att("ollama", { text: "second." })], surface(), validate);
    assert.equal(result?.full, "first.");
    assert.equal(result?.providerId, "groq");
  });

  await test("hedge: fast local beats slow cloud", async () => {
    const { result } = await collect(
      [att("groq", { delayMs: 150, text: "cloud answer." }), att("ollama", { delayMs: 10, text: "local answer." })],
      surface({ hedgeLocal: true }));
    assert.equal(result?.providerId, "ollama");
    assert.equal(result?.full, "local answer.");
  });

  await test("hedge: fast cloud beats slow local", async () => {
    const { result } = await collect(
      [att("groq", { delayMs: 10, text: "cloud answer." }), att("ollama", { delayMs: 150, text: "local answer." })],
      surface({ hedgeLocal: true }));
    assert.equal(result?.providerId, "groq");
    assert.equal(result?.full, "cloud answer.");
  });

  await test("hedge: cloud stalls past timeout, already-running local serves", async () => {
    const t0 = Date.now();
    const { result } = await collect(
      [att("groq", { delayMs: 600, text: "cloud answer." }), att("ollama", { delayMs: 90, text: "local answer." })],
      surface({ hedgeLocal: true, firstTokenTimeoutMs: 50 }));
    assert.equal(result?.providerId, "ollama");
    assert.ok(Date.now() - t0 < 400, `hedge timeout path took ${Date.now() - t0}ms`);
  });

  await test("hedge: cloud fails instantly, local serves", async () => {
    const { result } = await collect(
      [att("groq", { fail: true }), att("ollama", { delayMs: 10, text: "local answer." })],
      surface({ hedgeLocal: true }));
    assert.equal(result?.providerId, "ollama");
  });

  await test("budget: after total budget, chain jumps to local", async () => {
    const t0 = Date.now();
    const { result } = await collect(
      [att("groq", { delayMs: 400 }), att("nvidia", { delayMs: 400 }), att("ollama", { text: "local answer." })],
      surface({ firstTokenTimeoutMs: 40, totalBudgetMs: 70 }));
    assert.equal(result?.providerId, "ollama");
    assert.ok(Date.now() - t0 < 600, `budget path took ${Date.now() - t0}ms`);
  });

  await test("mid-stream error propagates (no cross-provider resume)", async () => {
    const bad: ChainAttempt = {
      providerId: "groq",
      model: "groq-model",
      run: () => (async function* (): AsyncGenerator<string, string> {
        yield "partial ";
        throw new Error("stream died");
      })(),
    };
    await assert.rejects(
      collect([bad, att("ollama")], surface()),
      (e: Error) => !(e instanceof PreTokenFailure) && e.message === "stream died");
  });

  await test("tracking: winner emits one served record, later providers none", async () => {
    const { records } = await collect([att("groq"), att("nvidia"), att("ollama")], surface());
    assert.equal(records.length, 1);
    assert.equal(records[0].providerId, "groq");
    assert.equal(records[0].model, "groq-model");
    assert.equal(records[0].outcome, "served");
    assert.equal(records[0].fellBackFrom, null);
    assert.ok(records[0].ttftMs !== null && records[0].totalMs >= 0);
  });

  await test("tracking: 429 -> rate_limited record, winner carries fellBackFrom", async () => {
    const { records } = await collect([att("groq", { failHttp: 429 }), att("nvidia"), att("ollama")], surface());
    assert.equal(records.length, 2);
    assert.equal(records[0].providerId, "groq");
    assert.equal(records[0].outcome, "rate_limited");
    assert.equal(records[0].ttftMs, null);
    assert.equal(records[1].providerId, "nvidia");
    assert.equal(records[1].outcome, "served");
    assert.equal(records[1].fellBackFrom, "groq");
  });

  await test("tracking: 5xx -> error record", async () => {
    const { records } = await collect([att("groq", { failHttp: 503 }), att("ollama")], surface());
    assert.equal(records[0].outcome, "error");
    assert.equal(records[1].outcome, "served");
  });

  await test("tracking: first-token timeout -> timeout record", async () => {
    const { records } = await collect([att("groq", { delayMs: 400 }), att("nvidia")], surface());
    assert.equal(records[0].providerId, "groq");
    assert.equal(records[0].outcome, "timeout");
    assert.equal(records[1].outcome, "served");
    assert.equal(records[1].fellBackFrom, "groq");
  });

  await test("tracking: invalid reply -> validation_failed record", async () => {
    const validate = (f: string) => f.includes("good");
    const { records } = await collect(
      [att("groq", { text: "bad price." }), att("nvidia", { text: "good answer." })], surface(), validate);
    assert.equal(records[0].outcome, "validation_failed");
    assert.ok(records[0].ttftMs !== null);
    assert.equal(records[1].outcome, "served");
    assert.equal(records[1].fellBackFrom, "groq");
  });

  await test("tracking: hedge stall logs cloud timeout + local served", async () => {
    const { records } = await collect(
      [att("groq", { delayMs: 600 }), att("ollama", { delayMs: 90, text: "local answer." })],
      surface({ hedgeLocal: true, firstTokenTimeoutMs: 50 }));
    const cloud = records.find((r) => r.providerId === "groq");
    const local = records.find((r) => r.providerId === "ollama");
    assert.equal(cloud?.outcome, "timeout");
    assert.equal(local?.outcome, "served");
    assert.equal(local?.fellBackFrom, "groq");
    assert.equal(local?.model, "ollama-model");
    assert.ok(!records.some((r) => r.providerId.includes("+hedge")), "no synthetic hedge rows");
  });

  await test("tracking: all attempts fail -> one record each, none served", async () => {
    const { records } = await collect([att("groq", { fail: true }), att("ollama", { fail: true })], surface());
    assert.equal(records.length, 2);
    assert.ok(records.every((r) => r.outcome !== "served"));
    assert.equal(records[1].fellBackFrom, "groq");
  });

  // --- The cascade (2026-12-08 fix): a fast cloud failure must walk
  // the remaining clouds before the guest is committed to local. ---

  await test("cascade: groq 429 -> nvidia serves while local is still grinding", async () => {
    const t0 = Date.now();
    const { result, records } = await collect(
      [att("groq", { failHttp: 429 }), att("nvidia", { delayMs: 30, text: "nvidia answer." }), att("ollama", { delayMs: 5000, text: "local answer." })],
      surface({ hedgeLocal: true }));
    assert.equal(result?.providerId, "nvidia");
    assert.equal(result?.full, "nvidia answer.");
    assert.ok(Date.now() - t0 < 2000, `cascade took ${Date.now() - t0}ms`);
    assert.equal(records.length, 2);
    assert.equal(records[0].providerId, "groq");
    assert.equal(records[0].outcome, "rate_limited");
    assert.equal(records[1].providerId, "nvidia");
    assert.equal(records[1].outcome, "served");
    assert.equal(records[1].fellBackFrom, "groq");
    assert.ok(!records.some((r) => r.providerId === "ollama"), "race loser local emits no record");
  });

  await test("cascade: two clouds fail -> third cloud serves, fellBackFrom walks the chain", async () => {
    const { result, records } = await collect(
      [att("groq", { failHttp: 429 }), att("nvidia", { failHttp: 503 }), att("gemini", { delayMs: 20, text: "gemini answer." }), att("ollama", { delayMs: 5000 })],
      surface({ hedgeLocal: true }));
    assert.equal(result?.providerId, "gemini");
    assert.deepEqual(records.map((r) => [r.providerId, r.outcome, r.fellBackFrom]), [
      ["groq", "rate_limited", null],
      ["nvidia", "error", "groq"],
      ["gemini", "served", "nvidia"],
    ]);
  });

  await test("cascade: cloud timeout drops to the NEXT cloud, not straight to local", async () => {
    const { result, records } = await collect(
      [att("groq", { delayMs: 600 }), att("nvidia", { delayMs: 30, text: "nvidia answer." }), att("ollama", { delayMs: 5000 })],
      surface({ hedgeLocal: true, firstTokenTimeoutMs: 50 }));
    assert.equal(result?.providerId, "nvidia");
    assert.equal(records[0].providerId, "groq");
    assert.equal(records[0].outcome, "timeout");
    assert.equal(records[1].providerId, "nvidia");
    assert.equal(records[1].fellBackFrom, "groq");
  });

  await test("cascade: local fails fast too -> clouds continue and serve", async () => {
    const { result, records } = await collect(
      [att("groq", { failHttp: 429 }), att("nvidia", { delayMs: 40, text: "nvidia answer." }), att("ollama", { fail: true })],
      surface({ hedgeLocal: true }));
    assert.equal(result?.providerId, "nvidia");
    const local = records.find((r) => r.providerId === "ollama");
    assert.equal(local?.outcome, "error");
    assert.equal(records[records.length - 1].providerId, "nvidia");
    assert.equal(records[records.length - 1].outcome, "served");
  });

  await test("cascade: all clouds fail -> local floor still serves", async () => {
    const { result, records } = await collect(
      [att("groq", { failHttp: 429 }), att("nvidia", { failHttp: 503 }), att("ollama", { delayMs: 20, text: "local answer." })],
      surface({ hedgeLocal: true }));
    assert.equal(result?.providerId, "ollama");
    assert.equal(result?.full, "local answer.");
    assert.equal(records[records.length - 1].outcome, "served");
    assert.equal(records[records.length - 1].fellBackFrom, "nvidia");
  });

  await test("floor deadline: wedged local fails fast when a floor deadline is set", async () => {
    const t0 = Date.now();
    const { result, records } = await collect(
      [att("groq", { failHttp: 429 }), att("ollama", { delayMs: 5000, text: "local answer." })],
      surface({ hedgeLocal: true, floorFirstTokenTimeoutMs: 60 }));
    assert.equal(result, null);
    assert.ok(Date.now() - t0 < 2000, `floor deadline took ${Date.now() - t0}ms`);
    const local = records.find((r) => r.providerId === "ollama");
    assert.equal(local?.outcome, "timeout");
  });

  console.log(`\n${passed} tests passed${process.exitCode ? " (with failures above)" : ""}`);
}

void main();
