import Link from "next/link";
import { requireOnboardedUser } from "@/lib/auth/session";
import { listContents } from "@/repositories/contents";
import { PageHeader, Card, SectionTitle } from "@/components/ui/card";
import { DemoBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty";
import { CONTENT_TYPE_LABEL, PLATFORM_LABEL } from "@/lib/labels";
import { formatDateFr } from "@/lib/dates";
import { ContentTabs } from "../tabs";
import { IdeaForm } from "./idea-form";

export const metadata = { title: "Idées" };

export default async function IdeasPage() {
  const user = await requireOnboardedUser();
  const list = await listContents(user.id, { status: "IDEA", pageSize: 100 });
  return (
    <div>
      <PageHeader title="Contenu" subtitle="Tes idées de vidéos et de posts, à tourner quand tu veux." action={<Link href="/contents/studio" className="btn-ghost">Trouver des idées avec le Studio IA</Link>} />
      <ContentTabs active="ideas" />
      <Card><IdeaForm /></Card>

      <SectionTitle>{list.total ? `${list.total} idée${list.total > 1 ? "s" : ""}` : "Mes idées"}</SectionTitle>
      {list.items.length === 0 ? (
        <EmptyState title="Aucune idée pour l'instant." href="/contents/studio" cta="Ouvrir le Studio IA">Note une idée ci-dessus, ou génère-en une avec le Studio IA puis « Enregistrer dans Idées ».</EmptyState>
      ) : (
        <Card className="p-0 md:p-0">
          <ul className="divide-y divide-line">
            {list.items.map((c) => (
              <li key={c.id}>
                <Link href={`/contents/${c.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 transition hover:bg-ink-3/40">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 truncate font-medium">{c.title} {c.source === "DEMO" ? <DemoBadge /> : null}</div>
                    <div className="mt-0.5 truncate text-xs text-mute">{PLATFORM_LABEL[c.platform]} · {CONTENT_TYPE_LABEL[c.type]} · notée le {formatDateFr(c.createdAt)}{c.notes ? ` · ${c.notes.replace(/\s+/g, " ").slice(0, 90)}` : ""}</div>
                  </div>
                  <span className="text-xs text-gold">Ouvrir →</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
