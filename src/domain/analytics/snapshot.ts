import type { AnalyticsDataset } from "./dataset";
import { averageTicketCents, completedAppointments, growth, revenueSeries, serviceMix, summarizeRevenue } from "@/domain/revenue/metrics";
import { clientAggregates, clientLoyalty, overdueClients, revenueByChannel } from "@/domain/clients/metrics";
import { summarizeLeads } from "@/domain/clients/leads";
import { bestContent, bestFormat, computeContentScores, formatPerformance, publishedIn } from "@/domain/content";
import { socialSummary, weeklyFollowerSeries } from "./social";
import { planningPatterns } from "./planning-patterns";
import { computeGoalProgress } from "@/domain/goals/progress";
import { lastWeeks, periodOf, previousPeriod, startOf, type Period } from "@/lib/dates";
import type { ScoreWeights } from "@/lib/validation/schemas";

/** Même durée écoulée que la période en cours, comptée depuis le début de `prev` (comparaison « à date égale »). */
function toDate(prev: Period, current: Period, now: Date): Period {
  const elapsed = Math.max(0, now.getTime() - current.start.getTime());
  return { start: prev.start, end: new Date(Math.min(prev.end.getTime(), prev.start.getTime() + elapsed)) };
}

/** Début de l'historique : premier rendez-vous ou premier revenu connu (début de journée locale). */
function historyStartOf(ds: AnalyticsDataset): Date | null {
  let min = Infinity;
  for (const a of ds.appointments) min = Math.min(min, a.startsAt.getTime());
  for (const r of ds.revenues) min = Math.min(min, r.occurredAt.getTime());
  return Number.isFinite(min) ? startOf("day", new Date(min), ds.tz) : null;
}

/**
 * BusinessSnapshot : l'unique agrégat consommé par Dashboard, Analyse, Coach IA, Missions et Next Best Action.
 * Toute métrique affichée provient d'ici → définition unique (règle de cohérence).
 */
