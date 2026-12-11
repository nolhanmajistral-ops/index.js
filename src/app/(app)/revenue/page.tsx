import { requireOnboardedUser } from "@/lib/auth/session";
import { getAnalytics } from "@/domain/analytics/service";
import { listRevenues } from "@/repositories/revenues";
import { listServices } from "@/repositories/services";
import { clientOptions } from "@/repositories/clients";
import { PageHeader, Card, SectionTitle } from "@/components/ui/card";
import { Badge, DemoBadge } from "@/components/ui/badge";
import { Stat } from "@/components/ui/stat";
import { Chart } from "@/components/charts";
import { formatCHF } from "@/lib/money";
import { CHANNEL_LABEL, SOURCE_LABEL } from "@/lib/labels";
import { formatDateTimeFr, shortDayLabel, toLocalInput } from "@/lib/dates";
import { AppointmentForm, RevenueForm } from "./forms";
import Link from "next/link";
import { getFinanceSettings, revenueByPaymentMethod } from "@/domain/revenue/finance-service";
import { monthNet, objectiveFromSnapshot, PAYMENT_METHOD_LABEL } from "@/domain/revenue/finance";
import { ObjectiveCard } from "@/components/domain/objective-card";
import { formatMonthYear, localDateKey } from "@/lib/dates";
import { deleteRevenueAction, revenueReviewAction } from "./actions";

export const metadata = { title: "Argent" };

