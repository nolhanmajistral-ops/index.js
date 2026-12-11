import Link from "next/link";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getNextMove } from "@/ai/recommendations/service";
import { getProfile } from "@/repositories/profile";
import { Card, SectionTitle } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import { ConnectionBadge, Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty";
import { NextMoveCard } from "@/components/domain/next-move";
import { DemoBanner } from "@/components/domain/demo-banner";
import { Chart } from "@/components/charts";
import { formatCHF, formatNumber, formatPercent } from "@/lib/money";
import { CONTENT_TYPE_LABEL, GOAL_LABEL } from "@/lib/labels";
import { formatDateFr, formatMonthYear, inPeriod, localDateKey, periodOf, shortDayLabel } from "@/lib/dates";
import { cashedIn, listToConfirm, listWeekAppointments } from "@/domain/planning/service";
import { cancellationRate, dedupeSameSlot, freeGaps, localMinuteOfDay, nextAppointment } from "@/domain/planning/agenda";
import { TodayAgenda } from "@/components/domain/today-agenda";
import { ToConfirmCard } from "@/components/domain/to-confirm";
import { ObjectiveCard } from "@/components/domain/objective-card";
import { objectiveFromSnapshot } from "@/domain/revenue/finance";

export const metadata = { title: "Aujourd'hui" };

export default async function DashboardPage() {
  const user = await requireOnboardedUser();
  const [{ snapshot: s, nba, recommendation }, profile] = await Promise.all([getNextMove(user.id), getProfile(user.id)]);
  const firstName = (profile?.displayName ?? user.name).split(" ")[0];
  const weekLabel = (d: Date) => shortDayLabel(d);
  // Anneau de la carte d'accueil : l'objectif principal (CA du mois en priorité), seulement s'il est mesurable.
  const mainGoal = s.goals.find((g) => g.metric === "REVENUE_MONTH" && g.actual !== null) ?? s.goals.find((g) => g.actual !== null && g.progress !== null);
  const goalUnit = mainGoal ? GOAL_LABEL[mainGoal.metric]?.unit : undefined;
  const fmtGoal = (v: number) => (goalUnit === "chf" ? formatCHF(v) : formatNumber(v));
  const ring = mainGoal && mainGoal.actual !== null && mainGoal.progress !== null
    ? { progress: mainGoal.progress, label: "objectif", detail: `${GOAL_LABEL[mainGoal.metric]?.label ?? "Objectif"} : ${fmtGoal(mainGoal.actual)} sur ${fmtGoal(mainGoal.target)}` }
    : null;
  // ── Agenda du jour, À confirmer, taux d'annulation de la semaine ──
  const today = periodOf("day", s.now);
  const week = periodOf("week", s.now);
  const [weekAppts, toConfirm, cash] = await Promise.all([listWeekAppointments(user.id, week.start, week.end), listToConfirm(user.id, s.now, 8), cashedIn(user.id, today.start, today.end)]);
  const timeFmt = new Intl.DateTimeFormat("fr-CH", { timeZone: "Europe/Zurich", hour: "2-digit", minute: "2-digit" });
  const dayTimeFmt = new Intl.DateTimeFormat("fr-CH", { timeZone: "Europe/Zurich", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const todayAppts = dedupeSameSlot(weekAppts.filter((a) => inPeriod(a.startsAt, today))).items
    .filter((a) => a.status !== "CANCELLED")
    .map((a) => ({ ...a, durationMinutes: a.service?.durationMinutes ?? null }));
  const next = nextAppointment(todayAppts, s.now);
  const agendaRows = todayAppts.map((a) => ({ id: a.id, time: timeFmt.format(a.startsAt), client: a.client ? { id: a.client.id, name: a.client.displayName } : null, serviceName: a.serviceName, priceCents: a.priceCents, status: a.status }));
  const gaps = freeGaps(todayAppts, { fromMinute: localMinuteOfDay(s.now) });
  const toConfirmDedup = dedupeSameSlot(toConfirm.items);
  const todayKey = localDateKey(s.now);
  const toConfirmItems = toConfirmDedup.items.map((a) => ({
    id: a.id,
    when: localDateKey(a.startsAt) === todayKey ? timeFmt.format(a.startsAt) : dayTimeFmt.format(a.startsAt),
    client: a.client ? { id: a.client.id, name: a.client.displayName } : null,
    serviceName: a.serviceName,
  }));
  const objective = objectiveFromSnapshot(s);
  const growthIg = s.social.instagram;
  const growthTt = s.social.tiktok;

  return (
    <div>
      <h1 className="font-display text-5xl leading-none tracking-tight md:text-6xl">Bonjour <em className="text-gold">{firstName}.</em></h1>
      <p className="mt-2 mb-8 text-sm text-mute">{new Intl.DateTimeFormat("fr-CH", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Zurich" }).format(s.now)} · Lausanne</p>
      {s.dataQuality.demoData ? <DemoBanner /> : null}

      <TodayAgenda rows={agendaRows} nextId={next?.id ?? null} gaps={gaps} cashedCents={cash.totalCents} doneCount={todayAppts.filter((a) => a.status === "COMPLETED").length} weekRate={cancellationRate(weekAppts)} />
      {toConfirm.total ? (
        <div className="mb-6">
          <ToConfirmCard items={toConfirmItems} total={Math.max(toConfirmItems.length, toConfirm.total - toConfirmDedup.hidden)} />
        </div>
      ) : null}

      <NextMoveCard move={nba.primary} recommendationId={recommendation?.id} status={recommendation?.status} ring={ring} />
      <div className="mt-3 flex flex-wrap gap-2">
        <Link href={`/ai?q=${encodeURIComponent("Fais-moi mon brief du jour")}`} className="btn-ghost px-3 py-1.5 text-xs">Brief du jour avec le coach</Link>
        <Link href="/studio?mode=stories" className="btn-ghost px-3 py-1.5 text-xs">Stories du jour</Link>
        {s.clients.overdue.length ? <Link href="/clients" className="btn-ghost px-3 py-1.5 text-xs">Relancer {s.clients.overdue.length} client{s.clients.overdue.length > 1 ? "s" : ""}</Link> : null}
      </div>

      <SectionTitle>Business</SectionTitle>
      {objective ? <ObjectiveCard plan={objective} className="mb-3" /> : null}
      <div className="grid gap-3 md:grid-cols-[1fr_1.4fr]">
        <Card className="grid grid-cols-2 gap-5">
          <Stat label="CA semaine" value={formatCHF(s.revenue.week.totalCents)} delta={s.revenue.growthWeek} hint="vs même moment sem. préc." />
          <Stat label="CA mois" value={formatCHF(s.revenue.month.totalCents)} delta={s.revenue.growthMonth} hint="vs même moment mois préc." />
          <Stat label="Clients semaine" value={formatNumber(s.clients.week.clientsServed)} hint={`${s.clients.week.newClients} nouveaux`} />
          <Stat label="Panier moyen" value={formatCHF(s.revenue.avgTicketMonth)} hint="ce mois" />
          {s.revenue.month.pendingReviewCount || s.revenue.month.estimatedCents ? (
            <p className="col-span-2 text-xs text-mute">
              {s.revenue.month.pendingReviewCount ? <>{formatCHF(s.revenue.month.pendingReviewCents)} à vérifier (non inclus). </> : null}
              {s.revenue.month.estimatedCents ? <>Dont {formatCHF(s.revenue.month.estimatedCents)} estimé (prix catalogue).</> : null}
            </p>
          ) : null}
        </Card>
        <Card>
          <Chart kind="bar" unit="chf" title="CA confirmé par semaine (8 semaines)" data={s.revenue.weeklySeries.map((w) => ({ label: weekLabel(w.start), value: w.totalCents / 100 }))} />
        </Card>
      </div>

      <SectionTitle>Réseaux</SectionTitle>
      <div className="grid gap-3 md:grid-cols-2">
        {[{ name: "Instagram", d: growthIg }, { name: "TikTok", d: growthTt }].map(({ name, d }) => (
          <Card key={name}>
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm">{name}</span>
              <ConnectionBadge status={d.status} />
            </div>
            {d.snapshots === 0 ? (
              <EmptyState title="Aucune donnée disponible." href="/social" cta="Ajouter un snapshot ou connecter le compte" />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <Stat label="Abonnés" value={formatNumber(d.latestFollowers)} hint={d.latestAt ? `snapshot ${formatDateFr(d.latestAt)}` : undefined} />
                  <Stat label="30 jours" value={d.followersDelta30d === null ? "—" : `${d.followersDelta30d > 0 ? "+" : ""}${formatNumber(d.followersDelta30d)}`} delta={d.growth30d} />
                </div>
                <div className="mt-4">
                  <Chart kind="line" height={140} title="Abonnés (fin de semaine)" data={d.series.map((p) => ({ label: weekLabel(p.start), value: p.followers }))} />
                </div>
              </>
            )}
          </Card>
        ))}
      </div>

      <SectionTitle>Contenu</SectionTitle>
      <div className="grid gap-3 md:grid-cols-2">
        <Card className="grid grid-cols-2 gap-4">
          <Stat label="Publiés semaine" value={s.content.publishedWeek} hint={`${s.content.publishedPrevWeek} sem. préc.`} />
          <Stat label="Publiés mois" value={s.content.publishedMonth} />
          <Stat label="En préparation" value={s.content.pipeline} />
          <Stat label="Idées" value={s.content.ideas} />
        </Card>
        <Card>
          <div className="label">Meilleur contenu (30 j)</div>
          {s.content.best30d ? (
            <Link href={`/contents/${s.content.best30d.content.id}`} className="mt-2 block">
              <div className="font-display text-xl">{s.content.best30d.content.title}</div>
              <div className="mt-1 text-xs text-mute">{CONTENT_TYPE_LABEL[s.content.best30d.content.type]} · score {s.content.best30d.score}/100 · {s.content.best30d.content.latest ? `${formatNumber(s.content.best30d.content.latest.views)} vues` : ""}</div>
            </Link>
          ) : (
            <p className="mt-2 text-sm text-mute">Données insuffisantes (au moins 3 contenus publiés avec métriques).</p>
          )}
        </Card>
      </div>

      <SectionTitle
        action={
          <div className="flex items-center gap-3">
            <Link href="/planity" className="text-xs text-gold">Importer Planity</Link>
            <Link href="/planning" className="text-xs text-gold">Ouvrir le planning</Link>
          </div>
        }
      >
        Planning
      </SectionTitle>
      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm">Rendez-vous & clients</span>
          <div className="flex items-center gap-2">
            {s.planity.imports ? <ConnectionBadge status={s.planity.status} /> : null}
            {s.planity.lastImportAt ? <span className="text-xs text-mute">dernier import {formatDateFr(s.planity.lastImportAt)}</span> : null}
          </div>
        </div>
        {!s.dataQuality.hasAppointments ? (
          <EmptyState title="Aucun rendez-vous." href="/planning" cta="Ajouter tes rendez-vous dans le planning" />
        ) : (
          <div className="grid grid-cols-2 gap-5 md:grid-cols-4">
            <Stat label="RDV semaine" value={formatNumber(s.revenue.servicesWeek)} hint={`${s.planity.upcoming} à venir`} />
            <Stat label="Nouveaux clients" value={formatNumber(s.clients.week.newClients)} hint={`${s.clients.month.newClients} ce mois`} />
            <Stat label="Taux de retour" value={formatPercent(s.clients.allTime.recurrenceRate)} hint={s.clients.allTime.since ? `depuis ${formatMonthYear(s.clients.allTime.since)}` : "tout l'historique"} />
            <Stat label="À relancer" value={formatNumber(s.clients.overdue.length)} hint="réguliers en retard" />
          </div>
        )}
        {s.dataQuality.pendingMatchReviews ? (
          <p className="mt-3 text-xs">
            <Badge tone="warn">À vérifier</Badge> <Link href="/clients/review" className="text-gold">{s.dataQuality.pendingMatchReviews} correspondance(s) client</Link>
          </p>
        ) : null}
      </Card>
    </div>
  );
}
