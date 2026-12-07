"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Search } from "lucide-react";

// Predictive search box (scope §23): debounced ~200ms, server-backed
// suggestions in a dropdown (max 8, scrollable), full keyboard navigation
// (up/down/enter/escape), and an optional top "Search for '…'" exact row.
// Rendering of a suggestion is the caller's job; selection and the exact
// row are callbacks.
export function SuggestBox<S>({ placeholder, ariaLabel, fetchSuggestions, renderSuggestion, onSelect, onExact, onQueryChange, dark = false }: {
  placeholder: string;
  ariaLabel: string;
  fetchSuggestions: (q: string) => Promise<S[]>;
  renderSuggestion: (s: S) => ReactNode;
  onSelect: (s: S) => void;
  /** When set, a top row "Search for '<q>'" appears and calls this. */
  onExact?: (q: string) => void;
  /** Mirrors every keystroke to the parent (e.g. to drive a full-results list). */
  onQueryChange?: (q: string) => void;
  dark?: boolean;
}) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<S[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const seq = useRef(0);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!q.trim()) { setItems([]); setOpen(false); return; }
    const t = setTimeout(async () => {
      const mine = ++seq.current;
      try {
        const res = await fetchSuggestions(q.trim());
        if (mine === seq.current) { setItems(res.slice(0, 8)); setOpen(true); setActive(-1); }
      } catch { /* suggestions are an enhancement — typing never breaks */ }
    }, 200);
    return () => clearTimeout(t);
  }, [q, fetchSuggestions]);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const rowCount = items.length + (onExact ? 1 : 0);
  const choose = (idx: number) => {
    if (onExact && idx === 0) { onExact(q.trim()); setOpen(false); return; }
    const s = items[idx - (onExact ? 1 : 0)];
    if (s) { onSelect(s); setOpen(false); }
  };

  return (
    <div ref={boxRef} className="relative">
      <label className={`flex items-center gap-2.5 bg-white border border-stone-300 rounded-xl px-3.5 min-h-12 focus-within:border-zinc-500 focus-within:ring-2 focus-within:ring-zinc-300 ${dark ? "" : "shadow-card"}`}>
        <Search className="w-5 h-5 text-stone-400 shrink-0" />
        <input value={q} onChange={(e) => { setQ(e.target.value); onQueryChange?.(e.target.value); }} placeholder={placeholder} aria-label={ariaLabel}
          role="combobox" aria-expanded={open} aria-controls="suggest-list" aria-activedescendant={active >= 0 ? `suggest-${active}` : undefined}
          onFocus={() => { if (items.length) setOpen(true); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, rowCount - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, -1)); }
            else if (e.key === "Enter" && open && active >= 0) { e.preventDefault(); choose(active); }
            else if (e.key === "Escape") setOpen(false);
          }}
          className="flex-1 min-w-0 bg-transparent outline-none text-base py-3" />
      </label>
      {open && rowCount > 0 && (
        <ul id="suggest-list" role="listbox" className="absolute inset-x-0 top-full mt-2 bg-white border border-stone-200 rounded-2xl shadow-[0_16px_40px_rgba(28,25,23,0.16)] overflow-y-auto max-h-80 z-40 py-1.5">
          {onExact && (
            <li id="suggest-0" role="option" aria-selected={active === 0}
              onMouseEnter={() => setActive(0)} onClick={() => choose(0)}
              className={`px-3.5 py-2.5 cursor-pointer flex items-center gap-2.5 text-[15px] ${active === 0 ? "bg-stone-100" : ""}`}>
              <Search className="w-4 h-4 text-stone-400 shrink-0" />
              <span className="truncate">Search for “<span className="font-medium">{q.trim()}</span>”</span>
            </li>
          )}
          {items.map((s, i) => {
            const idx = i + (onExact ? 1 : 0);
            return (
              <li key={idx} id={`suggest-${idx}`} role="option" aria-selected={active === idx}
                onMouseEnter={() => setActive(idx)} onClick={() => choose(idx)}
                className={`px-3.5 py-2 cursor-pointer ${active === idx ? "bg-stone-100" : ""}`}>
                {renderSuggestion(s)}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
