import Link from "next/link";
import { BottomNav, MobileMenu, SidebarLinks } from "./nav-links";
import { CommandPalette, PaletteButton } from "./command-palette";
import { NavTransition } from "./nav-transition";
import { signOutAction } from "@/app/(auth)/actions";

export function Logo() {
  return (
    <Link href="/dashboard" className="flex items-baseline gap-1.5">
      <span className="text-[19px] font-bold tracking-tight">NOLHAN</span>
      <span className="text-[10px] font-bold tracking-[0.3em] text-gold">OS</span>
    </Link>
  );
}

export function AppShell({ children, userName }: { children: React.ReactNode; userName: string }) {
  const initial = userName.trim().charAt(0).toUpperCase() || "N";
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[264px_1fr]">
      <aside className="sticky top-0 hidden h-dvh p-3 md:block">
        <div className="glass flex h-full flex-col rounded-[26px] px-3 py-5">
          <div className="px-3 pb-5">
            <Logo />
          </div>
          <div className="px-1 pb-4">
            <PaletteButton />
          </div>
          {/* Liste défilante : le menu tient même sur un petit écran d'ordinateur. */}
          <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 [scrollbar-width:thin]">
            <SidebarLinks />
          </div>
          <div className="mt-auto flex items-center gap-3 rounded-2xl px-3 pt-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-acc text-sm font-semibold text-[var(--hero-text)]">{initial}</span>
            <div className="min-w-0 text-xs">
              <div className="truncate text-bone">{userName}</div>
              <form action={signOutAction}>
                <button className="text-mute underline-offset-4 hover:text-bone hover:underline">Déconnexion</button>
              </form>
            </div>
          </div>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="glass sticky top-0 z-30 flex items-center justify-between gap-3 rounded-none border-x-0 border-t-0 px-4 py-3 md:hidden">
          <Logo />
          <div className="flex items-center gap-2">
            <PaletteButton compact />
            <MobileMenu />
          </div>
        </header>
        <main className="reveal mx-auto w-full max-w-6xl px-4 pb-32 pt-6 md:px-8 md:pb-12 md:pt-10">{children}</main>
      </div>
      <BottomNav />
      <CommandPalette />
      <NavTransition />
    </div>
  );
}
