import Link from "next/link";
import clsx from "clsx";

export type ContentTab = "publications" | "ideas" | "studio" | "reseaux";

export const CONTENT_TABS: { id: ContentTab; href: string; label: string }[] = [
  { id: "publications", href: "/contents", label: "Publications" },
  { id: "ideas", href: "/contents/ideas", label: "Idées" },
  { id: "studio", href: "/contents/studio", label: "Studio IA" },
  { id: "reseaux", href: "/contents/reseaux", label: "Réseaux" },
];

/** Onglets de l'espace Contenu (Publications, Idées, Studio IA, Réseaux). */
export function ContentTabs({ active }: { active: ContentTab }) {
  return (
    <nav aria-label="Espace Contenu" className="mb-6 flex gap-1 overflow-x-auto rounded-full border border-line-2 bg-ink-2/60 p-1 text-sm">
      {CONTENT_TABS.map((t) => (
        <Link
          key={t.id}
          href={t.href}
          prefetch={false}
          aria-current={t.id === active ? "page" : undefined}
          className={clsx("whitespace-nowrap rounded-full px-4 py-1.5 transition-colors", t.id === active ? "bg-bone font-medium text-ink" : "text-mute hover:text-bone")}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
