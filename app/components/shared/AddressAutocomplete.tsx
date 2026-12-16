"use client";
import { useEffect, useRef, useState } from "react";
import { inputCls } from "@/components/shared/primitives";

export interface PickedAddress { address: string; lat: number; lng: number }

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    name?: string; housenumber?: string; street?: string; city?: string;
    state?: string; postcode?: string; country?: string;
  };
}

// Free address autocomplete from Photon (photon.komoot.io), an
// OpenStreetMap-based geocoder — no API key, no paid service. Fair use:
// queries are debounced, only sent after 4+ characters, and cached for the
// session. If Photon is unreachable the field simply stays free-text and
// the order still submits (the server geocodes/falls back on its own).
export function AddressAutocomplete({ value, onChange, onPick, picked: _picked, biasLat, biasLng, placeholder, localityHint }: {
  value: string;
  onChange: (v: string) => void;
  onPick: (p: PickedAddress) => void;
  picked?: PickedAddress | null;
  biasLat?: number; biasLng?: number;
  placeholder?: string;
  /** Restaurant's city — appended once as a retry when a partial address
      (e.g. "2130 Anaquod") matches nothing on its own. */
  localityHint?: string;
}) {
  const [suggestions, setSuggestions] = useState<PickedAddress[]>([]);
  const [open, setOpen] = useState(false);
  const cacheRef = useRef(new Map<string, PickedAddress[]>());
  const seqRef = useRef(0);

  useEffect(() => {
    const q = value.trim();
    if (q.length < 4) { setSuggestions([]); setOpen(false); return; }
    const cached = cacheRef.current.get(q.toLowerCase());
    if (cached) { setSuggestions(cached); setOpen(cached.length > 0); return; }
    const seq = ++seqRef.current;
    const t = setTimeout(async () => {
      try {
        const queryPhoton = async (query: string): Promise<PickedAddress[]> => {
          const params = new URLSearchParams({ q: query, limit: "5", lang: "en" });
          if (biasLat !== undefined && biasLng !== undefined) {
            params.set("lat", String(biasLat)); params.set("lon", String(biasLng));
          }
          const res = await fetch(`https://photon.komoot.io/api/?${params.toString()}`);
          if (!res.ok) return [];
          const data = (await res.json()) as { features?: PhotonFeature[] };
          return (data.features ?? []).map((f) => {
            const p = f.properties;
            const street = [p.housenumber, p.street].filter(Boolean).join(" ");
            const head = street || p.name || "";
            const address = [head, p.city, p.state, p.postcode, p.country].filter(Boolean).join(", ");
            return { address, lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] };
          }).filter((s) => s.address);
        };
        let out = await queryPhoton(q);
        if (out.length === 0 && localityHint && !q.toLowerCase().includes(localityHint.toLowerCase())) {
          out = await queryPhoton(`${q} ${localityHint}`);
        }
        cacheRef.current.set(q.toLowerCase(), out);
        if (seq === seqRef.current) { setSuggestions(out); setOpen(out.length > 0); }
      } catch { /* offline / service down — free-text entry keeps working */ }
    }, 300);
    return () => clearTimeout(t);
  }, [value, biasLat, biasLng, localityHint]);

  return (
    <div className="relative">
      <input
        id="delivery-address"
        aria-label="Delivery address"
        value={value}
        onChange={(e) => { onChange(e.target.value); }}
        onFocus={() => { if (suggestions.length) setOpen(true); }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={placeholder ?? "Delivery address"}
        className={`${inputCls} w-full`}
        autoComplete="street-address"
        name="street-address"
      />
      {open && suggestions.length > 0 && (
        <ul className="absolute z-20 inset-x-0 top-full mt-1 bg-white border border-stone-200 rounded-xl shadow-lg overflow-hidden text-sm">
          {suggestions.map((s, i) => (
            <li key={`${s.address}-${i}`}>
              <button type="button" className="w-full min-h-11 flex items-center text-left px-3.5 py-2.5 hover:bg-stone-50 active:bg-stone-100"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { onPick(s); setOpen(false); }}>
                {s.address}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-[11px] text-stone-500 mt-1">Address suggestions © OpenStreetMap contributors</p>
    </div>
  );
}
