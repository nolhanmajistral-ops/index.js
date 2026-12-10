"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import {
  CalendarCheck, Clapperboard, Flag, LayoutDashboard, LineChart, PlusSquare, Radio, Settings, Sparkles, Target, UserPlus, Users, Wallet, Wand2,
} from "lucide-react";
import { MOBILE_SHORTCUTS, NAV_ITEMS } from "./nav";

const ICONS = { CalendarCheck, Clapperboard, Flag, LayoutDashboard, LineChart, PlusSquare, Radio, Settings, Sparkles, Target, UserPlus, Users, Wallet, Wand2 };

function isActive(pathname: string, href: string) {
  if (href.endsWith("/new")) return pathname === href;
  return pathname === href || pathname.startsWith(href + "/");
}

export function SidebarLinks() {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-0.5" aria-label="Navigation principale">
      {NAV_ITEMS.map((item) => {
        const Icon = ICONS[item.icon];
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={false}
            className={clsx(
              "group flex items-center gap-3 rounded-full px-3.5 py-2.5 text-sm transition",
              active ? "bg-bone font-medium text-ink shadow-[0_8px_20px_-12px_rgb(0_0_0/0.6)]" : "text-mute hover:bg-ink-3 hover:text-bone",
            )}
          >
            <Icon size={16} className={clsx(active ? "text-ink" : "text-mute group-hover:text-soft")} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Raccourcis"
      className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 grid grid-cols-5 gap-1 rounded-full border border-line-2 bg-ink-2/90 p-1.5 shadow-[0_18px_40px_-18px_rgb(0_0_0/0.6)] backdrop-blur-xl md:hidden"
    >
      {MOBILE_SHORTCUTS.map((item) => {
        const Icon = ICONS[item.icon];
        const active = isActive(pathname, item.href);
        return (
          <Link key={item.href} href={item.href} prefetch={false} className={clsx("flex flex-col items-center gap-0.5 rounded-full py-2 text-[10px] transition", active ? "bg-bone font-medium text-ink" : "text-mute")}>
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
