import "server-only";
import { prisma } from "@/lib/db";
import { csvCell } from "./csv";
import { APPOINTMENT_STATUS_LABEL } from "@/lib/labels";
import { PAYMENT_METHOD_LABEL } from "@/domain/revenue/finance";

export interface AccountingRow {
  at: Date;
  client: string;
  prestation: string;
  amountCents: number;
  payment: string;
  status: string;
}

const KIND_LABEL: Record<string, string> = { SERVICE: "Prestation", PRODUCT: "Vente de produit", TIP: "Pourboire", OTHER: "Autre encaissement" };

/**
 * Lignes comptables d'une période : tous les rendez-vous (montant encaissé = revenu confirmé, 0 sinon)
 * + les encaissements saisis à la main hors rendez-vous. Triées par date.
 */
export async function accountingRows(userId: string, from: Date, to: Date): Promise<AccountingRow[]> {
  const [appts, manual] = await Promise.all([
    prisma.appointment.findMany({
      where: { userId, startsAt: { gte: from, lt: to } },
      orderBy: { startsAt: "asc" },
      select: { startsAt: true, serviceName: true, status: true, paymentMethod: true, client: { select: { displayName: true } }, revenue: { select: { amountCents: true, reviewStatus: true } } },
    }),
    prisma.revenue.findMany({
      where: { userId, appointmentId: null, reviewStatus: "OK", occurredAt: { gte: from, lt: to } },
      orderBy: { occurredAt: "asc" },
      select: { occurredAt: true, amountCents: true, kind: true, label: true, client: { select: { displayName: true } } },
    }),
  ]);
  const rows: AccountingRow[] = [
    ...appts.map((a) => ({
      at: a.startsAt,
      client: a.client?.displayName ?? "",
      prestation: a.serviceName,
      amountCents: a.revenue && a.revenue.reviewStatus === "OK" ? a.revenue.amountCents : 0,
      payment: a.status === "COMPLETED" ? PAYMENT_METHOD_LABEL[a.paymentMethod ?? "NONE"]! : "",
      status: APPOINTMENT_STATUS_LABEL[a.status] ?? a.status,
    })),
    ...manual.map((r) => ({
      at: r.occurredAt,
      client: r.client?.displayName ?? "",
      prestation: r.label || KIND_LABEL[r.kind] || "Encaissement",
      amountCents: r.amountCents,
      payment: PAYMENT_METHOD_LABEL.NONE!,
      status: "Encaissement manuel",
    })),
  ];
  return rows.sort((x, y) => x.at.getTime() - y.at.getTime());
}

/** CSV pour Excel suisse : séparateur « ; », montants en CHF avec point décimal, BOM UTF-8, ligne de total. */
export function accountingCsv(rows: AccountingRow[], tz = "Europe/Zurich"): string {
  const fmt = new Intl.DateTimeFormat("fr-CH", { timeZone: tz, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const chf = (c: number) => (c / 100).toFixed(2);
  const line = (cells: unknown[]) => cells.map(csvCell).join(";");
  const total = rows.reduce((t, r) => t + r.amountCents, 0);
  return (
    "﻿" +
    [
      line(["Date", "Client", "Prestation", "Montant (CHF)", "Moyen de paiement", "Statut"]),
      ...rows.map((r) => line([fmt.format(r.at), r.client, r.prestation, chf(r.amountCents), r.payment, r.status])),
      line(["Total encaissé", "", "", chf(total), "", ""]),
    ].join("\r\n") +
    "\r\n"
  );
}
