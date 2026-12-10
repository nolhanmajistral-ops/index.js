"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";
import { THEMES, THEME_COOKIE, parseTheme, type ThemeId } from "@/lib/theme";

/** Change le thème instantanément (transition animée des couleurs) et le mémorise dans un cookie. */
export function applyTheme(id: ThemeId) {
  document.documentElement.dataset.theme = id;
  document.cookie = `${THEME_COOKIE}=${id}; path=/; max-age=31536000; samesite=lax`;
  window.dispatchEvent(new CustomEvent("nos:theme", { detail: id }));
}

export function useTheme(): ThemeId {
  const [theme, setTheme] = useState<ThemeId>("corail");
  useEffect(() => {
    setTheme(parseTheme(document.documentElement.dataset.theme));
    const on = (e: Event) => setTheme(parseTheme((e as CustomEvent<string>).detail));
    window.addEventListener("nos:theme", on);
    return () => window.removeEventListener("nos:theme", on);
  }, []);
  return theme;
}

export function ThemeSwitcher() {
  const current = useTheme();
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Thème">
      {THEMES.map((t) => (
        <button
          key={t.id}
          type="button"
          role="radio"
          aria-checked={current === t.id}
          onClick={() => applyTheme(t.id)}
          className={clsx("flex flex-col items-center gap-2 rounded-2xl border px-3 py-3 text-sm transition", current === t.id ? "border-gold/70 bg-ink-3 text-bone shadow-sm" : "border-line text-soft hover:border-line-2")}
        >
          <span className="h-7 w-7 rounded-full border border-white/60 shadow-inner" style={{ background: t.swatch }} />
          {t.label}
        </button>
      ))}
    </div>
  );
}
