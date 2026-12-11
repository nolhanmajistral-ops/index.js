"use client";

import { useTransition } from "react";
import Link from "next/link";
import { statusAction } from "@/app/(app)/planning/actions";
import { Card, SectionTitle } from "@/components/ui/card";

export interface ToConfirmItem {
  id: string;
  when: string; // déjà formaté (heure, ou date + heure si ce n'est pas aujourd'hui)
  client: { id: string; name: string } | null;
  serviceName: string;
}

/** Même fonction que les boutons du Planning : ta réponse est protégée des imports Planity. */
const CHOICES = [
  { status: "COMPLETED", label: "Venu", className: "border-ok/50 text-ok hover:bg-ok/10" },
  { status: "NO_SHOW", label: "Absent", className: "border-bad/50 text-bad hover:bg-bad/10" },
  { status: "CANCELLED", label: "Annulé", className: "border-line-2 text-mute hover:text-bone" },
] as const;

function Row({ item }: { item: ToConfirmItem }) {
  const [pending, start] = useTransition();
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2.5">
      <div className="min-w-0 text-sm">
        <span className="font-medium tabular-nums">{item.when}</span>
        <span className="mx-2 text-mute">·</span>
        {item.client ? <Link href={`/clients/${item.client.id}`} className="text-bone">{item.client.name}</Link> : <span className="text-mute">Sans client</span>}
        <span className="ml-2 text-xs text-mute">{item.serviceName}</span>
      </div>
      <div className="flex gap-1.5" role="group" aria-label={`Confirmer le rendez-vous de ${item.when}`}>
        {CHOICES.map((c) => (
          <button
            key={c.status}
            disabled={pending}
            onClick={() => start(() => statusAction(item.id, c.status))}
            className={`rounded-full border px-3 py-1 text-xs transition disabled:opacity-50 ${c.className}`}
          >
            {c.label}
          </button>
        ))}
      </div>
    </li>
  );
}

/** Carte « À confirmer » : réservés dont l'heure est passée. Sans réponse, rien n'est décidé automatiquement. */
export function ToConfirmCard({ items, total }: { items: ToConfirmItem[]; total: number }) {
  if (total === 0) return null;
  return (
    <>
      <SectionTitle>À confirmer ({total})</SectionTitle>
      <Card>
        <p className="mb-1 text-xs text-mute">Le client est-il venu ? Ta réponse fait foi, même si Planity dit autre chose.</p>
        <ul className="divide-y divide-line">
          {items.map((it) => <Row key={it.id} item={it} />)}
        </ul>
        {total > items.length ? <p className="mt-2 text-xs text-mute">Et {total - items.length} autre(s) dans le <Link href="/planning" className="text-gold">Planning</Link>.</p> : null}
      </Card>
    </>
  );
}
