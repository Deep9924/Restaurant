"use client";
import { useState } from "react";
import { Check, X } from "lucide-react";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { money } from "@/components/shared/format";
import { inputCls } from "@/components/shared/primitives";
import { QtyStepper } from "@/components/shared/QtyStepper";
import type { GuestCartLine, MenuItem, ModifierGroup, ModifierOption } from "@/lib/client/types";

const NOTE_CHIPS = ["No onion", "Extra spicy", "Less salt", "Allergy — see note"];

export function ItemSheet({ item, brand, canOrder, initial, onClose, onAdd, onSave }: {
  item: MenuItem; brand: string;
  /** False in menu-only mode: the dish can be browsed, not ordered. */
  canOrder: boolean;
  /** When set, the sheet edits this existing cart line in place. */
  initial?: GuestCartLine | null;
  onClose: () => void;
  onAdd: (l: GuestCartLine) => void;
  onSave?: (l: GuestCartLine) => void;
}) {
  const editing = Boolean(initial);
  const [qty, setQty] = useState(initial?.qty ?? 1);
  const [sel, setSel] = useState<Record<number, number[]>>(() => {
    if (!initial) return {};
    const out: Record<number, number[]> = {};
    for (const g of item.modifierGroups) {
      const picked = g.options.filter((o) => initial.modifierIds.includes(o.id)).map((o) => o.id);
      if (picked.length) out[g.id] = picked;
    }
    return out;
  });
  // Note chips write into the instructions text; when editing, the saved
  // instructions come back as one text block in the notes field.
  const [chips, setChips] = useState<string[]>([]);
  const [notes, setNotes] = useState(initial?.instructions ?? "");
  const [allergen, setAllergen] = useState(initial?.allergenNote ?? "");
  const toggle = (g: ModifierGroup, opt: ModifierOption) => {
    const cur = sel[g.id] ?? [];
    if (cur.includes(opt.id)) setSel({ ...sel, [g.id]: cur.filter((x) => x !== opt.id) });
    else if (g.maxPicks <= 1) setSel({ ...sel, [g.id]: [opt.id] });
    else if (cur.length < g.maxPicks) setSel({ ...sel, [g.id]: [...cur, opt.id] });
  };
  const chosen = item.modifierGroups.flatMap((g) => g.options.filter((o) => (sel[g.id] ?? []).includes(o.id)));
  const unit = (item.effectivePriceCents ?? item.priceCents) + chosen.reduce((a, o) => a + o.priceDeltaCents, 0);
  const missingRequired = item.modifierGroups.some((g) => g.required === 1 && !(sel[g.id]?.length));
  const buildLine = (): GuestCartLine => ({
    key: initial?.key ?? `${item.id}-${Date.now()}`,
    itemId: item.id, name: item.name, unitCents: unit, qty,
    modifierIds: chosen.map((o) => o.id), modifierNames: chosen.map((o) => o.name),
    instructions: [...chips, notes.trim()].filter(Boolean).join("; "), allergenNote: allergen,
  });
  return (
    <Drawer open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DrawerContent className="mx-auto max-h-[92dvh] w-full max-w-md overflow-hidden rounded-t-3xl">
        <DrawerTitle className="sr-only">{item.name}</DrawerTitle>
        <DrawerDescription className="sr-only">{item.description}</DrawerDescription>
        {/* Close sits over the photo — no handle bar, no white strip. */}
        <DrawerClose asChild>
          <button aria-label="Close" className="absolute top-3 right-3 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-white/95 text-stone-700 shadow-md transition duration-150 active:scale-95">
            <X className="h-5 w-5" />
          </button>
        </DrawerClose>
        {/* Photo header, edge to edge at the very top of the sheet. */}
        {item.photoUrl && (
          <div className="relative shrink-0">
            <img src={item.photoUrl} alt={item.name} className="w-full h-52 object-cover" />
          </div>
        )}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="px-5 pt-5 pb-6">
            <div className="flex justify-between items-baseline gap-3"><h3 className="font-display text-[26px] leading-tight">{item.name}</h3>{item.promo ? <span className="shrink-0 text-right"><span className="block text-sm text-stone-400 line-through tabular-nums">{money(item.priceCents)}</span><span className="block font-semibold tabular-nums text-lg text-red-700">{money(item.effectivePriceCents ?? item.priceCents)}</span></span> : <span className="font-semibold tabular-nums text-lg">{money(item.priceCents)}</span>}</div>
            <p className="text-[15px] text-stone-500 mt-1.5 leading-relaxed">{item.description}</p>
            {item.allergens.length > 0 && <p className="text-xs text-stone-400 mt-2">Contains: {item.allergens.join(", ")}</p>}
            {item.modifierGroups.map((g) => (
              <div key={g.id} className="mt-6">
                <div className="flex items-baseline justify-between">
                  <div className="font-semibold text-[15px]">{g.name}</div>
                  <div className="text-xs text-stone-400">{g.required === 1 ? "Required" : g.maxPicks > 1 ? `Pick up to ${g.maxPicks}` : "Optional"}</div>
                </div>
                <div className="grid gap-2 mt-2.5">
                  {g.options.map((o) => {
                    const on = (sel[g.id] ?? []).includes(o.id);
                    const single = g.maxPicks <= 1;
                    return (
                      <button key={o.id} onClick={() => toggle(g, o)} aria-pressed={on}
                        className="flex items-center gap-3 px-3.5 min-h-12 rounded-xl border text-left text-[15px] transition duration-150 active:scale-[0.99]"
                        style={on ? { borderColor: brand, backgroundColor: `${brand}0f` } : { borderColor: "#e7e5e4" }}>
                        <span className={`w-5 h-5 ${single ? "rounded-full" : "rounded-md"} border-2 flex items-center justify-center shrink-0 transition duration-150`}
                          style={on ? { background: brand, borderColor: brand } : { borderColor: "#d6d3d1" }}>
                          {on && (single ? <span className="w-2 h-2 rounded-full bg-white" /> : <Check className="w-3.5 h-3.5 text-white" />)}
                        </span>
                        <span className={`flex-1 ${on ? "font-medium" : ""}`}>{o.name}</span>
                        <span className="tabular-nums text-stone-500">{o.priceDeltaCents ? `+${money(o.priceDeltaCents)}` : ""}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            {canOrder && (
              <div className="mt-6">
                <div className="font-semibold text-[15px] mb-2">Notes for the kitchen</div>
                <div className="flex flex-wrap gap-2 mb-2.5">
                  {NOTE_CHIPS.map((chip) => {
                    const on = chips.includes(chip);
                    return (
                      <button key={chip} aria-pressed={on} onClick={() => setChips(on ? chips.filter((c) => c !== chip) : [...chips, chip])}
                        className={`min-h-11 px-3.5 rounded-full border text-[13px] font-medium transition duration-150 active:scale-[0.97] ${on ? "bg-stone-900 text-white border-stone-900" : "bg-white border-stone-300 text-stone-700"}`}>{chip}</button>
                    );
                  })}
                </div>
                <textarea data-vaul-no-drag value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={`${inputCls} resize-none`} placeholder="Anything else?" />
                <input data-vaul-no-drag value={allergen} onChange={(e) => setAllergen(e.target.value)} className={`${inputCls} mt-2.5`} placeholder="Allergy note (optional)" aria-label="Allergy note (optional)" />
              </div>
            )}
          </div>
        </div>
        {/* Add-to-cart bar: sticky at the BOTTOM (the guest's thumb is
            already there), always visible while the options above scroll.
            Its bottom padding is 24px + the phone's safe area — the same
            breathing-room rule as the review sheet — so the action never
            sits tucked against the screen edge. This is the sheet's one
            Add action. */}
        <div className="shrink-0 border-t border-stone-200 bg-white px-5 pt-3" style={{ paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom))" }}>
          {canOrder ? (
            <>
              {missingRequired && <p className="text-xs text-amber-700 mb-2">Choose the required options first — they&rsquo;re marked above.</p>}
              <div className="flex items-center gap-3">
                <QtyStepper qty={qty} onQty={(q) => setQty(Math.max(1, q))} />
                <button disabled={missingRequired} onClick={() => { const line = buildLine(); if (editing && onSave) onSave(line); else onAdd(line); }}
                  className="btn-brand flex-1 min-h-12 rounded-xl text-white font-semibold transition duration-150 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100" style={{ background: brand }}>
                  {editing ? "Save" : "Add"} · {money(unit * qty)}
                </button>
              </div>
            </>
          ) : (
            <p className="text-sm text-stone-500 text-center py-1.5">Ordering opens when staff start your table — ask any server.</p>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
