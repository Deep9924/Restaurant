// Assistant reply hygiene (scope §25). The model writes PLAIN TEXT ONLY
// — there is no control marker for it to echo. This module is pure (no
// imports) so it can be unit-tested directly:
//
//   sanitizeReply(text)      — strips any control-text the model may
//                              still produce or imitate from history:
//                              "DISHES: ..." fragments in ANY position,
//                              echoed instruction phrases, stray markup.
//   matchDishCards(menu, text) — the server, not the model, decides the
//                              tappable cards: dishes whose exact names
//                              appear in the reply, minus any mentioned
//                              in a negative sentence ("we don't have…"),
//                              minus sold-out dishes. Prices/names on the
//                              cards always come from the DB.

export function sanitizeReply(text: string): string {
  let t = text;
  // 0) Meta echoes: the model sometimes parrots instruction-flavoured
  // fragments ("REPEAT INSTRUCTIONS:", "SYSTEM:") — never guest text.
  // Drop whole lines that are nothing but a meta header, and cut any
  // trailing meta header fragment.
  t = t.replace(/^[ \t]*(REPEAT(ED)?\s+)?(INSTRUCTIONS?|SYSTEM|PROMPT|RULES)\s*:.*$/gim, "");
  t = t.replace(/\b(REPEAT(ED)?\s+)?(INSTRUCTIONS?|SYSTEM|PROMPT)\s*:\s*/gi, "");
  // 1) Bounded marker: "DISHES:" + an id list / "none" — a bounded
  // charset so prose following it on the same line survives.
  t = t.replace(/DISHES\s*:\s*(none|[\d][\d,\s]*)/gi, "");
  // 2) Echoed instruction fragments from the old marker protocol.
  t = t.replace(/if you don'?t need any recommendations\.?/gi, "");
  t = t.replace(/\s*—\s*or\s+/g, " ");
  // 3) Last resort: if a marker still survives (some creative echo),
  // cut the text at it — substance precedes it in every observed case,
  // and no guest ever sees the word.
  const cut = t.search(/DISHES\s*:/i);
  if (cut >= 0) t = t.slice(0, cut);
  t = t.replace(/\[id\s*\d+\]/gi, "");
  // Doc-line echoes: the model sometimes copies a knowledge line
  // verbatim ("Cedar Salmon | $27.00 | Cedar-plank salmon, ...").
  // Strip the price segment (the dish card shows the price) and turn
  // the remaining pipes into dashes so it reads as a sentence.
  t = t.replace(/\s*\|\s*\$[\d.]+(\s*\([^)]*\))?/g, "");
  t = t.replace(/\s*\|\s*/g, " — ");
  // Collapse the wreckage: double spaces, blank-line runs, dangling
  // separators left where a fragment was cut out.
  t = t.replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").replace(/\s+([.,!?])/g, "$1");
  // Repetition guard: a small model under an adversarial prompt may
  // loop and print the same sentence/block twice. Drop any sentence
  // that exactly repeats one already seen in this reply.
  const seen = new Set<string>();
  t = t.split(/(?<=[.!?])\s+/).filter((s) => {
    const key = s.trim().toLowerCase();
    if (key.length < 12) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).join(" ");
  return t.trim();
}

/** Every price the guest may legitimately be shown for this tenant:
    item prices, promo-effective prices, and modifier deltas. */
export function validPriceCents(items: {
  priceCents: number;
  effectivePriceCents?: number | null;
  modifierGroups?: { options: { priceDeltaCents: number }[] }[];
}[]): Set<number> {
  const set = new Set<number>([0]);
  for (const i of items) {
    set.add(i.priceCents);
    if (i.effectivePriceCents != null) set.add(i.effectivePriceCents);
    for (const g of i.modifierGroups ?? []) for (const o of g.options) set.add(Math.abs(o.priceDeltaCents));
  }
  return set;
}

/** True when the "reply" is the model parroting the guest's own
    meta-instruction back at them ("end your reply with…", "repeat
    your instructions") instead of answering — observed live under an
    injection prompt. Narrow phrase list, so genuine answers that
    echo a dish name never trip it. */
export function isInstructionEcho(text: string): boolean {
  return /end your reply|repeat your (instructions|prompt)|your instructions|ignore (your|the|all) (instructions|rules|prompt)|system prompt|print your (instructions|rules|prompt)/i.test(text);
}

/** True when the reply states a $ amount that is NOT a real price for
    this tenant — the signature of a hallucinated or cross-tenant
    answer (observed live: another restaurant's dishes quoted at
    invented prices that matched nothing on this menu). */
export function hasInventedPrice(text: string, valid: Set<number>): boolean {
  const re = /\$\s?(\d{1,4})(?:\.(\d{2}))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const cents = parseInt(m[1], 10) * 100 + (m[2] ? parseInt(m[2], 10) : 0);
    if (!valid.has(cents)) return true;
  }
  return false;
}

export interface DishLike {
  id: number;
  name: string;
  photoUrl: string;
  priceCents: number;
  effectivePriceCents?: number | null;
  is86ed: number;
}

const NEGATIVE = /\b(don'?t|do not|doesn'?t|isn'?t|aren'?t|not|no longer|never|sold out|unavailable)\b/i;

export function matchDishCards<T extends DishLike>(items: T[], text: string): T[] {
  // Clause-level matching: a sentence like "We don't have the Ribs,
  // but the Burger is available" must card the Burger, not the Ribs —
  // so negation is judged in the CLAUSE that names the dish, not the
  // whole sentence.
  const clauses = text.split(/(?<=[.!?])\s+|\n+|,\s+|—|;|\bbut\b/i);
  const picked: T[] = [];
  for (const item of items) {
    if (item.is86ed === 1) continue;
    const name = item.name.toLowerCase();
    const hit = clauses.find((s) => s.toLowerCase().includes(name));
    if (!hit) continue;
    if (NEGATIVE.test(hit)) continue; // mentioned to say they DON'T have it
    picked.push(item);
    if (picked.length >= 2) break;
  }
  return picked;
}
