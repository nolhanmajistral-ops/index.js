import Link from "next/link";
import { Card } from "@/components/ui/card";
import { formatCHF } from "@/lib/money";
import type { ObjectivePlan } from "@/domain/revenue/finance";

/** Objectif de CA du mois : barre, reste à faire, par jour travaillé restant, en coupes au panier moyen actuel. */
export function ObjectiveCard({ plan, className }: { plan: ObjectivePlan; className?: string }) {
  const pct = Math.round(plan.progress * 100);
  return (
    <Card className={className}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="label">Objectif du mois</div>
        <Link href="/settings#argent" className="text-xs text-gold">Modifier</Link>
      </div>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-2">
        <span className="text-[26px] font-semibold tracking-tight tabular-nums">{formatCHF(plan.actualCents)}</span>
        <span className="text-sm text-mute">sur {formatCHF(plan.targetCents)} · {pct} %</span>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-ink-3" role="progressbar" aria-label="Progression de l'objectif du mois" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <div className="h-full rounded-full bg-gold transition-all" style={{ width: `${pct}%` }} />
      </div>
      {plan.reached ? (
        <p className="mt-3 text-sm text-ok">Objectif atteint ce mois-ci.</p>
      ) : (
        <ul className="mt-3 grid gap-1 text-sm sm:grid-cols-3">
          <li><span className="text-mute">Reste à faire </span><span className="font-semibold tabular-nums">{formatCHF(plan.remainingCents)}</span></li>
          <li>
            {plan.perDayCents === null ? (
              <span className="text-mute">Plus de jour travaillé ce mois</span>
            ) : (
              <><span className="font-semibold tabular-nums">{formatCHF(plan.perDayCents)}</span><span className="text-mute"> par jour travaillé ({plan.remainingWorkdays} restant{plan.remainingWorkdays > 1 ? "s" : ""})</span></>
            )}
          </li>
          <li>
            {plan.cutsNeeded === null ? (
              <span className="text-mute">Panier moyen encore inconnu</span>
            ) : (
              <><span className="font-semibold tabular-nums">{plan.cutsNeeded} coupe{plan.cutsNeeded > 1 ? "s" : ""}</span><span className="text-mute"> à {formatCHF(plan.avgTicketCents)} (panier moyen)</span></>
            )}
          </li>
        </ul>
      )}
    </Card>
  );
}
