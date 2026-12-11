import type { AppointmentStatus, DataSource, Prisma, Revenue, RevenueReviewStatus } from "@prisma/client";
import { prisma, type Tx } from "@/lib/db";
import { logger } from "@/lib/logger";
import { sha256Hex } from "@/lib/crypto";
import { DAY_MS } from "@/lib/dates";
import { planityProvider, mappingIsUsable, type ColumnMapping, type FileKind, type PlanityAppointmentRecord } from "@/providers/planity";
import { displayName, normalizePersonName, normalizeText } from "@/datahub/normalization";
import { appointmentDedupKey, appointmentRevenueDedupKey } from "@/datahub/deduplication";
import { matchClient, type MatchableClient, type MatchLevel } from "@/datahub/matching";
import { attributionFromDeclaration } from "@/domain/attribution/declared";
import { appointmentGeneratesRevenue, classifyManualRevenue } from "@/domain/revenue/ledger";
import type { RevenueRow } from "@/domain/revenue/types";
import { contactHashes, createClient, type ClientInput } from "@/repositories/clients";
import { insertAppointmentWithRevenue, type AppointmentInput } from "@/repositories/appointments";
import { revenueRowSelect } from "@/repositories/revenues";
import { addRowErrors, ChangeRecorder, createImportBatch, finishImportBatch, findCompletedBatchByHash } from "@/repositories/imports";
import { finishSyncJob, startSyncJob } from "@/repositories/sync";
import { audit } from "@/repositories/audit";

export interface ImportReport {
  batchId: string | null;
  dryRun: boolean;
  fileName: string;
  totalRows: number;
  importedRows: number;
  duplicateRows: number;
  skippedRows: number;
  errorRows: number;
  clientsCreated: number;
  clientsMatched: number;
  reviewsCreated: number;
  servicesCreated: string[];
  revenueCents: number;
  estimatedRevenueCents: number;
  manualRevenueMarkedDuplicate: number;
  manualRevenueMarkedReview: number;
  /** Rendez-vous déjà présents passés en « Annulé » par cet import. */
  cancellationsApplied: number;
  /** Rendez-vous déjà présents passés en « Réalisé » par cet import. */
  completionsApplied: number;
  /** Statut différent sur Planity, mais choisi par l'utilisateur dans l'app : conservé. */
  statusKeptManual: number;
  /** CA retiré par les annulations appliquées. */
  revenueRemovedCents: number;
  matchLevels: Record<MatchLevel, number>;
  warnings: string[];
  errors: { rowNumber: number; error: string; rawValue: string; correction?: string | null }[];
  preview: { rowNumber: number; date: string; client: string; service: string; priceCents: number | null; status: string; outcome: string; match: MatchLevel | "—" }[];
  alreadyImportedAt: string | null;
}

export interface ParsedImport {
  kind: FileKind;
  headers: string[];
  headerRowNumber: number;
  rowCount: number;
  detectedMapping: ColumnMapping;
}

export async function inspectFile(buffer: Buffer, kind: FileKind): Promise<ParsedImport> {
  const table = await planityProvider.readExport(buffer, kind);
  return { kind, headers: table.headers, headerRowNumber: table.headerRowNumber, rowCount: table.rows.length, detectedMapping: planityProvider.detectMapping(table) };
}

const sourceKeyFor = (r: PlanityAppointmentRecord) => (r.email || r.phone ? null : `PLANITY:name:${normalizePersonName(r.clientName)}`);

/** Fenêtre de recherche des revenus manuels autour d'un revenu importé (même règle que revenuesAround). */
const MANUAL_WINDOW_MS = 1.5 * DAY_MS;

/** Statuts Planity qui mettent à jour un rendez-vous déjà présent (les autres restent « doublon ignoré »). */
const SYNCED_STATUSES = new Set<AppointmentStatus>(["CANCELLED", "COMPLETED"]);

/** Rendez-vous déjà en base, tel que préchargé par l'import (mis à jour en mémoire au fil des lignes). */
interface ExistingAppointment {
  id: string;
  source: DataSource;
  externalId: string | null;
  dedupKey: string;
  status: AppointmentStatus;
  statusSetManuallyAt: Date | null;
  lastSyncedAt: Date | null;
  clientId: string | null;
  serviceId: string | null;
  serviceName: string;
  startsAt: Date;
  priceCents: number;
  revenue: Revenue | null;
}

