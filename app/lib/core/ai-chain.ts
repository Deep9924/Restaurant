// AI provider chain (scope §25 addendum, 2026-12-08). The assistant
// tries free cloud providers first and always lands on the local
// Ollama model as the floor: a guest never sees an outage — worst
// case they get the local answer, exactly as before this chain
// existed. Every provider speaks the OpenAI chat-completions shape
// (Ollama is wrapped to the same attempt interface by the caller),
// and every response still passes the caller's grounding validation
// (lib/core/reply.ts) — a response that fails validation counts as a
// provider failure and the chain moves on. That validation is what
// makes mixing models safe: the server renders every price/fact, the
// model only ever supplies prose.
//
// This module is pure (env and transports are injected) so the chain
// logic is unit-tested directly with mocked attempts — see
// scripts/test-ai-chain.ts.

export interface ProviderDef {
  id: string;
  label: string;
  kind: "openai" | "ollama";
  /** OpenAI providers: API root the chat-completions call hangs off.
      Ollama: the server root. Cloudflare's URL carries an {account}
      placeholder filled from its account env var. */
  baseUrl: string;
  model: string;
  /** Env var holding the API key (openai providers only). The value is
      read by the transport, never logged or echoed. */
  apiKeyEnv?: string;
  /** Extra env var that must also be set (Cloudflare account id). */
  accountEnv?: string;
  /** Free tier may train on prompts (Gemini free tier) — surfaces can
      opt out of these providers with noTrainProviders. */
  trainsOnData?: boolean;
}

export type Env = Record<string, string | undefined>;

/** The five providers, in default chain order. Model ids are config:
    each can be overridden by its *_MODEL env var. */
