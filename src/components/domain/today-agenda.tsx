import Link from "next/link";
import clsx from "clsx";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatCHF, formatPercent } from "@/lib/money";
import { APPOINTMENT_STATUS_LABEL } from "@/lib/labels";
import { formatDuration, type CancellationRate, type FreeGap } from "@/domain/planning/agenda";

export interface AgendaRow {
  id: string;
  time: string;
  client: { id: string; name: string } | null;
  serviceName: string;
  priceCents: number;
  status: string;
}

const TONE: Record<string, "ok" | "gold" | "warn" | "bad"> = { COMPLETED: "ok", BOOKED: "gold", CANCELLED: "warn", NO_SHOW: "bad" };

/** Agenda du jour : rendez-vous (annulés masqués), prochain client, créneaux libres, encaissement, taux d'annulation. */
export function TodayAgenda({ rows, nextId, gaps, cashedCents, doneCount, weekRate }: { rows: AgendaRow[]; nextId: string | null; gaps: FreeGap[]; cashedCents: number; doneCount: number; weekRate: CancellationRate }) {
  const next = rows.find((r) => r.id === nextId) ?? null;
  return (
    <Card className="mb-6">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="font-display text-2xl">Agenda du jour</h2>
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm">
          <span><span className="text-mute">Encaissé aujourd&apos;hui </span><span className="font-semibold tabular-nums">{formatCHF(cashedCents)}</span>{doneCount ? <span className="text-xs text-mute"> · {doneCount} réalisé{doneCount > 1 ? "s" : ""}</span> : null}</span>
          <span title={`${weekRate.cancelled} annulé(s) sur ${weekRate.total} rendez-vous cette semaine`}><span className="text-mute">Annulations semaine </span><span className="font-semibold tabular-nums">{formatPercent(weekRate.rate)}</span></span>
        </div>
      </div>

      {next ? (
        <div className="mb-4 rounded-2xl border border-gold/50 bg-gold-soft p-3">
          <div className="label text-gold">Prochain client</div>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-3">
            <span className="font-display text-2xl tabular-nums">{next.time}</span>
            <span className="text-lg">{next.client ? <Link href={`/clients/${next.client.id}`}>{next.client.name}</Link> : "Sans client"}</span>
            <span className="text-sm text-mute">{next.serviceName} · {formatCHF(next.priceCents)}</span>
          </div>
        </div>
      ) : null}

      {rows.length === 0 ? (
        <p className="text-sm text-mute">Aucun rendez-vous aujourd&apos;hui. <Link href="/planning" className="text-gold">Ajouter un rendez-vous</Link></p>
      ) : (
        <ul className="divide-y divide-line text-sm">
          {rows.map((r) => (
            <li key={r.id} className={clsx("flex items-center gap-3 py-2", r.id === nextId && "font-medium", r.status === "NO_SHOW" && "opacity-60")}>
              <span className="w-12 shrink-0 tabular-nums">{r.time}</span>
              <span className="min-w-0 flex-1 truncate">
                {r.client ? <Link href={`/clients/${r.client.id}`}>{r.client.name}</Link> : <span className="text-mute">Sans client</span>}
                <span className="ml-2 text-xs text-mute">{r.serviceName}</span>
              </span>
              <span className="shrink-0 tabular-nums text-soft">{formatCHF(r.priceCents)}</span>
              <Badge tone={TONE[r.status]} className="shrink-0">{APPOINTMENT_STATUS_LABEL[r.status] ?? r.status}</Badge>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 text-xs text-mute">
        {gaps.length ? (
          <>Créneaux libres : {gaps.map((g) => `${g.start}–${g.end} (${formatDuration(g.minutes)})`).join(" · ")}</>
        ) : (
          <>Plus de créneau libre aujourd&apos;hui (08:00–20:00).</>
        )}
      </div>
    </Card>
  );
}
