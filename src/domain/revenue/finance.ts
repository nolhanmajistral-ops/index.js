import { z } from "zod";
import { DEFAULT_TZ } from "@/lib/dates";
import type { BusinessSnapshot } from "@/domain/analytics/snapshot";

/**
 * Argent : net estimé après produits, provision AVS / impôts, objectif de CA mensuel.
 * Fonctions pures (aucune base de données) ; montants en centimes.
 */

export const FINANCE_SETTINGS_KEY = "finance.settings";

export const financeSettingsSchema = z.object({
  /** Produits et consommables par mois (centimes). Pas de loyer ni d'abonnements. */
  productsMonthlyCents: z.number().int().min(0).max(100_000_000).default(0),
  /** Part du net à mettre de côté pour l'AVS et les impôts (%). */
  taxProvisionPct: z.number().min(0).max(100).default(25),
});
export type FinanceSettings = z.infer<typeof financeSettingsSchema>;
export const DEFAULT_FINANCE_SETTINGS: FinanceSettings = { productsMonthlyCents: 0, taxProvisionPct: 25 };

export function parseFinanceSettings(raw: unknown): FinanceSettings {
  const parsed = financeSettingsSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : DEFAULT_FINANCE_SETTINGS;
}

export interface MonthNet {
  revenueCents: number;
  productsCents: number;
  /** CA du mois − produits et consommables (peut être négatif en début de mois). */
  netCents: number;
  provisionPct: number;
  /** À mettre de côté ce mois pour l'AVS et les impôts : pourcentage du net (0 si le net est négatif). */
  provisionCents: number;
  /** Ce qui reste après produits et provision. */
  availableCents: number;
}

export function monthNet(revenueCents: number, s: FinanceSettings): MonthNet {
  const netCents = revenueCents - s.productsMonthlyCents;
  const provisionCents = Math.max(0, Math.round((netCents * s.taxProvisionPct) / 100));
  return { revenueCents, productsCents: s.productsMonthlyCents, netCents, provisionPct: s.taxProvisionPct, provisionCents, availableCents: netCents - provisionCents };
}

const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function localDay(d: Date, tz: string) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { weekday: WEEKDAY_INDEX[get("weekday")] ?? 0, key: `${get("year")}-${get("month")}-${get("day")}` };
}

/** Jours de la semaine travaillés (0 = dimanche) : ceux où tu as déjà eu des clients ; sinon lundi → samedi. */
export function workingWeekdays(byWeekday: { count: number }[], totalVisits: number): number[] {
  const worked = byWeekday.map((d, i) => (d.count > 0 ? i : -1)).filter((i) => i >= 0);
  return totalVisits >= 10 && worked.length ? worked : [1, 2, 3, 4, 5, 6];
}

/**
 * Jours travaillés restants dans le mois, aujourd'hui compris tant que la journée n'est pas finie
 * (avant `dayCloseMinute`, heure locale).
 */
export function remainingWorkdays(now: Date, monthEnd: Date, weekdays: number[], opts: { tz?: string; dayCloseMinute?: number } = {}): number {
  const tz = opts.tz ?? DEFAULT_TZ;
  const close = opts.dayCloseMinute ?? 20 * 60;
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const [h, m] = f.format(now).split(":").map(Number) as [number, number];
  const todayOpen = h * 60 + m < close;
  const set = new Set(weekdays);
  const seen = new Set<string>();
  let count = 0;
  // Pas de 6 h : robuste aux changements d'heure ; chaque jour civil n'est compté qu'une fois.
  for (let t = now.getTime(); t < monthEnd.getTime(); t += 6 * 3_600_000) {
    const d = localDay(new Date(t), tz);
    if (seen.has(d.key)) continue;
    seen.add(d.key);
    if (seen.size === 1 && !todayOpen) continue;
    if (set.has(d.weekday)) count++;
  }
  return count;
}

export interface ObjectivePlan {
  targetCents: number;
  actualCents: number;
  progress: number; // 0..1 (plafonné à 1 pour la barre)
  remainingCents: number; // 0 si atteint
  remainingWorkdays: number;
  /** Reste à faire par jour travaillé restant ; null s'il ne reste aucun jour travaillé. */
  perDayCents: number | null;
  /** Coupes à faire au panier moyen actuel ; null si le panier moyen est inconnu. */
  cutsNeeded: number | null;
  avgTicketCents: number | null;
  reached: boolean;
}

export function objectivePlan(input: { targetCents: number; actualCents: number; remainingWorkdays: number; avgTicketCents: number | null }): ObjectivePlan {
  const remainingCents = Math.max(0, input.targetCents - input.actualCents);
  const reached = remainingCents === 0;
  return {
    targetCents: input.targetCents,
    actualCents: input.actualCents,
    progress: input.targetCents > 0 ? Math.min(1, Math.max(0, input.actualCents / input.targetCents)) : 1,
    remainingCents,
    remainingWorkdays: input.remainingWorkdays,
    perDayCents: reached ? 0 : input.remainingWorkdays > 0 ? Math.ceil(remainingCents / input.remainingWorkdays) : null,
    cutsNeeded: reached ? 0 : input.avgTicketCents && input.avgTicketCents > 0 ? Math.ceil(remainingCents / input.avgTicketCents) : null,
    avgTicketCents: input.avgTicketCents,
    reached,
  };
}

export const PAYMENT_METHODS = ["CASH", "TWINT", "CARD", "OTHER"] as const;
export type PaymentMethodCode = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABEL: Record<string, string> = { CASH: "Espèces", TWINT: "TWINT", CARD: "Carte", OTHER: "Autre", NONE: "Non renseigné" };

/** Répartition du CA (revenus confirmés) par moyen de paiement ; « NONE » = non renseigné. */
export function paymentBreakdown(rows: { amountCents: number; paymentMethod: string | null }[]) {
  const out: Record<string, number> = { CASH: 0, TWINT: 0, CARD: 0, OTHER: 0, NONE: 0 };
  for (const r of rows) out[r.paymentMethod ?? "NONE"] = (out[r.paymentMethod ?? "NONE"] ?? 0) + r.amountCents;
  return out;
}

/**
 * Objectif de CA mensuel (objectif « CA du mois » des Objectifs, saisi dans Réglages) : null si aucun objectif.
 * Mêmes chiffres que la page Argent : CA confirmé du mois à date, panier moyen du mois (sinon 8 semaines).
 */
export function objectiveFromSnapshot(s: BusinessSnapshot, tz = DEFAULT_TZ): ObjectivePlan | null {
  const goal = s.goals.find((g) => g.metric === "REVENUE_MONTH");
  if (!goal || goal.target <= 0) return null;
  const weekdays = workingWeekdays(s.planning.byWeekday, s.planning.total);
  return objectivePlan({
    targetCents: goal.target,
    actualCents: s.revenue.month.totalCents,
    remainingWorkdays: remainingWorkdays(s.now, s.periods.month.end, weekdays, { tz }),
    avgTicketCents: s.revenue.avgTicketMonth ?? s.revenue.avgTicket8w,
  });
}
