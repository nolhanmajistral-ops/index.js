/** Thèmes de l'interface (cookie non sensible, lu côté serveur pour éviter tout flash au chargement). */
export const THEMES = [
  { id: "corail", label: "Corail", swatch: "#e4513d" },
  { id: "lagune", label: "Lagune", swatch: "#129c8f" },
  { id: "lavande", label: "Lavande", swatch: "#7357ea" },
  { id: "nuit", label: "Nuit", swatch: "#1d161b" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];
export const THEME_COOKIE = "nos_theme";
export const DEFAULT_THEME: ThemeId = "corail";

export function parseTheme(v: string | undefined | null): ThemeId {
  return THEMES.some((t) => t.id === v) ? (v as ThemeId) : DEFAULT_THEME;
}

/** Couleurs des graphiques par thème (SVG : valeurs explicites, validées dataviz). */
export const CHART_COLORS: Record<ThemeId, { series: string; grid: string; axis: string; ring: string }> = {
  corail: { series: "#d4513f", grid: "rgba(74,45,38,0.08)", axis: "#6e5f5b", ring: "#fbf4f0" },
  lagune: { series: "#0f9488", grid: "rgba(20,60,55,0.08)", axis: "#6e5f5b", ring: "#f3f8f7" },
  lavande: { series: "#6a4ce2", grid: "rgba(50,35,100,0.08)", axis: "#6e5f5b", ring: "#f6f4fc" },
  nuit: { series: "#e2604a", grid: "rgba(255,255,255,0.07)", axis: "#a8948e", ring: "#1c171b" },
};
