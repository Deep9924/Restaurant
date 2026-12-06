"use client";
import { useEffect, useRef } from "react";
import "maplibre-gl/dist/maplibre-gl.css";

// MapLibre GL + the public CARTO Voyager GL style, recoloured toward the
// clean Google-like palette (white roads, soft water/land) — the same
// approach as the LocalEvents app. No billed Google Maps API, no API key:
// the CARTO basemap GL style is served publicly from CARTO's CDN.
const CARTO_VOYAGER = "https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json";

function circlePolygon(lat: number, lng: number, radiusM: number): GeoJSON.Feature<GeoJSON.Polygon> {
  const pts: [number, number][] = [];
  const dLat = radiusM / 111320;
  const dLng = radiusM / (111320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    pts.push([lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [pts] } };
}

// Recolour Voyager layers toward the Google-like palette. Best-effort:
// any layer id/paint mismatch is skipped, the stock Voyager look remains.
function recolour(map: import("maplibre-gl").Map) {
  const style = map.getStyle();
  if (!style?.layers) return;
  for (const layer of style.layers) {
    const id = layer.id;
    const set = (prop: string, val: string) => {
      try { map.setPaintProperty(id, prop, val); } catch { /* layer lacks this paint prop */ }
    };
    if (layer.type === "background") set("background-color", "#f5f1ea");
    else if (id === "water" || id === "water_shadow") set("fill-color", "#a9d3e8");
    else if (id === "waterway") set("line-color", "#a9d3e8");
    else if (id.startsWith("landcover") || id.startsWith("park")) set("fill-color", "#d9e8cf");
    else if (id === "landuse_residential" || id === "landuse") set("fill-color", "#f5f1ea");
    else if (/_fill(_ramp|_noramp)?$/.test(id) && id.includes("road") || id.startsWith("aeroway") && id.includes("fill")) set("line-color", "#ffffff");
    else if (id.includes("_case")) set("line-color", "#ddd6ca");
  }
}

export function RadiusMap({ lat, lng, radiusM, accent, onMove, height = 260 }: {
  lat: number; lng: number; radiusM: number; accent: string;
  onMove?: (lat: number, lng: number) => void; height?: number;
}) {
  const elRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("maplibre-gl").Map | null>(null);
  const markerRef = useRef<import("maplibre-gl").Marker | null>(null);
  const propsRef = useRef({ lat, lng, radiusM, accent, onMove });
  propsRef.current = { lat, lng, radiusM, accent, onMove };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const maplibregl = (await import("maplibre-gl")).default;
      if (cancelled || !elRef.current || mapRef.current) return;
      const { lat: la, lng: ln, radiusM: rm, accent: ac, onMove: om } = propsRef.current;
      const map = new maplibregl.Map({
        container: elRef.current,
        style: CARTO_VOYAGER,
        center: [ln, la],
        zoom: rm > 2000 ? 11 : 15,
        attributionControl: { compact: true },
      });
      mapRef.current = map;
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      const marker = new maplibregl.Marker({ color: ac, draggable: Boolean(om) })
        .setLngLat([ln, la])
        .addTo(map);
      markerRef.current = marker;
      if (om) {
        marker.on("dragend", () => {
          const p = marker.getLngLat();
          propsRef.current.onMove?.(Math.round(p.lat * 1e6) / 1e6, Math.round(p.lng * 1e6) / 1e6);
        });
      }
      map.on("load", () => {
        recolour(map);
        map.addSource("radius", { type: "geojson", data: circlePolygon(propsRef.current.lat, propsRef.current.lng, propsRef.current.radiusM) });
        map.addLayer({ id: "radius-fill", type: "fill", source: "radius", paint: { "fill-color": propsRef.current.accent, "fill-opacity": 0.16 } });
        map.addLayer({ id: "radius-line", type: "line", source: "radius", paint: { "line-color": propsRef.current.accent, "line-width": 2 } });
        const b = new maplibregl.LngLatBounds();
        for (const c of circlePolygon(propsRef.current.lat, propsRef.current.lng, propsRef.current.radiusM).geometry.coordinates[0]) b.extend(c as [number, number]);
        map.fitBounds(b, { padding: 30, animate: false });
      });
    })();
    return () => { cancelled = true; mapRef.current?.remove(); mapRef.current = null; markerRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep circle/marker in sync with the form values.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markerRef.current?.setLngLat([lng, lat]);
    const src = map.getSource("radius") as import("maplibre-gl").GeoJSONSource | undefined;
    if (src) src.setData(circlePolygon(lat, lng, radiusM));
    try { map.setPaintProperty("radius-fill", "fill-color", accent); map.setPaintProperty("radius-line", "line-color", accent); } catch { /* not loaded yet */ }
  }, [lat, lng, radiusM, accent]);

  return <div ref={elRef} style={{ height }} className="w-full rounded-xl overflow-hidden border border-stone-200" aria-label="Coverage map" />;
}
