import "server-only";
import { prisma } from "@/lib/db";
import { getSetting, setSetting } from "@/repositories/settings";
import { upsertGoal } from "@/repositories/goals";
import { FINANCE_SETTINGS_KEY, parseFinanceSettings, paymentBreakdown, type FinanceSettings } from "./finance";

export async function getFinanceSettings(userId: string): Promise<FinanceSettings> {
  return parseFinanceSettings(await getSetting<unknown>(userId, FINANCE_SETTINGS_KEY));
}

export async function saveFinanceSettings(userId: string, s: FinanceSettings) {
  await setSetting(userId, FINANCE_SETTINGS_KEY, s);
}

/** Objectif de CA mensuel actif (centimes), ou null. Même stockage que la page Objectifs. */
export async function getMonthlyRevenueGoal(userId: string): Promise<number | null> {
  const g = await prisma.goal.findFirst({ where: { userId, metric: "REVENUE_MONTH", active: true }, select: { target: true } });
  return g?.target ?? null;
}

/** null ou 0 = pas d'objectif (désactivé) ; sinon crée ou met à jour l'objectif « CA du mois ». */
export async function setMonthlyRevenueGoal(userId: string, targetCents: number | null) {
  if (!targetCents) {
    await prisma.goal.updateMany({ where: { userId, metric: "REVENUE_MONTH" }, data: { active: false } });
    return;
  }
  await upsertGoal(userId, "REVENUE_MONTH", targetCents);
}

/** CA confirmé d'une période par moyen de paiement (revenus sans rendez-vous ou sans moyen choisi : « Non renseigné »). */
export async function revenueByPaymentMethod(userId: string, from: Date, to: Date) {
  const rows = await prisma.revenue.findMany({
    where: { userId, reviewStatus: "OK", occurredAt: { gte: from, lt: to } },
    select: { amountCents: true, appointment: { select: { paymentMethod: true } } },
  });
  return paymentBreakdown(rows.map((r) => ({ amountCents: r.amountCents, paymentMethod: r.appointment?.paymentMethod ?? null })));
}
