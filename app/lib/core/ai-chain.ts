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
    // Gemini default verified live 2026-12-08: gemini-2.5-flash-lite
    // returns 404 for new accounts; the -latest alias answers 200.
    { id: "gemini", label: "Google Gemini", kind: "openai", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", apiKeyEnv: "GEMINI_API_KEY", model: env.GEMINI_MODEL || "gemini-flash-lite-latest", trainsOnData: true },
    // Cloudflare default verified live 2026-12-08: the llama-3.3-70b
    // id returns 400 on this account; gpt-oss-20b answers 200.
    { id: "cloudflare", label: "Cloudflare", kind: "openai", baseUrl: "https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1", apiKeyEnv: "CLOUDFLARE_API_KEY", accountEnv: "CLOUDFLARE_ACCOUNT_ID", model: env.CLOUDFLARE_MODEL || "@cf/openai/gpt-oss-20b" },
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
      cloud cascade; first valid first token wins, loser is cancelled. */
  hedgeLocal: boolean;
  /** Last-resort local first-token deadline (ms), applied when the
      cloud cascade is exhausted and only the local floor is left.
      Null/undefined = legacy unbounded wait. Callers that have cloud
      providers configured set this so a wedged local slot fails fast
      into the polite fallback instead of hanging to the transport's
      own long abort. */
  floorFirstTokenTimeoutMs?: number | null;
  /** Skip providers whose free tier may train on prompts. */
  noTrainProviders: boolean;
}

export const DEFAULT_ORDER = ["groq", "nvidia", "gemini", "cloudflare", "ollama"];

/** Live guest chat: tight timeouts, hedged local start racing the
    whole cloud cascade, ~8s total budget for cloud attempts before
    the chain settles on the local floor (Deep, 2026-12-08: guests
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

// --- First-token race machinery (live chat) --------------------------

type FirstResult = { ok: true; r: IteratorResult<string, string> } | { ok: false; e: unknown };

interface StartedAttempt {
  att: ChainAttempt;
  gen: AsyncGenerator<string, string>;
  abort: () => void;
  /** The single first pull on the generator, wrapped so it never
      rejects — a pull that loses its race and fails later must not
      surface as an unhandled rejection. The SAME promise is re-raced
      against every cloud attempt, so the local first token is never
      re-pulled or lost. */
  first: Promise<FirstResult>;
  t0: number;
  ttftMs: number | null;
  full: string;
}

function startAttempt(att: ChainAttempt, externalSignal?: AbortSignal): StartedAttempt {
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  if (externalSignal) {
    if (externalSignal.aborted) ctrl.abort();
    else externalSignal.addEventListener("abort", onAbort, { once: true });
  }
  const gen = att.run(ctrl.signal);
  const first: Promise<FirstResult> = gen.next().then(
    (r) => ({ ok: true as const, r }),
    (e: unknown) => ({ ok: false as const, e }),
  );
  return {
    att, gen, first, t0: Date.now(), ttftMs: null, full: "",
    abort: () => { externalSignal?.removeEventListener("abort", onAbort); ctrl.abort(); },
  };
}

/** Abandon an attempt (race loser, or failed and replaced): cancel
    its transport via the abort signal — for Ollama that frees the
    llama-server slot as soon as the in-flight read errors out — and
    close the generator WITHOUT awaiting the close. The abort is the
    real cancellation; a wedged generator must never stall the chain. */
function abandonAttempt(s: StartedAttempt): void {
  s.abort();
  try { void s.gen.return("").catch(() => { /* already closed */ }); } catch { /* already closed */ }
}

/** Classify a pre-token failure the way the tracking log expects. */
function classifyFailure(e: unknown): "rate_limited" | "error" | "timeout" {
  if (e instanceof PreTokenFailure) return e.outcome;
  if (e instanceof HttpFailure) return e.status === 429 ? "rate_limited" : "error";
  return "error";
}

/** Drain a started attempt whose first pull already resolved with a
    content delta: yields the remaining deltas and returns the
    produced reply. Mid-stream errors propagate (no cross-provider
    resume — the caller ends the answer via its stopped/failed path). */