export function buildSnapshot(ds: AnalyticsDataset, weights?: ScoreWeights) {
  const { now, tz } = ds;
  const day = periodOf("day", now, tz);
  const week = periodOf("week", now, tz);
  const month = periodOf("month", now, tz);
  const year = periodOf("year", now, tz);
  const prevWeek = previousPeriod("week", now, tz);
  const prevMonth = previousPeriod("month", now, tz);
  const weeks = lastWeeks(8, now, tz);
  // Périodes en cours arrêtées à maintenant, et mêmes durées dans la période précédente (comparaisons honnêtes).
  const weekToDate = toDate(week, week, now);
  const monthToDate = toDate(month, month, now);
  const prevWeekToDate = toDate(prevWeek, week, now);
  const prevMonthToDate = toDate(prevMonth, month, now);
  // Une période précédente n'est comparable que si l'historique la couvre (sinon on comparerait à un faux zéro).
  const historyStart = historyStartOf(ds);
  const covers = (p: Period) => historyStart !== null && historyStart.getTime() <= p.start.getTime();
  const comparable = { prevWeekToDate: covers(prevWeekToDate), prevMonthToDate: covers(prevMonthToDate), prevMonth: covers(prevMonth) };

  const rev = {
    today: summarizeRevenue(ds.revenues, day),
    week: summarizeRevenue(ds.revenues, weekToDate),
    prevWeek: summarizeRevenue(ds.revenues, prevWeek),
    month: summarizeRevenue(ds.revenues, monthToDate),
    prevMonth: summarizeRevenue(ds.revenues, prevMonth),
    year: summarizeRevenue(ds.revenues, year),
    allTime: summarizeRevenue(ds.revenues),
  };
  const weeklySeries = revenueSeries(ds.revenues, weeks);
  const weeksWithRevenue = weeklySeries.filter((w) => w.totalCents > 0);
  const scores = computeContentScores(ds.contents, { social: ds.socialMetrics, clients: ds.clients, attributions: ds.attributions, revenues: ds.revenues }, weights);
  const formats = formatPerformance(ds.contents, scores);
  const hasPlanityData = ds.appointments.some((a) => a.source === "PLANITY") || ds.imports.count > 0;

  return {
    now,
    periods: { day, week, month, year, prevWeek, prevMonth, weeks, weekToDate, monthToDate, prevWeekToDate, prevMonthToDate },
    /** Début de l'historique et périodes de comparaison couvertes par les données. */
    history: { start: historyStart, comparable },
    revenue: {
      ...rev,
      // Comparaisons "à date" : période en cours vs même durée écoulée de la période précédente.
      prevWeekToDate: summarizeRevenue(ds.revenues, prevWeekToDate),
      prevMonthToDate: summarizeRevenue(ds.revenues, prevMonthToDate),
      // Semaine (ou mois) jusqu'à maintenant vs même durée de la précédente ; null si l'historique ne la couvre pas.
      growthWeek: comparable.prevWeekToDate ? growth(rev.week.totalCents, summarizeRevenue(ds.revenues, prevWeekToDate).totalCents) : null,
      growthMonth: comparable.prevMonthToDate ? growth(rev.month.totalCents, summarizeRevenue(ds.revenues, prevMonthToDate).totalCents) : null,
      averageWeekCents: weeksWithRevenue.length ? Math.round(weeksWithRevenue.reduce((s, w) => s + w.totalCents, 0) / weeksWithRevenue.length) : null,
      avgTicketMonth: averageTicketCents(ds.revenues, ds.appointments, monthToDate),
      avgTicketPrevMonth: comparable.prevMonth ? averageTicketCents(ds.revenues, ds.appointments, prevMonth) : null,
      avgTicketPrevMonthToDate: comparable.prevMonthToDate ? averageTicketCents(ds.revenues, ds.appointments, prevMonthToDate) : null,
      avgTicket8w: averageTicketCents(ds.revenues, ds.appointments, { start: weeks[0]!.start, end: week.end }),
      servicesWeek: completedAppointments(ds.appointments, week).length,
      servicesMonth: completedAppointments(ds.appointments, month).length,
      mixMonth: serviceMix(ds.appointments, ds.revenues, month),
      mix8w: serviceMix(ds.appointments, ds.revenues, { start: weeks[0]!.start, end: week.end }),
      byChannelMonth: revenueByChannel(ds.clients, ds.attributions, ds.revenues, month),
      weeklySeries,
    },
    clients: {
      total: ds.clients.length,
      week: clientAggregates(ds.appointments, ds.revenues, week, now),
      prevWeek: clientAggregates(ds.appointments, ds.revenues, prevWeek, now),
      month: clientAggregates(ds.appointments, ds.revenues, month, now),
      prevMonth: clientAggregates(ds.appointments, ds.revenues, prevMonth, now),
      prevMonthToDate: clientAggregates(ds.appointments, ds.revenues, prevMonthToDate, now),
      eightWeeks: clientAggregates(ds.appointments, ds.revenues, { start: weeks[0]!.start, end: week.end }, now),
      /** Récurrence, fréquence : tout l'historique chargé (imports compris). */
      allTime: clientLoyalty(ds.appointments, now),
      /** Clients réguliers à relancer : calculé une seule fois ici, sur tout l'historique. */
      overdue: overdueClients(ds.appointments, now),
      unknownChannelShare: ds.clients.length ? ds.clients.filter((c) => c.acquisitionChannel === "UNKNOWN" && !ds.attributions.some((a) => a.clientId === c.id && a.channel !== "UNKNOWN")).length / ds.clients.length : null,
      weeklyNew: weeks.map((w) => ({ start: w.start, ...clientAggregates(ds.appointments, ds.revenues, w, now) })),
    },
    social: {
      instagram: { ...socialSummary(ds.socialMetrics, "INSTAGRAM", now), status: ds.socialAccounts.find((a) => a.platform === "INSTAGRAM")?.status ?? "CONFIGURATION_REQUIRED", series: weeklyFollowerSeries(ds.socialMetrics, "INSTAGRAM", weeks) },
      tiktok: { ...socialSummary(ds.socialMetrics, "TIKTOK", now), status: ds.socialAccounts.find((a) => a.platform === "TIKTOK")?.status ?? "CONFIGURATION_REQUIRED", series: weeklyFollowerSeries(ds.socialMetrics, "TIKTOK", weeks) },
    },
    content: {
      total: ds.contents.filter((c) => !c.archivedAt).length,
      publishedWeek: publishedIn(ds.contents, week).length,
      publishedPrevWeek: publishedIn(ds.contents, prevWeek).length,
      publishedMonth: publishedIn(ds.contents, month).length,
      publishedPrevMonthToDate: publishedIn(ds.contents, prevMonthToDate).length,
      pipeline: ds.contents.filter((c) => !c.archivedAt && ["TO_FILM", "FILMED", "TO_EDIT", "READY"].includes(c.status)).length,
      ideas: ds.contents.filter((c) => !c.archivedAt && c.status === "IDEA").length,
      lastPublishedAt: ds.contents.filter((c) => c.publishedAt && c.status === "PUBLISHED").map((c) => c.publishedAt!).sort((a, b) => b.getTime() - a.getTime())[0] ?? null,
      best30d: bestContent(ds.contents, scores, { start: new Date(now.getTime() - 30 * 86_400_000), end: now }),
      bestAllTime: bestContent(ds.contents, scores),
      formats,
      bestFormat: bestFormat(formats),
      scores,
      weeklyPublished: weeks.map((w) => ({ start: w.start, count: publishedIn(ds.contents, w).length })),
    },
    planity: {
      hasData: hasPlanityData,
      status: ds.imports.count > 0 ? ("CONNECTED_IMPORT" as const) : ("CONFIGURATION_REQUIRED" as const),
      lastImportAt: ds.imports.lastAt,
      imports: ds.imports.count,
      appointmentsWeek: ds.appointments.filter((a) => a.source === "PLANITY" && a.startsAt >= week.start && a.startsAt < week.end && a.status !== "CANCELLED").length,
      upcoming: ds.appointments.filter((a) => a.status === "BOOKED" && a.startsAt > now).length,
      noShowRate8w: (() => {
        const w = ds.appointments.filter((a) => a.startsAt >= weeks[0]!.start && a.startsAt < now && a.status !== "BOOKED");
        return w.length >= 10 ? w.filter((a) => a.status === "NO_SHOW").length / w.length : null;
      })(),
    },
    /** Habitudes du planning sur 8 semaines + charge des 7 prochains jours. */
    planning: planningPatterns(ds.appointments, { start: weeks[0]!.start, end: week.end }, now, tz),
    /** Tarifs saisis par Nolhan (prestations actives). */
    services: ds.services,
    goals: computeGoalProgress(ds),
    /** Prospects : calculé une seule fois ici (Clients, Missions et Coach IA lisent ces nombres). */
    leads: summarizeLeads(ds.leads, now, month.start),
    dataQuality: {
      hasAppointments: ds.appointments.length > 0,
      hasRevenue: ds.revenues.length > 0,
      hasContentMetrics: ds.contents.some((c) => c.latest),
      hasSocial: ds.socialMetrics.length > 0,
      weeksOfRevenue: weeksWithRevenue.length,
      pendingMatchReviews: ds.pendingMatchReviews,
      revenueNeedsReview: rev.allTime.pendingReviewCount,
      estimatedRevenueMonth: rev.month.estimatedCents,
      demoData: ds.appointments.some((a) => a.source === "DEMO") || ds.contents.some((c) => c.source === "DEMO"),
    },
  };
}

export type BusinessSnapshot = ReturnType<typeof buildSnapshot>;
