/** Thèmes de l'interface (cookie non sensible, lu côté serveur pour éviter tout flash au chargement). */
export const THEMES = [
  { id: "minuit", label: "Minuit", swatch: "#c6f432", ground: "#0b0b0c" },
  { id: "corail", label: "Corail", swatch: "#e4513d", ground: "#f6ede7" },
  { id: "lagune", label: "Lagune", swatch: "#129c8f", ground: "#edf3f0" },
  { id: "lavande", label: "Lavande", swatch: "#7357ea", ground: "#f1eef9" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];
export const THEME_COOKIE = "nos_theme";
export const DEFAULT_THEME: ThemeId = "minuit";

export function parseTheme(v: string | undefined | null): ThemeId {
  return THEMES.some((t) => t.id === v) ? (v as ThemeId) : DEFAULT_THEME;
}

/** Couleurs des graphiques par thème (SVG : valeurs explicites, validées dataviz sur la surface du thème). */
export const CHART_COLORS: Record<ThemeId, { series: string; grid: string; axis: string; surface: string }> = {
  minuit: { series: "#7fae14", grid: "rgba(255,255,255,0.07)", axis: "#a1a1a6", surface: "#141416" },
  corail: { series: "#d4513f", grid: "rgba(74,45,38,0.08)", axis: "#6e5f5b", surface: "#fbf4f0" },
  lagune: { series: "#0f9488", grid: "rgba(20,60,55,0.08)", axis: "#6e5f5b", surface: "#f3f8f7" },
  lavande: { series: "#6a4ce2", grid: "rgba(50,35,100,0.08)", axis: "#6e5f5b", surface: "#f6f4fc" },
};