/** Effet d'un changement de statut sur le revenu lié au rendez-vous. */
interface StatusUpdateResult {
  revenue: RevenueRow | null; // revenu créé (passage en réalisé)
  removedCents: number; // revenu retiré (annulation)
}

const toRevenueRow = (r: Revenue): RevenueRow => ({
  id: r.id,
  amountCents: r.amountCents,
  occurredAt: r.occurredAt,
  source: r.source,
  kind: r.kind,
  clientId: r.clientId,
  serviceId: r.serviceId,
  appointmentId: r.appointmentId,
  isEstimated: r.isEstimated,
  reviewStatus: r.reviewStatus,
});

/** Revenu d'un rendez-vous existant qui passe en réalisé (mêmes règles que insertAppointmentWithRevenue). */
function revenueDataFor(userId: string, a: ExistingAppointment, batchId: string | null, now: Date, estimated: boolean) {
  return {
    userId,
    appointmentId: a.id,
    clientId: a.clientId,
    serviceId: a.serviceId,
    amountCents: a.priceCents,
    occurredAt: a.startsAt,
    kind: "SERVICE" as const,
    dedupKey: appointmentRevenueDedupKey(a.dedupKey),
    label: a.serviceName,
    source: a.source,
    externalId: a.source === "PLANITY" && a.externalId ? `appt:${a.externalId}` : null,
    importBatchId: batchId,
    importedAt: now,
    isEstimated: estimated,
  };
}

/** Prestation telle qu'utilisée par l'import. */
interface ServiceRef {
  id: string;
  name: string;
  normalizedName: string;
  priceCents: number;
}

/**
 * Toutes les écritures de l'import passent par ce « store ».
 * - DbStore : écrit réellement, dans la transaction d'import.
 * - SimulationStore : aperçu (dry-run), n'écrit rien et ne garde que des identifiants fictifs en mémoire.
 * Le reste du pipeline (matching, déduplication, comptage) est strictement identique dans les deux cas,
 * ce qui garantit que l'aperçu annonce exactement ce que fera l'import.
 */
interface ImportStore {
  readonly batchId: string | null;
  createClient(input: ClientInput): Promise<MatchableClient>;
  createSourceIdentifier(clientId: string, value: string): Promise<void>;
  createAttribution(data: { clientId: string; channel: ReturnType<typeof attributionFromDeclaration>["channel"]; confidence: ReturnType<typeof attributionFromDeclaration>["confidence"]; declaredAnswer: string }): Promise<void>;
  createReview(data: { clientId: string; candidateClientId: string; level: Exclude<MatchLevel, "CERTAIN" | "UNKNOWN">; score: number; reasons: unknown }): Promise<void>;
  createService(data: { name: string; normalizedName: string; priceCents: number; importedAt: Date }): Promise<ServiceRef>;
  createAppointment(input: AppointmentInput, dedupKey: string): Promise<{ revenue: RevenueRow | null }>;
  /** Met à jour le statut d'un rendez-vous existant (annulé / réalisé) et son revenu ; mute `appt` en mémoire. */
  updateAppointmentStatus(appt: ExistingAppointment, status: AppointmentStatus, opts: { now: Date; estimated: boolean }): Promise<StatusUpdateResult>;
  flagManualRevenue(manual: RevenueRow, status: RevenueReviewStatus, duplicateOfId: string, reviewNote: string): Promise<void>;
  finish(report: ImportReport, errors: ImportReport["errors"]): Promise<void>;
}

class DbStore implements ImportStore {
  private constructor(
    private readonly userId: string,
    private readonly tx: Tx,
    readonly batchId: string,
    private readonly changes: ChangeRecorder,
  ) {}

  static async open(userId: string, tx: Tx, batch: Parameters<typeof createImportBatch>[1]) {
    const created = await createImportBatch(userId, batch, tx);
    return new DbStore(userId, tx, created.id, new ChangeRecorder(created.id, tx));
  }

  async createClient(input: ClientInput) {
    const c = await createClient(this.userId, input, this.tx);
    await this.changes.record("Client", c.id, "CREATED");
    return { id: c.id, normalizedName: c.normalizedName, emailHash: c.emailHash, phoneHash: c.phoneHash, sourceKeys: [] };
  }

  async createSourceIdentifier(clientId: string, value: string) {
    const ident = await this.tx.clientIdentifier.create({ data: { userId: this.userId, clientId, type: "EXTERNAL", value, source: "PLANITY" } });
    await this.changes.record("ClientIdentifier", ident.id, "CREATED");
  }