export default async function RevenuePage() {
  const user = await requireOnboardedUser();
  const [{ snapshot: s }, recent, review, services, clients, finance] = await Promise.all([
    getAnalytics(user.id),
    listRevenues(user.id, { take: 30 }),
    listRevenues(user.id, { status: "NEEDS_REVIEW", take: 50 }),
    listServices(user.id, { activeOnly: true }),
    clientOptions(user.id),
    getFinanceSettings(user.id),
  ]);
  const r = s.revenue;
  const net = monthNet(r.month.totalCents, finance);
  const objective = objectiveFromSnapshot(s);
  const payments = await revenueByPaymentMethod(user.id, s.periods.month.start, s.periods.month.end);
  const paymentRows = (["CASH", "TWINT", "CARD", "OTHER", "NONE"] as const).map((k) => ({ k, cents: payments[k] ?? 0 })).filter((p) => p.cents > 0 || p.k !== "NONE");
  const paymentTotal = paymentRows.reduce((t, p) => t + p.cents, 0);
  const monthKey = localDateKey(s.now).slice(0, 7);
  const prevMonthKey = localDateKey(s.periods.prevMonth.start).slice(0, 7);
  const now = toLocalInput(new Date());
  const svc = services.map((x) => ({ id: x.id, name: x.name, priceCents: x.priceCents }));
  const cl = clients.map((c) => ({ id: c.id, name: c.displayName }));

  return (
    <div>
      <PageHeader title="Chiffre d'affaires" subtitle="CA confirmé = revenus dédupliqués. Les montants à vérifier ou estimés sont affichés séparément." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card><Stat label="Aujourd'hui" value={formatCHF(r.today.totalCents)} /></Card>
        <Card><Stat label="Semaine" value={formatCHF(r.week.totalCents)} delta={r.growthWeek} hint="vs même moment sem. préc." /></Card>
        <Card><Stat label="Mois" value={formatCHF(r.month.totalCents)} delta={r.growthMonth} hint="vs même moment mois préc." /></Card>
        <Card><Stat label="Année" value={formatCHF(r.year.totalCents)} /></Card>
        <Card><Stat label="Panier moyen (mois)" value={formatCHF(r.avgTicketMonth)} hint={r.avgTicketPrevMonthToDate === null ? "pas de mois précédent comparable" : `même moment mois préc. ${formatCHF(r.avgTicketPrevMonthToDate)}`} /></Card>
        <Card><Stat label="CA moyen / semaine" value={formatCHF(r.averageWeekCents)} hint="8 semaines" /></Card>
        <Card><Stat label="CA / client (mois)" value={formatCHF(s.clients.month.revenuePerClientCents)} hint={`${s.clients.month.clientsServed} client(s) servi(s)`} /></Card>
        <Card><Stat label="Prestations (mois)" value={r.servicesMonth} hint={`${r.servicesWeek} cette semaine`} /></Card>
      </div>

      <SectionTitle>Ce mois-ci</SectionTitle>
      <div className="grid gap-3 md:grid-cols-2">
        <Card>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-mute">CA du mois (confirmé)</dt><dd className="tabular-nums">{formatCHF(net.revenueCents)}</dd></div>
            <div className="flex justify-between"><dt className="text-mute">− Produits et consommables</dt><dd className="tabular-nums">{formatCHF(net.productsCents)}</dd></div>
            <div className="flex justify-between border-t border-line pt-2 font-semibold"><dt>Net estimé après produits</dt><dd className="tabular-nums">{formatCHF(net.netCents)}</dd></div>
            <div className="flex justify-between"><dt className="text-mute">À mettre de côté AVS et impôts ({net.provisionPct} %)</dt><dd className="tabular-nums text-warn">{formatCHF(net.provisionCents)}</dd></div>
            <div className="flex justify-between border-t border-line pt-2"><dt className="text-mute">Reste après provision</dt><dd className="tabular-nums">{formatCHF(net.availableCents)}</dd></div>
          </dl>
          <p className="mt-3 text-xs text-mute">
            Estimation : produits {finance.productsMonthlyCents ? "selon ton montant mensuel" : "non renseignés"}, provision calculée sur le net (pas sur le CA). Pas de loyer ni d&apos;abonnements.{" "}
            <Link href="/settings#argent" className="text-gold">Modifier dans Réglages</Link>
          </p>
        </Card>
        <Card>
          <div className="mb-2 flex items-baseline justify-between"><span className="text-sm text-soft">CA du mois par moyen de paiement</span><span className="text-xs text-mute">{formatMonthYear(s.now)}</span></div>
          <ul className="space-y-2 text-sm">
            {paymentRows.map((p) => (
              <li key={p.k}>
                <div className="flex justify-between"><span className={p.k === "NONE" ? "text-mute" : ""}>{PAYMENT_METHOD_LABEL[p.k]}</span><span className="tabular-nums text-soft">{formatCHF(p.cents)}</span></div>
                <div className="mt-1 h-1.5 rounded-full bg-ink-3"><div className="h-full rounded-full bg-[var(--color-chart)]" style={{ width: `${paymentTotal ? (p.cents / paymentTotal) * 100 : 0}%` }} /></div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-mute">Le moyen de paiement se choisit en confirmant « Venu » sur Aujourd&apos;hui. Les autres encaissements sont « Non renseigné ».</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href={`/api/export/compta?mois=${monthKey}`} className="btn-ghost px-3 py-1.5 text-xs">Export comptable CSV · {formatMonthYear(s.now)}</a>
            <a href={`/api/export/compta?mois=${prevMonthKey}`} className="btn-ghost px-3 py-1.5 text-xs">{formatMonthYear(s.periods.prevMonth.start)}</a>
          </div>
        </Card>
      </div>
      {objective ? <ObjectiveCard plan={objective} className="mt-3" /> : null}

      <SectionTitle>CA du mois par source</SectionTitle>
      <Card className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Planity" value={formatCHF(r.month.bySource.PLANITY)} />
        <Stat label="Manuel" value={formatCHF(r.month.bySource.MANUAL)} />
        <Stat label="DEMO" value={formatCHF(r.month.bySource.DEMO)} hint={r.month.bySource.DEMO ? "fictif" : undefined} />
        <Stat label="À vérifier" value={formatCHF(r.month.pendingReviewCents)} hint={`${r.month.pendingReviewCount} revenu(s), non inclus`} />
        {r.month.estimatedCents ? <p className="col-span-full text-xs text-warn">Dont {formatCHF(r.month.estimatedCents)} estimé (prix catalogue utilisé faute de prix dans l&apos;export).</p> : null}
      </Card>

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <Card><Chart kind="bar" unit="chf" title="CA confirmé par semaine" data={r.weeklySeries.map((w) => ({ label: shortDayLabel(w.start), value: w.totalCents / 100 }))} /></Card>
        <Card>
          <div className="mb-2 text-sm text-soft">Mix prestations (8 semaines)</div>
          <ul className="space-y-2 text-sm">
            {r.mix8w.map((m) => (
              <li key={m.serviceName}>
                <div className="flex justify-between"><span>{m.serviceName}</span><span className="tabular-nums text-soft">{m.count} · {formatCHF(m.revenueCents)}</span></div>
                <div className="mt-1 h-1.5 rounded-full bg-ink-3"><div className="h-full rounded-full bg-[var(--color-chart)]" style={{ width: `${m.share * 100}%` }} /></div>
              </li>
            ))}
            {r.mix8w.length === 0 ? <li className="text-mute">Aucune prestation.</li> : null}
          </ul>
          <div className="mt-5 text-sm text-soft">CA du mois par canal d&apos;acquisition</div>
          <ul className="mt-2 space-y-1 text-sm">
            {Object.entries(r.byChannelMonth).sort((a, b) => b[1] - a[1]).map(([k, v]) => <li key={k} className="flex justify-between"><span className="text-mute">{CHANNEL_LABEL[k]}</span><span className="tabular-nums">{formatCHF(v)}</span></li>)}
          </ul>
        </Card>
      </div>

      {review.length ? (
        <>
          <SectionTitle>À vérifier (doublons possibles)</SectionTitle>
          <Card>
            <ul className="divide-y divide-line text-sm">
              {review.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>{formatDateTimeFr(x.occurredAt)} · {formatCHF(x.amountCents)} · {x.client?.displayName ?? "sans client"} <span className="text-xs text-mute">— {x.reviewNote}</span></span>
                  <span className="flex gap-2">
                    <form action={revenueReviewAction.bind(null, x.id, "OK")}><button className="btn-ghost px-3 py-1 text-xs">Compter</button></form>
                    <form action={revenueReviewAction.bind(null, x.id, "DUPLICATE_IGNORED")}><button className="btn-ghost px-3 py-1 text-xs">C&apos;est un doublon</button></form>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </>
      ) : null}

      <SectionTitle>Saisie manuelle</SectionTitle>
      <div className="grid gap-3 md:grid-cols-2">
        <Card><h3 className="mb-3 text-sm text-soft">Rendez-vous (génère le revenu s&apos;il est réalisé)</h3><AppointmentForm services={svc} clients={cl} now={now} /></Card>
        <Card><h3 className="mb-3 text-sm text-soft">Revenu hors rendez-vous (contrôle anti double-comptage)</h3><RevenueForm services={svc} clients={cl} now={now} /></Card>
      </div>

      <SectionTitle>Derniers revenus</SectionTitle>
      <Card>
        <ul className="divide-y divide-line text-sm">
          {recent.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>{formatDateTimeFr(x.occurredAt)} · {x.label ?? x.service?.name ?? "Revenu"} · <span className="text-mute">{x.client?.displayName ?? "—"}</span></span>
              <span className="flex items-center gap-2">
                {x.source === "DEMO" ? <DemoBadge /> : <Badge>{SOURCE_LABEL[x.source]}</Badge>}
                {x.reviewStatus !== "OK" ? <Badge tone="warn">{x.reviewStatus === "NEEDS_REVIEW" ? "À vérifier" : "Doublon ignoré"}</Badge> : null}
                {x.isEstimated ? <Badge tone="warn">Estimé</Badge> : null}
                <span className="w-20 text-right tabular-nums">{formatCHF(x.amountCents)}</span>
                {!x.appointmentId ? <form action={deleteRevenueAction.bind(null, x.id)}><button className="text-xs text-mute hover:text-bad" aria-label="Supprimer">✕</button></form> : null}
              </span>
            </li>
          ))}
          {recent.length === 0 ? <li className="py-2 text-mute">Aucun revenu.</li> : null}
        </ul>
      </Card>
    </div>
  );
}
