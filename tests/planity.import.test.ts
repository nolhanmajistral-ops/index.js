import { beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createTestUser, prisma, resetDb } from "./helpers/db";
import { rollbackImport, runPlanityImport } from "@/datahub/import";
import { createClient } from "@/repositories/clients";
import { createManualRevenue } from "@/repositories/revenues";
import { upsertService } from "@/repositories/services";
import { setAppointmentStatus } from "@/domain/planning/service";

const samples = path.join(process.cwd(), "docs", "samples");
const NOW = new Date("2026-10-02T12:00:00Z");
const csv = () => fs.readFileSync(path.join(samples, "planity-sample.csv"));
const xlsx = () => fs.readFileSync(path.join(samples, "planity-sample.xlsx"));
const importCsv = (userId: string, dryRun = false) => runPlanityImport(userId, { buffer: csv(), kind: "csv", fileName: "planity-sample.csv", mimeType: "text/csv", dryRun, now: NOW });

async function counts(userId: string) {
  const [clients, appointments, revenues, services, reviews] = await Promise.all([
    prisma.client.count({ where: { userId } }),
    prisma.appointment.count({ where: { userId } }),
    prisma.revenue.count({ where: { userId } }),
    prisma.service.count({ where: { userId } }),
    prisma.clientMatchReview.count({ where: { userId } }),
  ]);
  return { clients, appointments, revenues, services, reviews };
}

async function seedCatalog(userId: string) {
  for (const [name, chf] of [["Coupe", 40], ["Coupe + barbe", 55], ["Transformation", 55], ["Transformation + barbe", 65]] as const)
    await upsertService(userId, { name, priceCents: chf * 100 });
}

beforeEach(resetDb);

