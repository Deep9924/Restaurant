import assert from "node:assert";
import { trimKnowledgeDoc } from "../lib/core/ai-chain";

const head = [
  "Restaurant: Test Place",
  "Address: 1 Main St",
  "Hours: 09:00-22:00 (America/Regina)",
  "Ordering: dine-in at tables; website pickup and delivery.",
  "Promotions live today:",
  "- Burger Week: Ember Burger — special price $14.00.",
  "Sold out today (do NOT recommend these; if asked, say they are sold out): Truffle Fries.",
  "Menu (prices CAD):",
].join("\n");
const sections = [
  "## Burgers\n[id 1] Ember Burger | $16.00 | Beef burger with cheddar",
  "## Sushi\n[id 2] Salmon Nigiri | $12.00 | Fresh salmon on rice",
  "## Salads\n[id 3] Garden Salad | $11.00 | Greens and herbs",
  "## Desserts\n[id 4] Chocolate Cake | $8.00 | Rich chocolate layer cake",
  "## Pasta\n[id 5] Alfredo Pasta | $15.00 | Creamy alfredo sauce",
  "## Tacos\n[id 6] Beef Tacos | $13.00 | Three beef tacos",
];
const doc = head + "\n" + sections.join("\n");

// Small doc: content unchanged except the [id N] markers, which the
// cloud copy always strips (cards are matched server-side by name;
// the ids are pure token waste for a cloud model).
const stripped = doc.replace(/\[id \d+\] /g, "");
assert.equal(trimKnowledgeDoc(doc, "anything"), stripped);
assert.ok(!trimKnowledgeDoc(doc, "anything").includes("[id "), "ids stripped");
assert.ok(trimKnowledgeDoc(doc, "anything").includes("Ember Burger | $16.00"), "names/prices kept");

// Question about sushi: head kept whole, sushi section kept, doc shrinks
const t = trimKnowledgeDoc(doc + "\n" + sections.join("\n"), "do you have sushi or nigiri?");
assert.ok(t.startsWith("Restaurant: Test Place"), "head preserved");
assert.ok(t.includes("Promotions live today:"), "promos kept");
assert.ok(t.includes("Sold out today"), "sold-out list kept");
assert.ok(t.includes("Salmon Nigiri"), "matched section kept");

// Generic question on a big doc: still returns head + capped menu
const big = head + "\n" + sections.concat(sections.map((s) => s.replace(/\[id \d\]/, "[id 9]"))).join("\n");
const g = trimKnowledgeDoc(big, "what do you recommend?");
assert.ok(g.startsWith("Restaurant: Test Place"));
assert.ok(g.length <= 4200 + 400, `generic trim length ${g.length}`);

// Short-circuit: no menu marker -> unchanged
assert.equal(trimKnowledgeDoc("no menu here", "x"), "no menu here");
console.log("PASS trimKnowledgeDoc (4 checks)");