export function providerDefs(env: Env): ProviderDef[] {
  return [
    // Groq free tier (official rate-limits page, checked 2026-12-08):
    // Llama models are no longer free there; the free chat models are
    // gpt-oss-120b / gpt-oss-20b and qwen3.8-27b at 30 RPM, 1,000
    // req/day, 8K tokens/min, 200K tokens/day. The 8K TPM is the
    // binding constraint for large prompts — it is why cloud prompts
    // are trimmed (trimKnowledgeDoc below), and a TPM 429 falls
    // through the chain like any other 429.
    { id: "groq", label: "Groq", kind: "openai", baseUrl: "https://api.groq.com/openai/v1", apiKeyEnv: "GROQ_API_KEY", model: env.GROQ_MODEL || "openai/gpt-oss-120b" },
    { id: "nvidia", label: "NVIDIA", kind: "openai", baseUrl: "https://integrate.api.nvidia.com/v1", apiKeyEnv: "NVIDIA_API_KEY", model: env.NVIDIA_MODEL || "nvidia/nemotron-3.5-lightning-30b-a3b" },
    { id: "gemini", label: "Google Gemini", kind: "openai", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", apiKeyEnv: "GEMINI_API_KEY", model: env.GEMINI_MODEL || "gemini-2.5-flash-lite", trainsOnData: true },
    { id: "cloudflare", label: "Cloudflare", kind: "openai", baseUrl: "https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1", apiKeyEnv: "CLOUDFLARE_API_KEY", accountEnv: "CLOUDFLARE_ACCOUNT_ID", model: env.CLOUDFLARE_MODEL || "@cf/meta/llama-3.3-70b-fp8-fast" },
    { id: "ollama", label: "Local model (on this server)", kind: "ollama", baseUrl: env.OLLAMA_URL || "http://127.0.0.1:11434", model: env.OLLAMA_MODEL || "qwen2.5:3b" },
  ];
}

/** A provider is usable when its key (and account id, if any) is set.
    Ollama needs nothing — it is always configured, always the floor.
    A provider with no key is skipped silently: with zero cloud keys
    the chain is exactly the old local-only behaviour. */
export function providerConfigured(def: ProviderDef, env: Env): boolean {
  if (def.kind === "ollama") return true;
  if (!def.apiKeyEnv || !env[def.apiKeyEnv]) return false;
  if (def.accountEnv && !env[def.accountEnv]) return false;
  return true;
}

export function providerBaseUrl(def: ProviderDef, env: Env): string {
  return def.accountEnv ? def.baseUrl.replace("{account}", env[def.accountEnv] ?? "") : def.baseUrl;
}

export interface ChainSurface {
  name: string;
  /** Provider ids in try order (config; see AI_CHAIN_ORDER). */
  order: string[];
  /** Max wait for a cloud provider's FIRST token before falling on. */
  firstTokenTimeoutMs: number;
  /** Total wait budget: once spent, the chain jumps straight to the
      local floor regardless of untried cloud providers. */
  totalBudgetMs: number;
  /** Live chat only: run the local generation in parallel with the
      first cloud attempt; first token wins, loser is cancelled. */
  hedgeLocal: boolean;
  /** Skip providers whose free tier may train on prompts. */
  noTrainProviders: boolean;
}

export const DEFAULT_ORDER = ["groq", "nvidia", "gemini", "cloudflare", "ollama"];

/** Live guest chat: tight timeouts, hedged local start, ~8s total
    budget before local serves regardless (Deep, 2026-12-08: guests
    don't wait). */
export function chatSurface(env: Env): ChainSurface {
  const order = (env.AI_CHAIN_ORDER || DEFAULT_ORDER.join(",")).split(",").map((s) => s.trim()).filter(Boolean);
  return { name: "chat", order, firstTokenTimeoutMs: 2500, totalBudgetMs: 8000, hedgeLocal: true, noTrainProviders: false };
}

/** Offline/background generation (future jobs): patient, sequential,
    no hedge. Not wired to any caller yet — the chain API accepts a
    surface so jobs can adopt it without changes here. */
export function offlineSurface(env: Env): ChainSurface {
  const order = (env.AI_CHAIN_ORDER || DEFAULT_ORDER.join(",")).split(",").map((s) => s.trim()).filter(Boolean);
  return { name: "offline", order, firstTokenTimeoutMs: 30000, totalBudgetMs: 180000, hedgeLocal: false, noTrainProviders: false };
}

/** Ordered, usable providers for a surface. Ollama is ALWAYS in the
    result (appended if the configured order somehow omits it) — the
    floor is not optional. */
export function resolveChain(surface: ChainSurface, env: Env): ProviderDef[] {
  const defs = new Map(providerDefs(env).map((d) => [d.id, d]));
  const out: ProviderDef[] = [];
  for (const id of surface.order) {
    const def = defs.get(id);
    if (!def) continue;
    if (surface.noTrainProviders && def.trainsOnData) continue;
    if (!providerConfigured(def, env)) continue;
    out.push(def);
  }
  const ollama = defs.get("ollama");
  if (ollama && !out.some((d) => d.id === "ollama")) out.push(ollama);
  return out;
}

// --- Chain runner ----------------------------------------------------

/** One provider attempt: given an abort signal, yields content deltas
    and RETURNS the full raw text. Transports live with the caller. */
export interface ChainAttempt {
  providerId: string;
  model: string;
  run: (signal: AbortSignal) => AsyncGenerator<string, string>;
}

/** A provider answered with an HTTP error status. Transports throw
    this so the chain can classify the failure for tracking (429 is a
    rate limit; anything else is a plain error). */
export class HttpFailure extends Error {
  constructor(public status: number, message?: string) { super(message ?? `HTTP ${status}`); }
}

export type AttemptOutcome = "served" | "rate_limited" | "error" | "timeout" | "validation_failed";

/** The attempt failed before producing any token (HTTP error, network
    error, first-token timeout, empty reply). The chain falls through
    to the next provider. An error AFTER the first token is NOT this —
    it propagates, and the caller ends the answer via its existing
    stopped/failed handling (no cross-provider resume mid-stream).
    `outcome` classifies the failure for the tracking log. */
export class PreTokenFailure extends Error {
  constructor(message: string, public outcome: "rate_limited" | "error" | "timeout" = "error") { super(message); }
}

/** One attempt's tracking record (metadata only — never prompts,
    answers, or keys). Emitted by runChain via opts.onAttempt: the
    winner and every failed attempt each produce exactly one record. */
export interface AttemptRecord {
  providerId: string;
  model: string;
  outcome: AttemptOutcome;
  ttftMs: number | null;
  totalMs: number;
  /** The provider attempted immediately before this one in the same
      chain run, or null when this attempt was first. */
  fellBackFrom: string | null;
}

export interface ChainResult { full: string; providerId: string }

interface DrainOpts {
  firstTokenTimeoutMs: number | null; // null = no first-token timeout (local floor)
  externalSignal?: AbortSignal;
}

/** Drain one attempt, yielding its deltas and returning the full text.
    Throws PreTokenFailure if it fails before the first delta; any
    later error propagates as-is. */
async function* drainAttempt(att: ChainAttempt, opts: DrainOpts): AsyncGenerator<string, string> {
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  opts.externalSignal?.addEventListener("abort", onAbort, { once: true });
  const gen = att.run(ctrl.signal);
  let full = "";
  let sawDelta = false;
  try {
    for (;;) {
      let next: IteratorResult<string, string>;
      try {
        if (!sawDelta && opts.firstTokenTimeoutMs != null) {
          let timer: ReturnType<typeof setTimeout> | undefined;
          try {
            next = await Promise.race([
              gen.next(),
              new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new PreTokenFailure("first-token timeout", "timeout")), opts.firstTokenTimeoutMs as number); }),
            ]);
          } finally { clearTimeout(timer); }
        } else {
          next = await gen.next();
        }
      } catch (e) {
        if (opts.externalSignal?.aborted) throw e;
        if (!sawDelta) {
          if (e instanceof PreTokenFailure) throw e;
          if (e instanceof HttpFailure) throw new PreTokenFailure(e.message, e.status === 429 ? "rate_limited" : "error");
          throw new PreTokenFailure(e instanceof Error ? e.message : String(e));
        }
        throw e; // mid-stream: no resume, caller handles
      }
      if (next.done) {
        const ret = typeof next.value === "string" ? next.value : full;
        if (!sawDelta && !ret.trim()) throw new PreTokenFailure("empty reply");
        return ret;
      }
      sawDelta = true;
      full += next.value;
      yield next.value;
    }
  } finally {
    opts.externalSignal?.removeEventListener("abort", onAbort);
    ctrl.abort();
    try { await gen.return(""); } catch { /* already finished */ }
  }
}