describe("Import Planity — bout en bout (PostgreSQL)", () => {
  it("l'aperçu (dry-run) calcule le rapport sans rien écrire", async () => {
    const u = await createTestUser();
    await seedCatalog(u.id);
    const before = await counts(u.id);
    const report = await importCsv(u.id, true);
    expect(report.dryRun).toBe(true);
    expect(report.batchId).toBeNull();
    expect(report.importedRows).toBe(19);
    expect(report.duplicateRows).toBe(1);
    expect(report.errorRows).toBe(4);
    expect(await counts(u.id)).toEqual(before);
    expect(await prisma.importBatch.count({ where: { userId: u.id } })).toBe(0);
  });

  it("importe, déduplique, matche, et le réimport produit 0 doublon", async () => {
    const u = await createTestUser();
    await seedCatalog(u.id);
    const r1 = await importCsv(u.id);
    expect(r1).toMatchObject({ totalRows: 24, importedRows: 19, duplicateRows: 1, errorRows: 4, clientsCreated: 10, reviewsCreated: 1 });
    expect(r1.servicesCreated).toEqual([]);
    // CA : rendez-vous réalisés uniquement (annulé, absent, futur exclus)
    // 40+55+55+65+55+40+40+55(Noah estimé)+55+40+40+65+55+40+40+55 = 795 CHF
    expect(r1.revenueCents).toBe(79500);
    expect(r1.estimatedRevenueCents).toBe(5500);
    const c1 = await counts(u.id);
    expect(c1.appointments).toBe(19);
    expect(c1.revenues).toBe(16);
    expect(await prisma.importRowError.count({ where: { importBatch: { userId: u.id } } })).toBe(4);
    // Attribution déclarée → HIGH
    const luca = await prisma.client.findFirstOrThrow({ where: { userId: u.id, displayName: "Luca Bianchi" }, include: { attribution: true, appointments: true } });
    expect(luca.attribution).toMatchObject({ channel: "INSTAGRAM", confidence: "HIGH", method: "DECLARED" });
    expect(luca.appointments).toHaveLength(4);
    // Jean Dupond → revue "À vérifier" vs Jean Dupont, jamais fusionné automatiquement
    const review = await prisma.clientMatchReview.findFirstOrThrow({ where: { userId: u.id }, include: { client: true, candidateClient: true } });
    expect(review.level).toBe("TO_VERIFY");
    expect([review.client.displayName, review.candidateClient.displayName].sort()).toEqual(["Jean Dupond", "Jean Dupont"]);

    const r2 = await importCsv(u.id);
    expect(r2.importedRows).toBe(0);
    expect(r2.duplicateRows).toBe(20);
    expect(r2.clientsCreated).toBe(0);
    expect(r2.alreadyImportedAt).not.toBeNull();
    expect(await counts(u.id)).toEqual(c1);

    // Même données au format XLSX (colonnes EN) → aucun doublon non plus
    const r3 = await runPlanityImport(u.id, { buffer: xlsx(), kind: "xlsx", fileName: "planity-sample.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", dryRun: false, now: NOW });
    expect(r3.importedRows).toBe(0);
    expect(await counts(u.id)).toEqual(c1);
  });

  it("rattache aux clients existants par email/téléphone ; propose une revue sur nom identique", async () => {
    const u = await createTestUser();
    await seedCatalog(u.id);
    const luca = await createClient(u.id, { fullName: "L. Bianchi", email: "LUCA.BIANCHI@example.com", source: "MANUAL" });
    const marco = await createClient(u.id, { fullName: "Marco Rossi", source: "MANUAL" });
    const r = await importCsv(u.id);
    expect(r.matchLevels.CERTAIN).toBeGreaterThanOrEqual(1);
    expect(await prisma.appointment.count({ where: { clientId: luca.id } })).toBe(4);
    // Marco Rossi (nom seul) : nouveau client + revue PROBABLE, pas de fusion automatique
    expect(await prisma.appointment.count({ where: { clientId: marco.id } })).toBe(0);
    const probable = await prisma.clientMatchReview.findFirst({ where: { userId: u.id, candidateClientId: marco.id } });
    expect(probable?.level).toBe("PROBABLE");
  });

  it("anti double-comptage : un revenu manuel identique est marqué doublon, et restauré au rollback", async () => {
    const u = await createTestUser();
    await seedCatalog(u.id);
    const luca = await createClient(u.id, { fullName: "Luca Bianchi", email: "luca.bianchi@example.com", source: "MANUAL" });
    const manual = await createManualRevenue(u.id, { amountCents: 4000, occurredAt: new Date("2026-09-01T08:00:00Z"), clientId: luca.id, serviceId: null, kind: "SERVICE", reviewStatus: "OK" });
    const r = await importCsv(u.id);
    expect(r.manualRevenueMarkedDuplicate).toBe(1);
    const after = await prisma.revenue.findUniqueOrThrow({ where: { id: manual.id } });
    expect(after.reviewStatus).toBe("DUPLICATE_IGNORED");
    const okTotal = await prisma.revenue.aggregate({ where: { userId: u.id, reviewStatus: "OK" }, _sum: { amountCents: true } });
    expect(okTotal._sum.amountCents).toBe(79500); // le manuel n'est pas compté en plus

    await rollbackImport(u.id, r.batchId!);
    const restored = await prisma.revenue.findUniqueOrThrow({ where: { id: manual.id } });
    expect(restored.reviewStatus).toBe("OK");
    expect(restored.duplicateOfId).toBeNull();
  });

  it("rollback : supprime uniquement ce que l'import a créé, puis réimport possible", async () => {
    const u = await createTestUser();
    await seedCatalog(u.id);
    const keep = await createClient(u.id, { fullName: "Client Manuel", source: "MANUAL" });
    const before = await counts(u.id);
    const r = await importCsv(u.id);
    await rollbackImport(u.id, r.batchId!);
    expect(await counts(u.id)).toEqual(before);
    expect(await prisma.client.findUnique({ where: { id: keep.id } })).not.toBeNull();
    const batch = await prisma.importBatch.findUniqueOrThrow({ where: { id: r.batchId! } });
    expect(batch.status).toBe("ROLLED_BACK");
    await expect(rollbackImport(u.id, r.batchId!)).rejects.toThrow();
    const again = await importCsv(u.id);
    expect(again.importedRows).toBe(19);
  });

  it("un autre utilisateur ne peut pas annuler mon import", async () => {
    const a = await createTestUser("A");
    const b = await createTestUser("B");
    await seedCatalog(a.id);
    const r = await importCsv(a.id);
    await expect(rollbackImport(b.id, r.batchId!)).rejects.toThrow("Import introuvable");
    expect(await prisma.appointment.count({ where: { userId: a.id } })).toBe(19);
  });

  it("crée les prestations inconnues (source PLANITY) et les supprime au rollback", async () => {
    const u = await createTestUser();
    const r = await importCsv(u.id);
    expect(r.servicesCreated.sort()).toEqual(["Coupe", "Coupe + barbe", "Transformation", "Transformation + barbe"]);
    await rollbackImport(u.id, r.batchId!);
    expect(await prisma.service.count({ where: { userId: u.id } })).toBe(0);
  });
});