  async createAttribution(d: Parameters<ImportStore["createAttribution"]>[0]) {
    const attr = await this.tx.attribution.create({
      data: { userId: this.userId, clientId: d.clientId, channel: d.channel, confidence: d.confidence, method: "DECLARED", declaredAnswer: d.declaredAnswer, source: "PLANITY" },
    });
    await this.changes.record("Attribution", attr.id, "CREATED");
  }

  async createReview(d: Parameters<ImportStore["createReview"]>[0]) {
    const review = await this.tx.clientMatchReview.create({
      data: { userId: this.userId, clientId: d.clientId, candidateClientId: d.candidateClientId, level: d.level, score: d.score, reasons: d.reasons as Prisma.InputJsonValue, importBatchId: this.batchId },
    });
    await this.changes.record("ClientMatchReview", review.id, "CREATED");
  }

  async createService(d: Parameters<ImportStore["createService"]>[0]) {
    const s = await this.tx.service.create({ data: { userId: this.userId, name: d.name, normalizedName: d.normalizedName, priceCents: d.priceCents, source: "PLANITY", importedAt: d.importedAt, active: true } });
    await this.changes.record("Service", s.id, "CREATED");
    return s;
  }

  async createAppointment(input: AppointmentInput, dedupKey: string) {
    const res = await insertAppointmentWithRevenue(this.userId, input, dedupKey, this.tx);
    await this.changes.record("Appointment", res.appointment.id, "CREATED");
    if (!res.revenue) return { revenue: null };
    await this.changes.record("Revenue", res.revenue.id, "CREATED");
    return { revenue: res.revenue };
  }

  async updateAppointmentStatus(appt: ExistingAppointment, status: AppointmentStatus, opts: { now: Date; estimated: boolean }) {
    const previous = { status: appt.status, lastSyncedAt: appt.lastSyncedAt?.toISOString() ?? null };
    await this.tx.appointment.update({ where: { id: appt.id }, data: { status, lastSyncedAt: opts.now } });
    const shouldHaveRevenue = appointmentGeneratesRevenue({ status, priceCents: appt.priceCents });
    let created: Revenue | null = null;
    let deleted: Revenue | null = null;
    if (shouldHaveRevenue && !appt.revenue) {
      created = await this.tx.revenue.create({ data: revenueDataFor(this.userId, appt, this.batchId, opts.now, opts.estimated) });
    } else if (!shouldHaveRevenue && appt.revenue) {
      await this.tx.revenue.delete({ where: { id: appt.revenue.id } });
      deleted = appt.revenue;
    }
    // Une seule entrée de journal : le rollback restaure le statut ET le revenu ensemble (voir rollback.ts).
    await this.changes.record("Appointment", appt.id, "UPDATED", {
      ...previous,
      setTo: status,
      createdRevenueId: created?.id ?? null,
      deletedRevenue: deleted ? (JSON.parse(JSON.stringify(deleted)) as Record<string, unknown>) : null,
    });
    appt.status = status;
    appt.lastSyncedAt = opts.now;
    appt.revenue = created ?? (deleted ? null : appt.revenue);
    return { revenue: created ? toRevenueRow(created) : null, removedCents: deleted?.amountCents ?? 0 };
  }

  async flagManualRevenue(manual: RevenueRow, status: RevenueReviewStatus, duplicateOfId: string, reviewNote: string) {
    await this.changes.record("Revenue", manual.id, "UPDATED", { reviewStatus: "OK", duplicateOfId: null, reviewNote: null });
    await this.tx.revenue.update({ where: { id: manual.id }, data: { reviewStatus: status, duplicateOfId, reviewNote } });
  }

  async finish(report: ImportReport, errors: ImportReport["errors"]) {
    await addRowErrors(this.batchId, errors, this.tx);
    await this.changes.flush();
    await finishImportBatch(
      this.batchId,
      { status: "COMPLETED", totalRows: report.totalRows, importedRows: report.importedRows, skippedRows: report.skippedRows, duplicateRows: report.duplicateRows, errorRows: report.errorRows, report: { ...report, preview: undefined, errors: undefined } as unknown as Record<string, unknown> },
      this.tx,
    );
  }
}