/** Race the first cloud attempt against the local floor: both start
    together (local is kept warm, so the hedge is free), whichever
    yields its first token first serves the answer and the loser is
    cancelled. If the cloud attempt stalls past its first-token
    timeout, it is dropped and the already-running local attempt
    continues — the guest never waits out a dead provider. Returns a
    virtual attempt whose drain resolves to the winner. */
function hedgedAttempt(cloud: ChainAttempt, local: ChainAttempt, cloudTimeoutMs: number, onWinner: (providerId: string) => void, onEvent?: (providerId: string, outcome: "timeout" | "error" | "rate_limited") => void): ChainAttempt {
  return {
    providerId: `${cloud.providerId}+hedge`,
    model: "",
    run: (signal) => (async function* (): AsyncGenerator<string, string> {
      const ctrls = { cloud: new AbortController(), local: new AbortController() };
      const link = (c: AbortController) => { if (signal.aborted) c.abort(); else signal.addEventListener("abort", () => c.abort(), { once: true }); };
      link(ctrls.cloud); link(ctrls.local);
      const gCloud = cloud.run(ctrls.cloud.signal);
      const gLocal = local.run(ctrls.local.signal);
      // The first pull on each side is made ONCE and its promise kept:
      // re-calling .next() would queue a second pull and lose the
      // first delta to the orphaned race promise.
      const pCloud = gCloud.next();
      const pLocal = gLocal.next();
      let full = "";
      try {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const raced = await Promise.race([
          pCloud.then((v) => ({ who: "cloud" as const, v }), (e) => ({ who: "cloud" as const, err: e as Error })),
          pLocal.then((v) => ({ who: "local" as const, v }), (e) => ({ who: "local" as const, err: e as Error })),
          new Promise<{ who: "timeout" }>((res) => { timer = setTimeout(() => res({ who: "timeout" }), cloudTimeoutMs); }),
        ]).finally(() => clearTimeout(timer));

        let winnerGen: AsyncGenerator<string, string>;
        let winnerFirst: IteratorResult<string, string>;
        if (raced.who === "timeout") {
          // Cloud stalled past its first-token budget: drop it; the
          // already-running local attempt serves (its pending first
          // pull is awaited, not re-issued).
          onEvent?.(cloud.providerId, "timeout");
          ctrls.cloud.abort();
          try { await gCloud.return(""); } catch { /* ignore */ }
          onWinner(local.providerId);
          winnerGen = gLocal;
          winnerFirst = await pLocal;
        } else if ("err" in raced && raced.err) {
          // One side failed before its first token: the other serves.
          const cloudFailed = raced.who === "cloud";
          onEvent?.(cloudFailed ? cloud.providerId : local.providerId, raced.err instanceof HttpFailure && raced.err.status === 429 ? "rate_limited" : "error");
          try {
            if (cloudFailed) { ctrls.cloud.abort(); onWinner(local.providerId); winnerGen = gLocal; winnerFirst = await pLocal; }
            else { ctrls.local.abort(); onWinner(cloud.providerId); winnerGen = gCloud; winnerFirst = await pCloud; }
          } catch (e2) {
            // The surviving side failed too: log it as well, then let
            // the failure propagate (the chain moves past the hedge).
            onEvent?.(cloudFailed ? local.providerId : cloud.providerId, e2 instanceof HttpFailure && e2.status === 429 ? "rate_limited" : "error");
            throw e2;
          }
        } else if ("v" in raced) {
          const cloudWon = raced.who === "cloud";
          const loserCtrl = cloudWon ? ctrls.local : ctrls.cloud;
          const loserGen = cloudWon ? gLocal : gCloud;
          loserCtrl.abort();
          try { await loserGen.return(""); } catch { /* ignore */ }
          onWinner(cloudWon ? cloud.providerId : local.providerId);
          winnerGen = cloudWon ? gCloud : gLocal;
          winnerFirst = raced.v;
        } else {
          throw new PreTokenFailure("hedge produced no winner");
        }
        let next = winnerFirst;
        for (;;) {
          if (next.done) {
            const ret = typeof next.value === "string" ? next.value : full;
            if (!full && !ret.trim()) throw new PreTokenFailure("empty reply");
            return ret || full;
          }
          full += next.value;
          yield next.value;
          next = await winnerGen.next();
        }
      } catch (e) {
        if (!full) throw e instanceof PreTokenFailure ? e : new PreTokenFailure(e instanceof Error ? e.message : String(e));
        throw e; // tokens already flowed: mid-stream rules apply
      } finally {
        ctrls.cloud.abort(); ctrls.local.abort();
      }
    })(),
  };
}