describe("Import Planity — mise à jour des statuts (annulé / réalisé)", () => {
  const HEADER = "ID RDV;Date RDV;Heure;Prénom;Nom;E-mail;Téléphone;Prestation;Prix;Statut;Comment nous as-tu trouvé ?;Notes";
  /** Lignes : [id, date jj/mm/aaaa, heure, statut]. Toujours le même client et la même prestation. */
  const file = (rows: [string, string, string, string][]) =>
    Buffer.from([HEADER, ...rows.map(([id, date, time, status]) => `${id};${date};${time};Sami;Haddad;sami.haddad@example.com;079 000 99 01;Coupe;40;${status};;`)].join("\n"), "utf8");
  const run = (userId: string, rows: [string, string, string, string][], dryRun = false) =>
    runPlanityImport(userId, { buffer: file(rows), kind: "csv", fileName: "statuts.csv", mimeType: "text/csv", dryRun, now: NOW });
  const appt = (userId: string, externalId: string) =>
    prisma.appointment.findFirstOrThrow({ where: { userId, source: "PLANITY", externalId }, include: { revenue: true } });

  it("un rendez-vous annulé sur Planity passe en Annulé (revenu retiré), le client est conservé", async () => {
    const u = await createTestUser();
    await seedCatalog(u.id);
    await run(u.id, [["PL-9001", "28/09/2026", "10:00", "Honoré"], ["PL-9002", "05/10/2026", "10:00", "Confirmé"]]);
    expect((await appt(u.id, "PL-9001")).revenue).not.toBeNull();
    const clientsBefore = await prisma.client.count({ where: { userId: u.id } });

    const r = await run(u.id, [["PL-9001", "28/09/2026", "10:00", "Annulé"], ["PL-9002", "05/10/2026", "10:00", "Annulé"]]);
    expect(r).toMatchObject({ importedRows: 0, duplicateRows: 0, cancellationsApplied: 2, completionsApplied: 0, revenueRemovedCents: 4000 });
    const a1 = await appt(u.id, "PL-9001");
    expect(a1.status).toBe("CANCELLED");
    expect(a1.revenue).toBeNull();
    expect((await appt(u.id, "PL-9002")).status).toBe("CANCELLED");
    expect(await prisma.client.count({ where: { userId: u.id } })).toBe(clientsBefore);
    expect(await prisma.appointment.count({ where: { userId: u.id } })).toBe(2); // rien n'est supprimé

    // Réimport identique : plus rien à changer.
    const again = await run(u.id, [["PL-9001", "28/09/2026", "10:00", "Annulé"]]);
    expect(again).toMatchObject({ duplicateRows: 1, cancellationsApplied: 0 });
  });

  it("un rendez-vous passé en réalisé sur Planity passe en Réalisé (revenu créé)", async () => {
    const u = await createTestUser();
    await seedCatalog(u.id);
    await run(u.id, [["PL-9003", "29/09/2026", "11:00", "Confirmé"]]);
    expect((await appt(u.id, "PL-9003")).revenue).toBeNull();
    const r = await run(u.id, [["PL-9003", "29/09/2026", "11:00", "Honoré"]]);
    expect(r).toMatchObject({ completionsApplied: 1, cancellationsApplied: 0, revenueCents: 4000 });
    const a = await appt(u.id, "PL-9003");
    expect(a.status).toBe("COMPLETED");
    expect(a.revenue?.amountCents).toBe(4000);
  });

  it("ton statut fait foi : un statut choisi dans l'app n'est jamais écrasé par Planity", async () => {
    const u = await createTestUser();
    await seedCatalog(u.id);
    await run(u.id, [["PL-9004", "29/09/2026", "14:00", "Confirmé"], ["PL-9005", "29/09/2026", "15:00", "Confirmé"]]);
    await setAppointmentStatus(u.id, (await appt(u.id, "PL-9004")).id, "COMPLETED", NOW); // confirmé à la main
    await setAppointmentStatus(u.id, (await appt(u.id, "PL-9005")).id, "NO_SHOW", NOW); // absent, choisi à la main
    const r = await run(u.id, [["PL-9004", "29/09/2026", "14:00", "Annulé"], ["PL-9005", "29/09/2026", "15:00", "Honoré"]]);
    expect(r).toMatchObject({ cancellationsApplied: 0, completionsApplied: 0, statusKeptManual: 2, duplicateRows: 2 });
    const a4 = await appt(u.id, "PL-9004");
    expect(a4.status).toBe("COMPLETED");
    expect(a4.revenue).not.toBeNull();
    expect((await appt(u.id, "PL-9005")).status).toBe("NO_SHOW");
  });

  it("une ligne sans statut ne modifie jamais un rendez-vous existant", async () => {
    const u = await createTestUser();
    await seedCatalog(u.id);
    await run(u.id, [["PL-9006", "29/09/2026", "16:00", "Annulé"]]);
    const r = await run(u.id, [["PL-9006", "29/09/2026", "16:00", ""]]); // statut supposé « réalisé » (passé)
    expect(r).toMatchObject({ duplicateRows: 1, completionsApplied: 0 });
    expect((await appt(u.id, "PL-9006")).status).toBe("CANCELLED");
  });

  it("l'aperçu annonce les mêmes mises à jour sans rien écrire", async () => {
    const u = await createTestUser();
    await seedCatalog(u.id);
    await run(u.id, [["PL-9007", "28/09/2026", "10:00", "Honoré"], ["PL-9008", "29/09/2026", "10:00", "Confirmé"]]);
    const before = await counts(u.id);
    const preview = await run(u.id, [["PL-9007", "28/09/2026", "10:00", "Annulé"], ["PL-9008", "29/09/2026", "10:00", "Honoré"]], true);
    expect(preview).toMatchObject({ cancellationsApplied: 1, completionsApplied: 1, revenueRemovedCents: 4000, revenueCents: 4000 });
    expect(await counts(u.id)).toEqual(before);
    expect((await appt(u.id, "PL-9007")).status).toBe("COMPLETED");
    expect((await appt(u.id, "PL-9008")).status).toBe("BOOKED");
  });

  it("le rollback restaure le statut et le revenu (même revenu), sauf si tu as changé le statut depuis", async () => {
    const u = await createTestUser();
    await seedCatalog(u.id);
    await run(u.id, [["PL-9009", "28/09/2026", "10:00", "Honoré"], ["PL-9010", "29/09/2026", "10:00", "Confirmé"], ["PL-9011", "29/09/2026", "12:00", "Confirmé"]]);
    const revenueId = (await appt(u.id, "PL-9009")).revenue!.id;
    const r = await run(u.id, [["PL-9009", "28/09/2026", "10:00", "Annulé"], ["PL-9010", "29/09/2026", "10:00", "Honoré"], ["PL-9011", "29/09/2026", "12:00", "Annulé"]]);
    // Changement manuel après l'import : il doit survivre au rollback.
    await setAppointmentStatus(u.id, (await appt(u.id, "PL-9011")).id, "NO_SHOW", NOW);

    await rollbackImport(u.id, r.batchId!);
    const a9 = await appt(u.id, "PL-9009");
    expect(a9.status).toBe("COMPLETED");
    expect(a9.revenue?.id).toBe(revenueId);
    const a10 = await appt(u.id, "PL-9010");
    expect(a10.status).toBe("BOOKED");
    expect(a10.revenue).toBeNull();
    expect((await appt(u.id, "PL-9011")).status).toBe("NO_SHOW");
  });
});
