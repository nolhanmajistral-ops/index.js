import { describe, expect, it } from "vitest";
import { monthNet, objectivePlan, parseFinanceSettings, paymentBreakdown, remainingWorkdays, workingWeekdays } from "@/domain/revenue/finance";

describe("Argent — net estimé et provision", () => {
  it("net = CA du mois − produits ; provision = % du net (25 % par défaut), jamais négative", () => {
    expect(parseFinanceSettings(null)).toEqual({ productsMonthlyCents: 0, taxProvisionPct: 25 });
    expect(monthNet(400_000, { productsMonthlyCents: 30_000, taxProvisionPct: 25 })).toEqual({
      revenueCents: 400_000, productsCents: 30_000, netCents: 370_000, provisionPct: 25, provisionCents: 92_500, availableCents: 277_500,
    });
    const early = monthNet(10_000, { productsMonthlyCents: 30_000, taxProvisionPct: 25 });
    expect(early.netCents).toBe(-20_000);
    expect(early.provisionCents).toBe(0);
  });
});

describe("Argent — objectif de CA mensuel", () => {
  it("reste à faire, par jour travaillé restant, en coupes au panier moyen", () => {
    const p = objectivePlan({ targetCents: 600_000, actualCents: 450_000, remainingWorkdays: 6, avgTicketCents: 4_500 });
    expect(p).toMatchObject({ remainingCents: 150_000, perDayCents: 25_000, cutsNeeded: 34, reached: false });
    expect(p.progress).toBeCloseTo(0.75);
    expect(objectivePlan({ targetCents: 100, actualCents: 150, remainingWorkdays: 3, avgTicketCents: 40 })).toMatchObject({ reached: true, remainingCents: 0, progress: 1, cutsNeeded: 0 });
    expect(objectivePlan({ targetCents: 1000, actualCents: 0, remainingWorkdays: 0, avgTicketCents: null })).toMatchObject({ perDayCents: null, cutsNeeded: null });
  });

  it("jours travaillés : ceux où tu as eu des clients, sinon lundi → samedi", () => {
    const byWeekday = [0, 0, 5, 6, 4, 8, 9].map((count) => ({ count })); // mardi → samedi
    expect(workingWeekdays(byWeekday, 32)).toEqual([2, 3, 4, 5, 6]);
    expect(workingWeekdays(byWeekday, 3)).toEqual([1, 2, 3, 4, 5, 6]); // trop peu de données
  });

  it("jours travaillés restants dans le mois, aujourd'hui compris s'il n'est pas fini", () => {
    // Vendredi 11.12.2026 14:00 à Lausanne ; fin du mois : 01.01.2027 00:00 (heure locale).
    const now = new Date("2026-12-11T13:00:00Z");
    const end = new Date("2026-12-31T23:00:00Z");
    // Mardi → samedi : ve 11, sa 12, ma 15 → sa 19 (5), ma 22 → sa 26 (5), ma 29 → je 31 (3) = 15
    expect(remainingWorkdays(now, end, [2, 3, 4, 5, 6])).toBe(15);
    // Le soir (après 20:00), aujourd'hui ne compte plus.
    expect(remainingWorkdays(new Date("2026-12-11T20:30:00Z"), end, [2, 3, 4, 5, 6])).toBe(14);
  });
});

describe("Argent — moyens de paiement", () => {
  it("répartit le CA, « Non renseigné » pour le reste", () => {
    expect(paymentBreakdown([{ amountCents: 4000, paymentMethod: "TWINT" }, { amountCents: 5500, paymentMethod: "CASH" }, { amountCents: 4000, paymentMethod: "TWINT" }, { amountCents: 2000, paymentMethod: null }])).toEqual({ CASH: 5500, TWINT: 8000, CARD: 0, OTHER: 0, NONE: 2000 });
  });
});
