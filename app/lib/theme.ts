// Per-tenant theming (scope §20). A tenant's theme = logo, cover photo,
// primary + accent colours, and one of a small set of presets. Presets are
// token sets (display font, corner radius, heading treatment) applied via a
// `data-preset` attribute on the tenant-facing wrapper; colours flow
// through CSS variables (--brand / --primary / --ring) so every guest
// surface — table menu, website ordering, embed — wears the same skin.

export const THEME_PRESETS = ["classic", "modern", "bold"] as const;
export type ThemePreset = (typeof THEME_PRESETS)[number];

export function themePresetOf(v: string | null | undefined): ThemePreset {
  return (THEME_PRESETS as readonly string[]).includes(v ?? "") ? (v as ThemePreset) : "classic";
}

export const PRESET_LABELS: Record<ThemePreset, string> = {
  classic: "Classic — serif headings, warm and traditional",
  modern: "Modern — clean sans headings, soft round corners",
  bold: "Bold — strong uppercase headings, sharp corners",
};

export interface ThemePresetTokens {
  id: ThemePreset;
  label: string;
  blurb: string;
  fontDisplay: string;
  fontBody: string;
  cardRadius: string;
}

const SANS = 'ui-sans-system, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

export const THEME_PRESET_LIST: ThemePresetTokens[] = [
  { id: "classic", label: "Classic", blurb: "serif headings, warm and traditional", fontDisplay: 'Georgia, "Times New Roman", serif', fontBody: SANS, cardRadius: "1rem" },
  { id: "modern", label: "Modern", blurb: "clean sans headings, soft round corners", fontDisplay: SANS, fontBody: SANS, cardRadius: "1.25rem" },
  { id: "bold", label: "Bold", blurb: "strong uppercase headings, sharp corners", fontDisplay: '"Arial Black", "Archivo Black", ' + SANS, fontBody: SANS, cardRadius: "0.375rem" },
];

/** Full token set for a preset id (unknown ids fall back to Classic). */
export function presetOf(v: string | null | undefined): ThemePresetTokens {
  return THEME_PRESET_LIST.find((p) => p.id === themePresetOf(v)) ?? THEME_PRESET_LIST[0];
}

/** WCAG relative luminance of a #rrggbb colour (0 = black, 1 = white). */
export function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
}

/** Contrast ratio between two #rrggbb colours (1–21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** White text is used on brand-coloured buttons and headers throughout the
    guest surfaces. Below this ratio against white, a primary colour is
    rejected at save time — the page would be unreadable. */
export const MIN_BRAND_CONTRAST = 2.6;
export function brandColourProblem(primary: string): string | null {
  if (!/^#[0-9a-f]{6}$/i.test(primary.trim())) return "Primary colour must be a hex colour like #b3401e";
  const ratio = contrastRatio(primary, "#ffffff");
  if (ratio < MIN_BRAND_CONTRAST) {
    return `That primary colour is too light for the white text used on buttons and headers (contrast ${ratio.toFixed(1)}:1). Pick a deeper shade.`;
  }
  return null;
}

/** The readable ink colour to put on top of a brand colour. */
export function inkOn(hex: string): string {
  return contrastRatio(hex, "#ffffff") >= contrastRatio(hex, "#1c1917") ? "#ffffff" : "#1c1917";
}