/** Aperçu : aucune écriture, aucune transaction. Les objets « créés » n'existent qu'en mémoire. */
class SimulationStore implements ImportStore {
  readonly batchId = null;
  private seq = 0;
  constructor(private readonly userId: string) {}
  private nextId(prefix: string) {
    return `apercu-${prefix}-${++this.seq}`;
  }

  async createClient(input: ClientInput) {
    const name = displayName(input.firstName, input.lastName, input.fullName);
    if (!name) throw new Error("Nom du client requis");
    const h = contactHashes(this.userId, input.email, input.phone);
    return { id: this.nextId("client"), normalizedName: normalizePersonName(name), emailHash: h.emailHash, phoneHash: h.phoneHash, sourceKeys: [] };
  }
  async createSourceIdentifier() {}
  async createAttribution() {}
  async createReview() {}
  async createService(d: Parameters<ImportStore["createService"]>[0]) {
    return { id: this.nextId("service"), name: d.name, normalizedName: d.normalizedName, priceCents: d.priceCents };
  }
  async createAppointment(input: AppointmentInput) {
    const appointmentId = this.nextId("rdv");
    if (!appointmentGeneratesRevenue(input)) return { revenue: null };
    return {
      revenue: {
        id: this.nextId("revenu"),
        amountCents: input.priceCents,
        occurredAt: input.startsAt,
        source: input.source,
        kind: "SERVICE" as const,
        clientId: input.clientId,
        serviceId: input.serviceId,
        appointmentId,
        isEstimated: input.revenueEstimated ?? false,
        reviewStatus: "OK" as const,
      },
    };
  }
  async updateAppointmentStatus(appt: ExistingAppointment, status: AppointmentStatus, opts: { now: Date; estimated: boolean }) {
    const shouldHaveRevenue = appointmentGeneratesRevenue({ status, priceCents: appt.priceCents });
    let created: Revenue | null = null;
    let removedCents = 0;
    if (shouldHaveRevenue && !appt.revenue) {
      const data = revenueDataFor(this.userId, appt, null, opts.now, opts.estimated);
      created = { ...data, id: this.nextId("revenu"), reviewStatus: "OK", reviewNote: null, duplicateOfId: null, lastSyncedAt: null, sourceUpdatedAt: null, createdAt: opts.now, updatedAt: opts.now };
    } else if (!shouldHaveRevenue && appt.revenue) {
      removedCents = appt.revenue.amountCents;
    }
    appt.status = status;
    appt.lastSyncedAt = opts.now;
    appt.revenue = created ?? (removedCents ? null : appt.revenue);
    return { revenue: created ? toRevenueRow(created) : null, removedCents };
  }
  async flagManualRevenue() {}
  async finish() {}
}

/** Bornes temporelles des rendez-vous du fichier (pour précharger en une requête). */
function dateBounds(records: PlanityAppointmentRecord[]) {
  let min = Infinity;
  let max = -Infinity;
  for (const r of records) {
    const t = r.startsAt.getTime();
    if (t < min) min = t;
    if (t > max) max = t;
  }
  return { min, max };
}

/**
 * Pipeline d'import Planity : parsing → mapping → validation → matching → déduplication → écriture → rapport.
 *
 * Les données existantes (clients, prestations, rendez-vous, revenus manuels) sont préchargées en quelques
 * requêtes, puis tout le matching et la déduplication se font en mémoire.
 * - dryRun = true : simulation pure, aucune transaction ni écriture (aperçu exact, rapide même sur un gros fichier).
 * - dryRun = false : une transaction, quelques requêtes d'écriture par ligne, journal de rollback écrit en une fois.
 * Réimporter le même fichier produit 0 nouvelle ligne (clés externes + clés métier déterministes).
 */
