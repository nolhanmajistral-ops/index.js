import type { MissionStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

export function listMissionsForDate(userId: string, date: Date) {
  return prisma.dailyMission.findMany({ where: { userId, date }, orderBy: { rank: "asc" } });
}

export function listRecentMissions(userId: string, since: Date) {
  return prisma.dailyMission.findMany({ where: { userId, date: { gte: since } }, orderBy: [{ date: "desc" }, { rank: "asc" }], take: 200 });
}

export interface MissionDraft {
  code: string;
  title: string;
  why: string;
  action: string;
  priority: number;
  expectedResult: string;
  dataUsed: Record<string, unknown>;
  recommendationId?: string | null;
}

/** Crée les missions du jour (idempotent : une mission par code et par jour). */
export async function createMissions(userId: string, date: Date, drafts: MissionDraft[], source: "MANUAL" | "DEMO" = "MANUAL") {
  await prisma.dailyMission.createMany({
    data: drafts.map((d, i) => ({
      userId,
      date,
      rank: i + 1,
      code: d.code,
      title: d.title,
      why: d.why,
      action: d.action,
      priority: d.priority,
      expectedResult: d.expectedResult,
      dataUsed: d.dataUsed as Prisma.InputJsonValue,
      recommendationId: d.recommendationId ?? null,
      source,
    })),
    skipDuplicates: true,
  });
  return listMissionsForDate(userId, date);
}

/**
 * Recalcule les missions du jour sur les données du moment (ex. après un import Planity dans la journée).
 * - Missions déjà traitées (faites, en partie, ignorées) et missions DEMO : conservées telles quelles.
 * - Missions encore à faire : mises à jour avec les chiffres du jour, ou retirées si elles ne s'appliquent plus.
 * - Nouvelles missions ajoutées jusqu'à `max` au total.
 */
export async function syncMissionsForDate(userId: string, date: Date, drafts: MissionDraft[], max: number) {
  const existing = await listMissionsForDate(userId, date);
  const kept = existing.filter((m) => m.status !== "PENDING" || m.source === "DEMO");
  const keptCodes = new Set(kept.map((m) => m.code));
  const fresh = drafts.filter((d) => !keptCodes.has(d.code)).slice(0, Math.max(0, max - kept.length));
  const freshCodes = new Set(fresh.map((d) => d.code));
  const obsolete = existing.filter((m) => m.status === "PENDING" && m.source !== "DEMO" && !freshCodes.has(m.code));
  await prisma.$transaction(async (tx) => {
    if (obsolete.length) await tx.dailyMission.deleteMany({ where: { userId, id: { in: obsolete.map((m) => m.id) } } });
    for (const [i, d] of fresh.entries()) {
      const data = { rank: i + 1, title: d.title, why: d.why, action: d.action, priority: d.priority, expectedResult: d.expectedResult, dataUsed: d.dataUsed as Prisma.InputJsonValue, recommendationId: d.recommendationId ?? null };
      await tx.dailyMission.upsert({ where: { userId_date_code: { userId, date, code: d.code } }, update: data, create: { userId, date, code: d.code, source: "MANUAL", ...data } });
    }
    for (const [i, m] of kept.entries()) if (m.rank !== fresh.length + i + 1) await tx.dailyMission.update({ where: { id: m.id }, data: { rank: fresh.length + i + 1 } });
  });
  return listMissionsForDate(userId, date);
}

export async function updateMissionStatus(userId: string, id: string, status: MissionStatus, resultNote?: string | null) {
  const r = await prisma.dailyMission.updateMany({
    where: { id, userId },
    data: { status, resultNote: resultNote ?? null, completedAt: status === "PENDING" ? null : new Date() },
  });
  return r.count === 1 ? prisma.dailyMission.findFirst({ where: { id, userId } }) : null;
}
