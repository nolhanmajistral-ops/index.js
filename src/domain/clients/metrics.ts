import type { AcquisitionChannel } from "@prisma/client";
import type { AppointmentRow, RevenueRow } from "@/domain/revenue/types";
import type { AttributionRow, ClientRow } from "@/domain/analytics/dataset";
import { DAY_MS, inPeriod, type Period } from "@/lib/dates";

/**
 * DÉFINITIONS UNIQUES des métriques clients.
 *  - Visite : rendez-vous COMPLETED rattaché à un client.
 *  - Nouveau client (période) : première visite dans la période ET une seule visite à la fin de la période.
 *    Un client déjà venu 2 fois n'est plus « nouveau », même si ses deux visites tombent dans la période.
 *  - Client actif : au moins une visite dans les 60 derniers jours.
 *  - Client récurrent : au moins 2 visites réalisées.
 *  - Taux de récurrence (période) : part des clients venus dans la période qui ne sont pas nouveaux.
 *  - Taux de retour (tout l'historique) : clients revenus une 2e fois / clients venus une 1re fois,
 *    sur tout l'historique chargé (imports Planity compris). Affiché partout comme « Taux de retour ».
 *  - Fréquence : intervalle moyen (jours) entre deux visites des clients récurrents.
 *  - CA / client (période) : CA confirmé de la période / clients servis dans la période.
 */
export const ACTIVE_WINDOW_DAYS = 60;

export interface ClientStats {
  clientId: string;
  firstVisit: Date | null;
  lastVisit: Date | null;
  visits: number;
  preferredService: string | null;
  revenueCents: number;
  averageTicketCents: number | null;
  isRecurring: boolean;
  avgIntervalDays: number | null;
}

export function visitsByClient(appts: AppointmentRow[]): Map<string, AppointmentRow[]> {
  const map = new Map<string, AppointmentRow[]>();
  for (const a of appts) {
    if (a.status !== "COMPLETED" || !a.clientId) continue;
    const list = map.get(a.clientId) ?? [];
    list.push(a);
    map.set(a.clientId, list);
  }
  for (const list of map.values()) list.sort((x, y) => x.startsAt.getTime() - y.startsAt.getTime());
  return map;
}

export function computeClientStats(clientId: string, appts: AppointmentRow[], revenues: RevenueRow[]): ClientStats {
  const visits = appts.filter((a) => a.clientId === clientId && a.status === "COMPLETED").sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const revenueCents = revenues.filter((r) => r.clientId === clientId && r.reviewStatus === "OK").reduce((s, r) => s + r.amountCents, 0);
  const counts = new Map<string, number>();
  for (const v of visits) counts.set(v.serviceName, (counts.get(v.serviceName) ?? 0) + 1);
  const preferred = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const intervals: number[] = [];
  for (let i = 1; i < visits.length; i++) intervals.push((visits[i]!.startsAt.getTime() - visits[i - 1]!.startsAt.getTime()) / DAY_MS);
  return {
    clientId,
    firstVisit: visits[0]?.startsAt ?? null,
    lastVisit: visits.at(-1)?.startsAt ?? null,
    visits: visits.length,
    preferredService: preferred,
    revenueCents,
    averageTicketCents: visits.length ? Math.round(revenueCents / visits.length) : null,
    isRecurring: visits.length >= 2,
    avgIntervalDays: intervals.length ? intervals.reduce((s, x) => s + x, 0) / intervals.length : null,
  };
}

export interface ClientAggregates {
  clientsServed: number;
  newClients: number;
  returningClients: number;
  recurrenceRate: number | null;
  activeClients: number;
  recurringClientsTotal: number;
  avgFrequencyDays: number | null;
  revenuePerClientCents: number | null;
}

export function clientAggregates(appts: AppointmentRow[], revenues: RevenueRow[], period: Period, now: Date): ClientAggregates {
  const byClient = visitsByClient(appts);
  let served = 0, fresh = 0, returning = 0, active = 0, recurring = 0;
  const intervals: number[] = [];
  const activeSince = now.getTime() - ACTIVE_WINDOW_DAYS * DAY_MS;
  for (const visits of byClient.values()) {
    const inP = visits.filter((v) => inPeriod(v.startsAt, period));
    if (inP.length) {
      served++;
      const visitsByEnd = visits.filter((v) => v.startsAt.getTime() < period.end.getTime()).length;
      if (inPeriod(visits[0]!.startsAt, period) && visitsByEnd < 2) fresh++;
      else returning++;
    }
    if (visits.some((v) => v.startsAt.getTime() >= activeSince && v.startsAt.getTime() <= now.getTime())) active++;
    if (visits.length >= 2) {
      recurring++;
      for (let i = 1; i < visits.length; i++) intervals.push((visits[i]!.startsAt.getTime() - visits[i - 1]!.startsAt.getTime()) / DAY_MS);
    }
  }
  const periodRevenue = revenues.filter((r) => r.reviewStatus === "OK" && inPeriod(r.occurredAt, period)).reduce((s, r) => s + r.amountCents, 0);
  return {
    clientsServed: served,
    newClients: fresh,
    returningClients: returning,
    recurrenceRate: served ? returning / served : null,
    activeClients: active,
    recurringClientsTotal: recurring,
    avgFrequencyDays: intervals.length ? intervals.reduce((s, x) => s + x, 0) / intervals.length : null,
    revenuePerClientCents: served ? Math.round(periodRevenue / served) : null,
  };
}

export interface ClientLoyalty {
  /** Date de la première visite connue (début de l'historique). */
  since: Date | null;
  clientsWithVisit: number;
  recurringClients: number;
  recurrenceRate: number | null;
  avgFrequencyDays: number | null;
}

