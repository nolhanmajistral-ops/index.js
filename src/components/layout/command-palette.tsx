"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import clsx from "clsx";
import { NAV_ITEMS, SECONDARY_PAGES } from "./nav";
import { STUDIO_MODES } from "@/ai/studio/modes";
import { THEMES } from "@/lib/theme";
import { applyTheme } from "./theme-switcher";
import { startNavigation } from "./nav-transition";

interface Item { id: string; group: string; label: string; hint?: string; run: () => void }

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Palette ⌘K / Ctrl+K : aller partout, lancer une action, poser une question au coach, changer de thème. */
export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const go = useCallback((href: string) => { setOpen(false); startNavigation(href); router.push(href); }, [router]);

  const items = useMemo<Item[]>(() => [
    ...[...NAV_ITEMS, ...SECONDARY_PAGES].map((n) => ({ id: `nav:${n.href}`, group: "Pages", label: n.label, run: () => go(n.href) })),
    { id: "a:rdv", group: "Actions", label: "Nouveau rendez-vous", hint: "Planning", run: () => go("/planning") },
    { id: "a:client", group: "Actions", label: "Ajouter un client", run: () => go("/clients/new") },
    { id: "a:contenu", group: "Actions", label: "Ajouter un contenu publié", run: () => go("/contents/new") },
    { id: "a:abonnes", group: "Actions", label: "Saisir mes abonnés Instagram / TikTok", run: () => go("/contents/reseaux") },
    { id: "a:brief", group: "Actions", label: "Brief du jour avec le coach", run: () => go(`/ai?q=${encodeURIComponent("Fais-moi mon brief du jour")}`) },
    { id: "a:relance", group: "Actions", label: "Relancer mes clients", hint: "WhatsApp", run: () => go("/clients") },
    ...STUDIO_MODES.map((m) => ({ id: `studio:${m.id}`, group: "Studio", label: m.label, hint: "Studio IA", run: () => go(`/contents/studio?mode=${m.id}`) })),
    ...THEMES.map((t) => ({ id: `theme:${t.id}`, group: "Thème", label: `Thème ${t.label}`, run: () => { applyTheme(t.id); setOpen(false); } })),
  ], [go]);

  const results = useMemo(() => {
    const words = norm(query).split(/\s+/).filter(Boolean);
    const found = words.length ? items.filter((it) => words.every((w) => norm(`${it.label} ${it.group} ${it.hint ?? ""}`).includes(w))) : items.filter((it) => it.group !== "Thème");
    const ask: Item[] = query.trim().length >= 3 ? [{ id: "ask", group: "Coach IA", label: `Demander au coach : « ${query.trim()} »`, run: () => go(`/ai?q=${encodeURIComponent(query.trim())}`) }] : [];
    return [...found.slice(0, 12), ...ask];
  }, [items, query, go]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); }
      else if (e.key === "Escape") setOpen(false);
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("nos:palette", onOpen);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("nos:palette", onOpen); };
  }, []);

  useEffect(() => {
    if (open) { setQuery(""); setIndex(0); setTimeout(() => inputRef.current?.focus(), 10); }
  }, [open]);
  useEffect(() => setIndex(0), [query]);

  if (!open) return null;
  let lastGroup = "";
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/20 px-4 pt-[12vh] backdrop-blur-[2px] fade-in" onMouseDown={() => setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-label="Recherche" className="glass pop-in w-full max-w-lg overflow-hidden rounded-3xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Search size={18} className="text-mute" aria-hidden />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setIndex((i) => Math.min(i + 1, results.length - 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
              else if (e.key === "Enter") { e.preventDefault(); results[index]?.run(); }
            }}
            placeholder="Chercher une page, une action, ou poser une question…"
            aria-label="Rechercher"
            aria-controls="palette-results"
            className="w-full bg-transparent text-[15px] text-bone outline-none placeholder:text-mute"
          />
          <kbd className="hidden rounded-md border border-line-2 px-1.5 py-0.5 text-[10px] text-mute sm:block">Échap</kbd>
        </div>
        <ul id="palette-results" role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
          {results.length === 0 ? <li className="px-3 py-6 text-center text-sm text-mute">Rien trouvé.</li> : null}
          {results.map((it, i) => {
            const header = it.group !== lastGroup ? it.group : null;
            lastGroup = it.group;
            return (
              <li key={it.id} role="option" aria-selected={i === index}>
                {header ? <div className="label px-3 pb-1 pt-2">{header}</div> : null}
                <button
                  type="button"
                  onMouseEnter={() => setIndex(i)}
                  onClick={() => it.run()}
                  className={clsx("flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition", i === index ? "bg-bone text-ink" : "text-soft")}
                >
                  <span className="truncate">{it.label}</span>
                  {it.hint ? <span className={clsx("text-xs", i === index ? "opacity-70" : "text-mute")}>{it.hint}</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/** Bouton qui ouvre la palette (utile sur téléphone, sans clavier). */
export function PaletteButton({ compact = false }: { compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event("nos:palette"))}
      className={clsx("flex items-center gap-2 rounded-full border border-line-2 bg-ink-3 text-sm text-mute transition hover:text-bone", compact ? "h-9 w-9 justify-center" : "w-full px-3 py-2")}
      aria-label="Rechercher (⌘K)"
    >
      <Search size={15} aria-hidden />
      {compact ? null : <><span className="flex-1 text-left">Rechercher</span><kbd className="text-[10px]">⌘K</kbd></>}
    </button>
  );
}