async function* drainStarted(s: StartedAttempt, first: IteratorResult<string, string>): AsyncGenerator<string, Produced> {
  let next = first;
  for (;;) {
    if (next.done) {
      const ret = typeof next.value === "string" ? next.value : s.full;
      return { full: ret || s.full, providerId: s.att.providerId, model: s.att.model, ttftMs: s.ttftMs ?? (Date.now() - s.t0), totalMs: Date.now() - s.t0 };
    }
    if (s.ttftMs === null) s.ttftMs = Date.now() - s.t0;
    s.full += next.value;
    yield next.value;
    next = await s.gen.next();
  }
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
      if (e instanceof PreTokenFailure) {
        emit({ providerId: att.providerId, model: att.model, outcome: e.outcome, ttftMs: null, totalMs: Date.now() - t0 });
        return null;
      }
      emit({ providerId: att.providerId, model: att.model, outcome: "error", ttftMs, totalMs: Date.now() - t0 });
      throw e;
    }
  };

  /** Emit the served/validation_failed record for a produced reply. */
  const settle = (p: Produced): boolean => {
    const valid = opts.validate(p.full);
    emit({ providerId: p.providerId, model: p.model, outcome: valid ? "served" : "validation_failed", ttftMs: p.ttftMs, totalMs: p.totalMs });
    return valid;
  };

  /** Hedged cascade (live chat): the local floor starts immediately,
      and each cloud attempt in chain order races the local first
      token. A cloud that fails pre-token (429 included) or stalls
      past its first-token deadline is dropped and the NEXT cloud gets
      its turn against the still-pending local pull — the cascade
      walks the whole cloud chain before the guest is committed to
      the local grind. (The original hedge committed to local the
      moment the first cloud failed fast: a Groq 429 turned into a
      16-35s local answer, and the spent budget then blocked every
      remaining cloud provider.) First valid first token wins; the
      loser is cancelled, which frees its Ollama slot / cloud stream.
      Returns the winning reply, or null when every racer failed. */
  const raceCascade = async function* (clouds: ChainAttempt[], localAtt: ChainAttempt): AsyncGenerator<string, Produced | null> {
    let local: StartedAttempt | null = startAttempt(localAtt, opts.signal);
    tried.add(localAtt.providerId);

    /** Drain a race winner; a mid-stream death emits the same error
        record the sequential path produces, then propagates. */
    const drainWinner = async function* (s: StartedAttempt, first: IteratorResult<string, string>): AsyncGenerator<string, Produced> {
      try {
        return yield* drainStarted(s, first);
      } catch (e) {
        emit({ providerId: s.att.providerId, model: s.att.model, outcome: "error", ttftMs: s.ttftMs, totalMs: Date.now() - s.t0 });
        throw e;
      }
    };

    /** The local floor's first pull resolved: a win (drain and
        return it), a one-shot completion, or a failure — recorded,
        local leaves the race, and the caller keeps cascading. */
    const localResolved = async function* (r: FirstResult): AsyncGenerator<string, Produced | null> {
      const s = local as StartedAttempt;
      if (!r.ok) {
        if (opts.signal?.aborted) { abandonAttempt(s); throw r.e; }
        emit({ providerId: s.att.providerId, model: s.att.model, outcome: classifyFailure(r.e), ttftMs: null, totalMs: Date.now() - s.t0 });
        abandonAttempt(s);
        local = null;
        return null;
      }
      if (r.r.done) {
        const full = typeof r.r.value === "string" ? r.r.value : "";
        if (!full.trim()) {
          emit({ providerId: s.att.providerId, model: s.att.model, outcome: "error", ttftMs: null, totalMs: Date.now() - s.t0 });
          abandonAttempt(s);
          local = null;
          return null;
        }
        return { full, providerId: s.att.providerId, model: s.att.model, ttftMs: Date.now() - s.t0, totalMs: Date.now() - s.t0 };
      }
      return yield* drainWinner(s, r.r);
    };

    for (const cloudAtt of clouds) {
      if (opts.signal?.aborted) { if (local) abandonAttempt(local); throw new Error("chain aborted"); }
      // Total budget spent: stop starting new clouds, settle on local.
      if (Date.now() - started > surface.totalBudgetMs) break;
      const cloud = startAttempt(cloudAtt, opts.signal);
      tried.add(cloudAtt.providerId);
      const deadlineAt = Math.min(cloud.t0 + surface.firstTokenTimeoutMs, started + surface.totalBudgetMs);
      let cloudSettled = false;
      while (!cloudSettled) {
        const remaining = deadlineAt - Date.now();
        if (remaining <= 0) {
          emit({ providerId: cloudAtt.providerId, model: cloudAtt.model, outcome: "timeout", ttftMs: null, totalMs: Date.now() - cloud.t0 });
          abandonAttempt(cloud);
          cloudSettled = true;
          break;
        }
        let timer: ReturnType<typeof setTimeout> | undefined;
        const parts: Promise<{ who: string; r?: FirstResult }>[] = [
          cloud.first.then((r) => ({ who: "cloud", r })),
          new Promise<{ who: string }>((res) => { timer = setTimeout(() => res({ who: "timeout" }), remaining); }),
        ];
        if (local) parts.push(local.first.then((r) => ({ who: "local", r })));
        const res = await Promise.race(parts).finally(() => clearTimeout(timer));
        if (res.who === "timeout") {
          emit({ providerId: cloudAtt.providerId, model: cloudAtt.model, outcome: "timeout", ttftMs: null, totalMs: Date.now() - cloud.t0 });
          abandonAttempt(cloud);
          cloudSettled = true;
        } else if (res.who === "cloud") {
          const r = res.r as FirstResult;
          cloudSettled = true;
          if (!r.ok) {
            if (opts.signal?.aborted) { abandonAttempt(cloud); if (local) abandonAttempt(local); throw r.e; }
            emit({ providerId: cloudAtt.providerId, model: cloudAtt.model, outcome: classifyFailure(r.e), ttftMs: null, totalMs: Date.now() - cloud.t0 });
            abandonAttempt(cloud);
          } else if (r.r.done) {
            const full = typeof r.r.value === "string" ? r.r.value : "";
            if (!full.trim()) {
              emit({ providerId: cloudAtt.providerId, model: cloudAtt.model, outcome: "error", ttftMs: null, totalMs: Date.now() - cloud.t0 });
              abandonAttempt(cloud);
            } else {
              if (local) abandonAttempt(local);
              return { full, providerId: cloudAtt.providerId, model: cloudAtt.model, ttftMs: Date.now() - cloud.t0, totalMs: Date.now() - cloud.t0 };
            }
          } else {
            if (local) abandonAttempt(local);
            return yield* drainWinner(cloud, r.r);
          }
        } else {
          // Local resolved while this cloud was still in flight.
          const r = res.r as FirstResult;
          const localWon = r.ok && (!r.r.done || (typeof r.r.value === "string" && r.r.value.trim().length > 0));
          if (localWon) abandonAttempt(cloud);
          const produced = yield* localResolved(r);
          if (produced) return produced;
          // Local failed and is out of the race; this cloud keeps
          // its remaining deadline — loop and race it alone.
        }
      }
    }

    // Clouds exhausted (or the budget stopped new starts): the floor
    // serves if it is still alive — bounded by the floor deadline
    // when the caller set one, so a wedged local slot fails fast
    // into the polite fallback instead of hanging to the transport
    // timeout.
    if (local) {
      const floorMs = surface.floorFirstTokenTimeoutMs ?? null;
      if (floorMs == null) {
        const produced = yield* localResolved(await local.first);
        if (produced) return produced;
      } else {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const res = await Promise.race([
          local.first.then((r) => ({ who: "local" as const, r })),
          new Promise<{ who: "timeout" }>((r) => { timer = setTimeout(() => r({ who: "timeout" }), floorMs); }),
        ]).finally(() => clearTimeout(timer));
        if (res.who === "timeout") {
          const s = local;
          emit({ providerId: s.att.providerId, model: s.att.model, outcome: "timeout", ttftMs: null, totalMs: Date.now() - s.t0 });
          abandonAttempt(s);
          local = null;
        } else {
          const produced = yield* localResolved(res.r);
          if (produced) return produced;
        }
      }
    }
    return null;
  };

  const localAtt = attempts.find((a) => a.providerId === "ollama");
  if (surface.hedgeLocal && localAtt && attempts.length >= 2 && attempts[0].providerId !== "ollama") {
    const produced = yield* raceCascade(attempts.filter((a) => a.providerId !== "ollama"), localAtt);
    if (produced) {
      if (settle(produced)) return { full: produced.full, providerId: produced.providerId };
      firstProduced ??= { full: produced.full, providerId: produced.providerId };
    }
  }

  for (let idx = 0; idx < attempts.length; idx++) {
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
  // The [id N] markers come OUT of the cloud copy: dish cards are
  // matched server-side by exact name, so the ids are pure token
  // waste for a cloud model (~9 chars × every dish, on every call,
  // against tight free-tier token budgets). The local path keeps the
  // full doc — ids included — untouched.
  const stripIds = (s: string) => s.replace(/\[id \d+\] /g, "");
  const menuAt = doc.indexOf(DOC_MENU_MARKER);
  if (menuAt < 0) return stripIds(doc);
  const head = doc.slice(0, menuAt + DOC_MENU_MARKER.length);
  const sections = doc.slice(menuAt + DOC_MENU_MARKER.length).split(/\n(?=## )/).map((s) => s.trim()).filter(Boolean);
  if (sections.length <= 2 || head.length + sections.join("\n").length <= TRIM_CAP) return stripIds(doc);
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
  return stripIds(`${head}\n${sections.filter((_, i) => picked.has(i)).join("\n")}`);
}