export interface RunChainOpts {
  surface: ChainSurface;
  /** Grounding validation of a completed reply. false = provider
      failure: the chain tries the next provider. */
  validate: (full: string) => boolean;
  signal?: AbortSignal;
  /** Tracking hook: called once per attempt (winner and failures)
      with metadata only. Fire-and-forget — a slow or throwing hook
      must never affect the answer, so callers should not await
      anything inside it. */
  onAttempt?: (rec: AttemptRecord) => void;
}

/** Run the chain: yields the winning attempt's deltas (plus, when a
    completed reply fails validation and the chain moves on, the next
    attempt's deltas — the caller's done event reconciles the final
    text, the same contract as the old completeness retry). RETURNS
    the winning {full, providerId}; if every attempt produced text but
    all failed validation, returns the FIRST produced text (the caller
    builds its safe fallback from it, matching lone-local behaviour);
    if no attempt produced anything, returns null. */
interface Produced { full: string; providerId: string; model: string; ttftMs: number | null; totalMs: number }

export async function* runChain(attempts: ChainAttempt[], opts: RunChainOpts): AsyncGenerator<string, ChainResult | null> {
  const started = Date.now();
  const { surface } = opts;
  const tried = new Set<string>();
  let firstProduced: ChainResult | null = null;

  // Tracking: every attempt emits exactly one record. fellBackFrom is
  // the provider attempted immediately before it in this run.
  let prevProvider: string | null = null;
  const emit = (rec: Omit<AttemptRecord, "fellBackFrom">) => {
    try { opts.onAttempt?.({ ...rec, fellBackFrom: prevProvider }); } catch { /* tracking never breaks an answer */ }
    prevProvider = rec.providerId;
  };

  const tryAttempt = async function* (att: ChainAttempt, timeoutMs: number | null): AsyncGenerator<string, Produced | null> {
    tried.add(att.providerId);
    const t0 = Date.now();
    let ttftMs: number | null = null;
    const g = drainAttempt(att, { firstTokenTimeoutMs: timeoutMs, externalSignal: opts.signal });
    try {
      for (;;) {
        const n = await g.next();
        if (n.done) return { full: n.value, providerId: att.providerId, model: att.model, ttftMs, totalMs: Date.now() - t0 };
        if (ttftMs === null) ttftMs = Date.now() - t0;
        yield n.value;
      }
    } catch (e) {
      // The synthetic hedge attempt never emits its own row: its two
      // real sides report through the hedge's event hook instead.
      const synthetic = att.providerId.includes("+hedge");
      if (e instanceof PreTokenFailure) {
        if (!synthetic) emit({ providerId: att.providerId, model: att.model, outcome: e.outcome, ttftMs: null, totalMs: Date.now() - t0 });
        return null;
      }
      if (!synthetic) emit({ providerId: att.providerId, model: att.model, outcome: "error", ttftMs, totalMs: Date.now() - t0 });
      throw e;
    }
  };

  /** Emit the served/validation_failed record for a produced reply. */
  const settle = (p: Produced): boolean => {
    const valid = opts.validate(p.full);
    emit({ providerId: p.providerId, model: p.model, outcome: valid ? "served" : "validation_failed", ttftMs: p.ttftMs, totalMs: p.totalMs });
    return valid;
  };

  let idx = 0;
  // Hedged start (live chat): first cloud attempt + local in parallel.
  const localAtt = attempts.find((a) => a.providerId === "ollama");
  if (surface.hedgeLocal && localAtt && attempts.length >= 2 && attempts[0].providerId !== "ollama") {
    let hedgeWinner = "";
    const hedgeT0 = Date.now();
    const hedge = hedgedAttempt(attempts[0], localAtt, surface.firstTokenTimeoutMs,
      (id) => { hedgeWinner = id; },
      (providerId, outcome) => {
        const dropped = attempts.find((a) => a.providerId === providerId);
        emit({ providerId, model: dropped?.model ?? "", outcome, ttftMs: null, totalMs: Date.now() - hedgeT0 });
      });
    // The hedge resolves its own winner; report the real provider id.
    const hedgeRun: ChainAttempt = {
      providerId: hedge.providerId,
      model: "",
      run: (signal) => (async function* (): AsyncGenerator<string, string> {
        const g = hedge.run(signal);
        let full = "";
        for (;;) {
          const n = await g.next();
          if (n.done) return n.value || full;
          full += n.value;
          yield n.value;
        }
      })(),
    };
    let produced: Produced | null = null;
    try {
      produced = yield* tryAttempt(hedgeRun, null);
    } catch (e) {
      if (!(e instanceof PreTokenFailure)) throw e;
    }
    tried.add(attempts[0].providerId); tried.add("ollama");
    idx = 1;
    if (produced) {
      const winnerId = hedgeWinner || attempts[0].providerId;
      const res: Produced = { ...produced, providerId: winnerId, model: attempts.find((a) => a.providerId === winnerId)?.model ?? "" };
      if (settle(res)) return { full: res.full, providerId: res.providerId };
      firstProduced ??= { full: res.full, providerId: res.providerId };
    }
  }

  for (; idx < attempts.length; idx++) {
    const att = attempts[idx];
    if (tried.has(att.providerId)) continue;
    const isLocal = att.providerId === "ollama";
    // Budget spent: jump straight to the local floor.
    if (!isLocal && Date.now() - started > surface.totalBudgetMs) {
      if (localAtt && !tried.has("ollama")) continue; // loop will reach it
      break;
    }
    let produced: Produced | null = null;
    try {
      produced = yield* tryAttempt(att, isLocal ? null : surface.firstTokenTimeoutMs);
    } catch (e) {
      if (!(e instanceof PreTokenFailure)) throw e;
    }
    if (!produced) continue;
    if (settle(produced)) return { full: produced.full, providerId: produced.providerId };
    firstProduced ??= { full: produced.full, providerId: produced.providerId };
  }
  return firstProduced;
}