export async function runPlanityImport(
  userId: string,
  input: { buffer: Buffer; kind: FileKind; fileName: string; mimeType: string; mapping?: ColumnMapping; dryRun: boolean; now?: Date },
): Promise<ImportReport> {
  const table = await planityProvider.readExport(input.buffer, input.kind);
  const mapping = input.mapping ?? planityProvider.detectMapping(table);
  const usable = mappingIsUsable(mapping);
  if (!usable.ok) throw new Error(`Colonnes obligatoires non associées : ${usable.missing.join(", ")}`);
  const fileHash = sha256Hex(input.buffer);
  const previous = await findCompletedBatchByHash(userId, fileHash);
  const extracted = planityProvider.getAppointments(table, mapping, input.now);

  const run = async (db: Tx, store: ImportStore): Promise<ImportReport> => {
    const now = new Date();
    const report: ImportReport = {
      batchId: store.batchId,
      dryRun: input.dryRun,
      fileName: input.fileName,
      totalRows: table.rows.length,
      importedRows: 0,
      duplicateRows: 0,
      skippedRows: 0,
      errorRows: extracted.errors.length,
      clientsCreated: 0,
      clientsMatched: 0,
      reviewsCreated: 0,
      servicesCreated: [],
      revenueCents: 0,
      estimatedRevenueCents: 0,
      manualRevenueMarkedDuplicate: 0,
      manualRevenueMarkedReview: 0,
      cancellationsApplied: 0,
      completionsApplied: 0,
      statusKeptManual: 0,
      revenueRemovedCents: 0,
      matchLevels: { CERTAIN: 0, PROBABLE: 0, TO_VERIFY: 0, UNKNOWN: 0 },
      warnings: [...extracted.warnings],
      errors: extracted.errors,
      preview: [],
      alreadyImportedAt: previous ? previous.createdAt.toISOString() : null,
    };
    if (previous) report.warnings.push(`Ce fichier a déjà été importé le ${previous.createdAt.toLocaleDateString("fr-CH")} : les lignes déjà présentes seront ignorées.`);

    // ── Préchargement (lecture seule) ────────────────────────────────────────────
    const { min, max } = dateBounds(extracted.records);
    const hasRecords = extracted.records.length > 0;
    const externalIds = [...new Set(extracted.records.map((r) => r.externalId).filter((x): x is string => !!x))];
    // Requêtes séquentielles : une transaction interactive Prisma n'accepte pas de requêtes parallèles.
    const existing = await db.client.findMany({ where: { userId, mergedIntoId: null }, select: { id: true, normalizedName: true, emailHash: true, phoneHash: true } });
    const srcIds = await db.clientIdentifier.findMany({ where: { userId, type: "EXTERNAL" }, select: { clientId: true, value: true } });
    const serviceRows = await db.service.findMany({ where: { userId }, select: { id: true, name: true, normalizedName: true, priceCents: true } });
    const appointmentRows = hasRecords
      ? await db.appointment.findMany({
          where: {
            userId,
            OR: [
              ...(externalIds.length ? [{ source: "PLANITY" as const, externalId: { in: externalIds } }] : []),
              // La clé métier contient la minute du rendez-vous : une marge d'un jour suffit largement.
              { startsAt: { gte: new Date(min - DAY_MS), lt: new Date(max + DAY_MS) } },
            ],
          },
          select: {
            id: true, source: true, externalId: true, dedupKey: true, status: true, statusSetManuallyAt: true, lastSyncedAt: true,
            clientId: true, serviceId: true, serviceName: true, startsAt: true, priceCents: true, revenue: true,
          },
        })
      : [];
    const manualRows: RevenueRow[] = hasRecords
      ? await db.revenue.findMany({
          where: { userId, source: "MANUAL", reviewStatus: "OK", appointmentId: null, occurredAt: { gte: new Date(min - MANUAL_WINDOW_MS), lt: new Date(max + MANUAL_WINDOW_MS) } },
          select: revenueRowSelect,
        })
      : [];

    // Index de matching (aucune donnée en clair) + clés source existantes.
    const keysByClient = new Map<string, string[]>();
    for (const s of srcIds) keysByClient.set(s.clientId, [...(keysByClient.get(s.clientId) ?? []), s.value]);
    const index: MatchableClient[] = existing.map((e) => ({ ...e, sourceKeys: keysByClient.get(e.id) ?? [] }));
    const services = new Map<string, ServiceRef>(serviceRows.map((s) => [s.normalizedName, s]));
    const knownExternalIds = new Set(appointmentRows.filter((a) => a.source === "PLANITY" && a.externalId).map((a) => a.externalId as string));
    const knownDedupKeys = new Set(appointmentRows.map((a) => a.dedupKey));
    // Rendez-vous déjà en base, pour mettre à jour leur statut (annulé / réalisé sur Planity).
    const existingAppointments: ExistingAppointment[] = appointmentRows.map((a) => ({ ...a }));
    const existingByExternalId = new Map<string, ExistingAppointment>(existingAppointments.filter((a) => a.source === "PLANITY" && a.externalId).map((a) => [a.externalId as string, a]));
    const existingByDedupKey = new Map<string, ExistingAppointment>(existingAppointments.map((a) => [a.dedupKey, a]));
    const manualRevenues: RevenueRow[] = manualRows.map((m) => ({ ...m }));
    const resolvedInFile = new Map<string, string>(); // identité dans le fichier → clientId

    /** Revenu créé par l'import : compté dans le rapport + anti double-comptage avec les saisies manuelles (±36 h). */
    const onRevenueCreated = async (revenue: RevenueRow, estimated: boolean) => {
      report.revenueCents += revenue.amountCents;
      if (estimated) report.estimatedRevenueCents += revenue.amountCents;
      const t = revenue.occurredAt.getTime();
      for (const manual of manualRevenues) {
        if (manual.reviewStatus !== "OK") continue;
        const mt = manual.occurredAt.getTime();
        if (mt < t - MANUAL_WINDOW_MS || mt >= t + MANUAL_WINDOW_MS) continue;
        const d = classifyManualRevenue({ amountCents: manual.amountCents, occurredAt: manual.occurredAt, clientId: manual.clientId, serviceId: manual.serviceId, kind: manual.kind }, [{ ...revenue, reviewStatus: "OK" }]);
        if (d.decision === "CREATE") continue;
        const status: RevenueReviewStatus = d.decision === "DUPLICATE" ? "DUPLICATE_IGNORED" : "NEEDS_REVIEW";
        await store.flagManualRevenue(manual, status, revenue.id, `Import Planity : ${d.reason}`);
        manual.reviewStatus = status;
        if (status === "DUPLICATE_IGNORED") report.manualRevenueMarkedDuplicate++;
        else report.manualRevenueMarkedReview++;
      }
    };

    // ── Traitement ligne par ligne (en mémoire + écritures via le store) ─────────
    for (const r of extracted.records) {
      const h = contactHashes(userId, r.email, r.phone);
      const fileIdentity = h.emailHash ?? h.phoneHash ?? `name:${normalizePersonName(r.clientName)}`;
      let clientId = resolvedInFile.get(fileIdentity) ?? null;
      let level: MatchLevel = "CERTAIN";

      if (!clientId) {
        const sourceKey = sourceKeyFor(r);
        const m = matchClient({ normalizedName: normalizePersonName(r.clientName), emailHash: h.emailHash, phoneHash: h.phoneHash, sourceKey }, index);
        level = m.level;
        report.matchLevels[m.level]++;
        if (m.clientId) {
          clientId = m.clientId;
          report.clientsMatched++;
        } else {
          const declared = attributionFromDeclaration(r.howFound);
          const client = await store.createClient({
            firstName: r.firstName,
            lastName: r.lastName,
            fullName: r.clientName,
            email: r.email,
            phone: r.phone,
            acquisitionChannel: declared.channel === "UNKNOWN" ? "UNKNOWN" : declared.channel,
            source: "PLANITY",
            externalId: null,
            importedAt: now,
          });
          if (sourceKey) await store.createSourceIdentifier(client.id, sourceKey);
          if (r.howFound) await store.createAttribution({ clientId: client.id, channel: declared.channel, confidence: declared.confidence, declaredAnswer: r.howFound });
          clientId = client.id;
          report.clientsCreated++;
          index.push({ ...client, sourceKeys: sourceKey ? [sourceKey] : [] });
          if (m.candidateId && (m.level === "PROBABLE" || m.level === "TO_VERIFY")) {
            await store.createReview({ clientId: client.id, candidateClientId: m.candidateId, level: m.level, score: m.score, reasons: m.reasons });
            report.reviewsCreated++;
          }
        }
        resolvedInFile.set(fileIdentity, clientId);
      }

      // Prestation : rattachement au catalogue, sinon création (source PLANITY).
      const sKey = normalizeText(r.serviceName);
      let service = services.get(sKey) ?? null;
      if (!service) {
        service = await store.createService({ name: r.serviceName, normalizedName: sKey, priceCents: r.priceCents ?? 0, importedAt: now });
        services.set(sKey, service);
        report.servicesCreated.push(r.serviceName);
      }
      const estimated = r.priceCents === null;
      const priceCents = r.priceCents ?? service.priceCents;

      // Déduplication : clé externe Planity puis clé métier (client + minute + prestation).
      const dedupKey = appointmentDedupKey({ clientId, clientName: r.clientName, startsAt: r.startsAt, serviceName: service.name });
      const duplicate = (!!r.externalId && knownExternalIds.has(r.externalId)) || knownDedupKeys.has(dedupKey);
      const previewRow = { rowNumber: r.rowNumber, date: r.startsAt.toISOString(), client: r.clientName, service: service.name, priceCents, status: r.status, outcome: "", match: level as MatchLevel | "—" };

      if (duplicate) {
        // Rendez-vous déjà présent : un statut explicite « annulé » ou « réalisé » sur Planity met à jour le statut,
        // sauf si l'utilisateur a choisi lui-même le statut dans l'app (sa décision fait foi). Le client n'est jamais touché.
        const existingAppt = (r.externalId ? existingByExternalId.get(r.externalId) : undefined) ?? existingByDedupKey.get(dedupKey);
        const wanted = !r.statusAssumed && SYNCED_STATUSES.has(r.status) ? r.status : null;
        if (existingAppt && wanted && existingAppt.status !== wanted) {
          if (existingAppt.statusSetManuallyAt) {
            report.duplicateRows++;
            report.statusKeptManual++;
            previewRow.outcome = "Doublon ignoré (ton statut fait foi)";
          } else {
            const res = await store.updateAppointmentStatus(existingAppt, wanted, { now, estimated });
            report.revenueRemovedCents += res.removedCents;
            if (res.revenue) await onRevenueCreated(res.revenue, estimated);
            if (wanted === "CANCELLED") {
              report.cancellationsApplied++;
              previewRow.outcome = "Annulation appliquée";
            } else {
              report.completionsApplied++;
              previewRow.outcome = "Passé en réalisé";
            }
          }
        } else {
          report.duplicateRows++;
          previewRow.outcome = "Doublon ignoré";
        }
      } else {
        const res = await store.createAppointment(
          { clientId, clientName: r.clientName, serviceId: service.id, serviceName: service.name, startsAt: r.startsAt, status: r.status, priceCents, source: "PLANITY", externalId: r.externalId, importBatchId: store.batchId, importedAt: now, notes: r.notes, revenueEstimated: estimated },
          dedupKey,
        );
        knownDedupKeys.add(dedupKey);
        if (r.externalId) knownExternalIds.add(r.externalId);
        report.importedRows++;
        previewRow.outcome = estimated ? "Importé (prix catalogue)" : "Importé";

        if (res.revenue) await onRevenueCreated(res.revenue, estimated);
      }
      if (report.preview.length < 50) report.preview.push(previewRow);
    }
    report.skippedRows = report.errorRows;
    if (report.statusKeptManual > 0) report.warnings.push(`${report.statusKeptManual} rendez-vous ont un autre statut sur Planity, mais tu avais choisi le statut toi-même dans l'app : ton choix est conservé.`);
    if (report.estimatedRevenueCents > 0) report.warnings.push("Certaines lignes n'ont pas de prix : le prix catalogue a été utilisé et le revenu est marqué « estimé ».");

    await store.finish(report, extracted.errors);
    return report;
  };

  // Aperçu : simulation en lecture seule, hors transaction.
  if (input.dryRun) return run(prisma, new SimulationStore(userId));

  const job = await startSyncJob(userId, "PLANITY", "import");
  // Marge large : ~1 s par ligne, au moins 2 min, au plus 10 min (base distante type Neon).
  const timeout = Math.min(600_000, Math.max(120_000, extracted.records.length * 1_000));
  try {
    const report = await prisma.$transaction(
      async (tx) => {
        const store = await DbStore.open(userId, tx, { provider: "PLANITY", fileName: input.fileName, fileHash, fileSize: input.buffer.length, mimeType: input.mimeType, mapping: mapping as Record<string, unknown>, syncJobId: job.id });
        return run(tx, store);
      },
      { timeout, maxWait: 10_000 },
    );
    await audit(userId, "import.planity.completed", { entity: "ImportBatch", entityId: report.batchId ?? undefined, metadata: { imported: report.importedRows, duplicates: report.duplicateRows, errors: report.errorRows, cancellations: report.cancellationsApplied, completions: report.completionsApplied } });
    await finishSyncJob(job.id, report.errorRows > 0 ? "PARTIAL" : "COMPLETED", report.importedRows, report.errorRows, { batchId: report.batchId, duplicates: report.duplicateRows });
    return report;
  } catch (e) {
    logger.error("import.planity.failed", { error: e as Error });
    await finishSyncJob(job.id, "FAILED", 0, 1, { error: (e as Error).message });
    throw e;
  }
}