/** Récurrence et fréquence sur TOUT l'historique chargé (pas seulement le mois en cours). */
export function clientLoyalty(appts: AppointmentRow[], now: Date): ClientLoyalty {
  const past = appts.filter((a) => a.startsAt.getTime() <= now.getTime());
  const byClient = visitsByClient(past);
  let since: Date | null = null;
  let recurring = 0;
  const intervals: number[] = [];
  for (const visits of byClient.values()) {
    if (!since || visits[0]!.startsAt < since) since = visits[0]!.startsAt;
    if (visits.length >= 2) {
      recurring++;
      for (let i = 1; i < visits.length; i++) intervals.push((visits[i]!.startsAt.getTime() - visits[i - 1]!.startsAt.getTime()) / DAY_MS);
    }
  }
  return {
    since,
    clientsWithVisit: byClient.size,
    recurringClients: recurring,
    recurrenceRate: byClient.size ? recurring / byClient.size : null,
    avgFrequencyDays: intervals.length ? intervals.reduce((t, x) => t + x, 0) / intervals.length : null,
  };
}

/** Canal effectif d'un client : attribution (si connue) sinon canal saisi. */
export function effectiveChannel(client: ClientRow, attributions: Map<string, AttributionRow>): AcquisitionChannel {
  const a = attributions.get(client.id);
  if (a && a.channel !== "UNKNOWN") return a.channel;
  return client.acquisitionChannel;
}

/** CA confirmé par canal d'acquisition des clients. */
export function revenueByChannel(clients: ClientRow[], attributions: AttributionRow[], revenues: RevenueRow[], period?: Period): Record<string, number> {
  const attr = new Map(attributions.map((a) => [a.clientId, a]));
  const channelOf = new Map(clients.map((c) => [c.id, effectiveChannel(c, attr)]));
  const out: Record<string, number> = {};
  for (const r of revenues) {
    if (r.reviewStatus !== "OK" || (period && !inPeriod(r.occurredAt, period))) continue;
    const ch = r.clientId ? (channelOf.get(r.clientId) ?? "UNKNOWN") : "UNKNOWN";
    out[ch] = (out[ch] ?? 0) + r.amountCents;
  }
  return out;
}

/** Seuil « À relancer » : pas venu depuis 5 semaines. */
export const RELANCE_AFTER_DAYS = 35;

/**
 * À relancer (définition unique, utilisée par Clients, Missions, Coach et Aujourd'hui) :
 * déjà venu au moins 2 fois, dernière visite il y a 5 semaines ou plus, et aucun rendez-vous réservé à venir.
 */
export function overdueClients(appts: AppointmentRow[], now: Date, minDays = RELANCE_AFTER_DAYS) {
  const out: { clientId: string; daysSince: number; usualInterval: number; visits: number }[] = [];
  const booked = new Set(appts.filter((a) => a.clientId && a.status === "BOOKED" && a.startsAt.getTime() > now.getTime()).map((a) => a.clientId as string));
  for (const [clientId, visits] of visitsByClient(appts)) {
    const past = visits.filter((v) => v.startsAt.getTime() <= now.getTime());
    if (past.length < 2 || booked.has(clientId)) continue;
    const intervals = past.slice(1).map((v, i) => (v.startsAt.getTime() - past[i]!.startsAt.getTime()) / DAY_MS);
    const usual = intervals.reduce((s, x) => s + x, 0) / intervals.length;
    const daysSince = (now.getTime() - past.at(-1)!.startsAt.getTime()) / DAY_MS;
    if (daysSince >= minDays) out.push({ clientId, daysSince: Math.round(daysSince), usualInterval: Math.round(usual), visits: past.length });
  }
  return out.sort((a, b) => b.daysSince - a.daysSince);
}

export type ClientCategory = "NEW" | "REGULAR" | "NO_VISIT";

export interface ClientVisitSummary {
  visits: number;
  firstVisit: Date | null;
  lastVisit: Date | null;
  category: ClientCategory;
  /** Réguliers à relancer (voir overdueClients). */
  toRelance: boolean;
  daysSince: number | null;
}

/**
 * Catégories de la page Clients, sur tout l'historique :
 *  - Nouveaux : 1 visite réalisée ;
 *  - Réguliers : 2 visites ou plus ;
 *  - À relancer : réguliers concernés par overdueClients (même liste qu'ailleurs).
 */
export function clientVisitSummaries(appts: AppointmentRow[], now: Date): Map<string, ClientVisitSummary> {
  const overdue = new Set(overdueClients(appts, now).map((o) => o.clientId));
  const out = new Map<string, ClientVisitSummary>();
  for (const [clientId, visits] of visitsByClient(appts.filter((a) => a.startsAt.getTime() <= now.getTime()))) {
    const last = visits.at(-1)!.startsAt;
    out.set(clientId, {
      visits: visits.length,
      firstVisit: visits[0]!.startsAt,
      lastVisit: last,
      category: visits.length >= 2 ? "REGULAR" : "NEW",
      toRelance: overdue.has(clientId),
      daysSince: Math.round((now.getTime() - last.getTime()) / DAY_MS),
    });
  }
  return out;
}

/** Tri par défaut : dernière visite la plus récente d'abord ; clients jamais venus à la fin. */
export function byLastVisitDesc(a: { lastVisit: Date | null; name: string }, b: { lastVisit: Date | null; name: string }): number {
  if (a.lastVisit && b.lastVisit) return b.lastVisit.getTime() - a.lastVisit.getTime() || a.name.localeCompare(b.name, "fr");
  if (a.lastVisit) return -1;
  if (b.lastVisit) return 1;
  return a.name.localeCompare(b.name, "fr");
}