// --- Prompt trimming -------------------------------------------------

const DOC_MENU_MARKER = "Menu (prices CAD):";
const TRIM_CAP = 4200;
const TRIM_STOP = new Set(["the", "a", "an", "and", "or", "of", "for", "with", "what", "is", "are", "do", "you", "have", "any", "me", "to", "in", "on", "your", "our", "it", "that", "this", "please", "can", "whats", "dish", "food", "menu", "recommend", "something", "good", "get", "got", "like", "want"]);

/** Question-trimmed knowledge doc for CLOUD providers (speed measure,
    2026-12-08): the always-on head (restaurant, address, hours,
    ordering, promotions, sold-out list) is kept whole; of the menu,
    only the sections relevant to the question are sent, up to a size
    cap — shorter prompts mean faster first tokens and less
    tokens-per-minute pressure on free tiers, especially for large
    menus. A generic question with no section match keeps the menu in
    order up to the cap. The LOCAL path never uses this: it keeps the
    full document (its prefix cache depends on byte-identical prompts,
    and its grounding was validated on the full doc). Grounding safety
    is unchanged either way — prices are validated server-side against
    the full menu, so a trimmed-away dish can never be priced by a
    cloud model without the chain rejecting the reply. */
export function trimKnowledgeDoc(doc: string, question: string): string {
  const menuAt = doc.indexOf(DOC_MENU_MARKER);
  if (menuAt < 0) return doc;
  const head = doc.slice(0, menuAt + DOC_MENU_MARKER.length);
  const sections = doc.slice(menuAt + DOC_MENU_MARKER.length).split(/\n(?=## )/).map((s) => s.trim()).filter(Boolean);
  if (sections.length <= 2 || head.length + sections.join("\n").length <= TRIM_CAP) return doc;
  const tokens = [...new Set(question.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !TRIM_STOP.has(w)))];
  const scored = sections.map((s, i) => {
    const low = s.toLowerCase();
    let score = 0;
    for (const t of tokens) if (low.includes(t)) score += low.startsWith(`## ${t}`) ? 3 : 1;
    return { s, i, score };
  });
  const picked = new Set<number>();
  let len = head.length;
  const take = (x: { s: string; i: number }) => { if (len + x.s.length + 1 <= TRIM_CAP) { picked.add(x.i); len += x.s.length + 1; } };
  for (const x of scored.filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.i - b.i)) take(x);
  if (!picked.size) for (const x of scored) { take(x); if (len >= TRIM_CAP) break; }
  return `${head}\n${sections.filter((_, i) => picked.has(i)).join("\n")}`;
}

