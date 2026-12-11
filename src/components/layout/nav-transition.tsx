"use client";

import { useEffect, useLayoutEffect } from "react";
import { usePathname } from "next/navigation";

/*
 * Transition entre les pages : au clic sur un lien interne, la page actuelle s'efface (globals.css, html[data-nav="leaving"])
 * et une fine barre de progression part en haut de l'écran. Dès que la nouvelle page est rendue, l'état est levé et
 * la nouvelle page arrive en cascade (template.tsx + .page-in). Filet de sécurité : 8 s maximum.
 */

const EVENT = "nos:navstart";
const SAFETY_MS = 8000;
let safety: ReturnType<typeof setTimeout> | undefined;

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Chemin interne visé par un lien, ou null (autre site, API, même page, ancre). */
function targetPath(href: string): string | null {
  try {
    const url = new URL(href, window.location.href);
    if (url.origin !== window.location.origin) return null;
    if (url.pathname.startsWith("/api/")) return null;
    if (url.pathname === window.location.pathname) return null;
    return url.pathname;
  } catch {
    return null;
  }
}

function endNavigation() {
  clearTimeout(safety);
  delete document.documentElement.dataset.nav;
}

/** Lance l'effet de sortie vers `href` (liens, palette ⌘K). Sans effet si `href` reste sur la même page. */
export function startNavigation(href: string) {
  const path = targetPath(href);
  if (!path) return;
  document.documentElement.dataset.nav = "leaving";
  window.dispatchEvent(new CustomEvent<string>(EVENT, { detail: path }));
  clearTimeout(safety);
  safety = setTimeout(endNavigation, SAFETY_MS);
}

/** Écoute les départs de navigation (pour faire glisser la pastille du menu avant l'arrivée de la page). */
export function onNavigationStart(listener: (path: string) => void) {
  const handler = (event: Event) => listener((event as CustomEvent<string>).detail);
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}

export function NavTransition() {
  const pathname = usePathname();

  // Avant l'affichage de la nouvelle page : on lève l'effet de sortie pour qu'elle entre normalement.
  useIsoLayoutEffect(() => {
    endNavigation();
  }, [pathname]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a");
      if (!link || !link.href || link.hasAttribute("download")) return;
      if (link.target && link.target !== "_self") return;
      startNavigation(link.href);
    }
    // Retour arrière depuis le cache du navigateur : la page ne doit jamais rester effacée.
    function onPageShow() {
      endNavigation();
    }
    // Phase de capture : avant que next/link n'intercepte le clic.
    document.addEventListener("click", onClick, true);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  return <div className="nav-progress" aria-hidden="true" />;
}
