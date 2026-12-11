"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import clsx from "clsx";
import {
  CalendarCheck, Clapperboard, Flag, LayoutDashboard, LineChart, PlusSquare, Radio, Settings, Sparkles, Target, Upload, UserPlus, Users, Wallet, Wand2,
} from "lucide-react";
import { MOBILE_SHORTCUTS, NAV_ITEMS } from "./nav";
import { onNavigationStart } from "./nav-transition";

const ICONS = { CalendarCheck, Clapperboard, Flag, LayoutDashboard, LineChart, PlusSquare, Radio, Settings, Sparkles, Target, Upload, UserPlus, Users, Wallet, Wand2 };

function isActive(pathname: string, href: string) {
  if (href.endsWith("/new")) return pathname === href;
  return pathname === href || pathname.startsWith(href + "/");
}

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Page affichée, ou celle vers laquelle on part déjà (la pastille glisse dès le clic, sans attendre le serveur). */
function useTargetPath() {
  const pathname = usePathname();
  const [pending, setPending] = useState<{ from: string; to: string } | null>(null);
  useEffect(() => onNavigationStart((to) => setPending({ from: window.location.pathname, to })), []);
  // Navigation abandonnée (erreur réseau…) : la pastille revient sur la page affichée.
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setPending(null), 8000);
    return () => clearTimeout(timer);
  }, [pending]);
  // La page a changé (ou on est resté) : on oublie la cible en attente.
  return pending && pending.from === pathname ? pending.to : pathname;
}

interface Box { x: number; y: number; w: number; h: number }

/** Pastille unique qui glisse vers le lien actif (au lieu d'un fond qui saute d'un lien à l'autre). */
function useSlidingPill(activeHref: string | undefined) {
  const navRef = useRef<HTMLElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  useIsoLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const el = activeHref ? nav.querySelector<HTMLElement>(`[data-href="${activeHref}"]`) : null;
      setBox(el && el.offsetWidth ? { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight } : null);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [activeHref]);
  return { navRef, box };
}

function Pill({ box, className }: { box: Box | null; className: string }) {
  if (!box) return null;
  return (
    <span
      aria-hidden="true"
      className={clsx("nav-pill pointer-events-none absolute left-0 top-0 rounded-full bg-bone", className)}
      style={{ transform: `translate(${box.x}px, ${box.y}px)`, width: box.w, height: box.h }}
    />
  );
}

export function SidebarLinks() {
  const path = useTargetPath();
  const activeHref = NAV_ITEMS.find((item) => isActive(path, item.href))?.href;
  const { navRef, box } = useSlidingPill(activeHref);
  return (
    <nav ref={navRef} className="relative flex flex-col gap-0.5" aria-label="Navigation principale">
      <Pill box={box} className="shadow-[0_8px_20px_-12px_rgb(0_0_0/0.6)]" />
      {NAV_ITEMS.map((item) => {
        const Icon = ICONS[item.icon];
        const active = item.href === activeHref;
        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={false}
            data-href={item.href}
            aria-current={active ? "page" : undefined}
            className={clsx(
              "group relative z-10 flex items-center gap-3 rounded-full px-3.5 py-2.5 text-sm transition-colors duration-300",
              active ? "font-medium text-ink" : "text-mute hover:bg-ink-3 hover:text-bone",
              active && !box && "bg-bone",
            )}
          >
            <Icon size={16} className={clsx("transition-colors duration-300", active ? "text-ink" : "text-mute group-hover:text-soft")} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function BottomNav() {
  const path = useTargetPath();
  const activeHref = MOBILE_SHORTCUTS.find((item) => isActive(path, item.href))?.href;
  const { navRef, box } = useSlidingPill(activeHref);
  return (
    <nav
      ref={navRef}
      aria-label="Raccourcis"
      className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 grid grid-cols-5 gap-1 rounded-full border border-line-2 bg-ink-2/90 p-1.5 shadow-[0_18px_40px_-18px_rgb(0_0_0/0.6)] backdrop-blur-xl md:hidden"
    >
      <Pill box={box} className="" />
      {MOBILE_SHORTCUTS.map((item) => {
        const Icon = ICONS[item.icon];
        const active = item.href === activeHref;
        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={false}
            data-href={item.href}
            aria-current={active ? "page" : undefined}
            className={clsx(
              "relative z-10 flex flex-col items-center gap-0.5 rounded-full py-2 text-[10px] transition-colors duration-300",
              active ? "font-medium text-ink" : "text-mute",
              active && !box && "bg-bone",
            )}
          >
            <Icon size={18} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function MobileMenu() {
  const pathname = usePathname();
  return (
    <details className="relative md:hidden">
      <summary className="btn-ghost cursor-pointer list-none px-3 py-1.5 text-xs">Menu</summary>
      <div className="pop-in absolute right-0 z-50 mt-2 w-60 rounded-3xl border border-line-2 bg-ink-2 p-2 shadow-2xl">
        {NAV_ITEMS.map((item) => (
          <Link key={item.href} href={item.href} prefetch={false} className={clsx("block rounded-full px-3.5 py-2.5 text-sm", isActive(pathname, item.href) ? "bg-bone font-medium text-ink" : "text-soft")}>
            {item.label}
          </Link>
        ))}
      </div>
    </details>
  );
}
