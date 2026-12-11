import { beforeEach, describe, expect, it } from "vitest";
import { createTestUser, prisma, resetDb } from "./helpers/db";
import { ensureInstagramStartingPoint } from "@/datahub/social/service";
import { addSocialSnapshot } from "@/repositories/social";
import { followerHistory, followersChange30d } from "@/domain/analytics/social";
import type { SocialMetricRow } from "@/domain/analytics/dataset";
import { DAY_MS } from "@/lib/dates";

const NOW = new Date("2027-02-01T12:00:00Z");
const row = (daysAgo: number, followers: number | null, platform: "INSTAGRAM" | "TIKTOK" = "INSTAGRAM"): SocialMetricRow => ({
  platform, capturedAt: new Date(NOW.getTime() - daysAgo * DAY_MS), followers, views: null, likes: null, comments: null, shares: null, source: "MANUAL",
});

describe("abonnés saisis à la main", () => {
  it("historique trié, sans valeur vide ni autre réseau", () => {
    const h = followerHistory([row(1, 700), row(10, 680), row(5, null), row(3, 50, "TIKTOK")], "INSTAGRAM", NOW);
    expect(h.map((p) => p.followers)).toEqual([680, 700]);
  });

  it("variation 30 jours avec un relevé assez ancien", () => {
    const c = followersChange30d([row(40, 600), row(31, 650), row(2, 720)], "INSTAGRAM", NOW);
    expect(c).toMatchObject({ delta: 70, fullWindow: true });
    expect(c!.rate).toBeCloseTo(70 / 650);
  });

  it("sans relevé de plus de 30 jours : compare au plus ancien et le signale", () => {
    const c = followersChange30d([row(10, 670), row(0, 690)], "INSTAGRAM", NOW);
    expect(c).toMatchObject({ delta: 20, fullWindow: false });
  });

  it("un seul relevé : pas de variation inventée", () => {
    expect(followersChange30d([row(1, 670)], "INSTAGRAM", NOW)).toBeNull();
  });
});

describe("point de départ Instagram (PostgreSQL)", () => {
  beforeEach(resetDb);

  it("670 abonnés au 10/12/2026 si aucun relevé, une seule fois", async () => {
    const u = await createTestUser();
    expect(await ensureInstagramStartingPoint(u.id)).toBe(true);
    const rows = await prisma.socialMetric.findMany({ where: { userId: u.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ platform: "INSTAGRAM", followers: 670, source: "MANUAL" });
    expect(rows[0]!.capturedAt.toISOString().slice(0, 10)).toBe("2026-12-10");
    expect(await ensureInstagramStartingPoint(u.id)).toBe(false);
    // Supprimé par l'utilisateur : pas recréé.
    await prisma.socialMetric.deleteMany({ where: { userId: u.id } });
    expect(await ensureInstagramStartingPoint(u.id)).toBe(false);
    expect(await prisma.socialMetric.count({ where: { userId: u.id } })).toBe(0);
  });

  it("ne touche à rien si un relevé Instagram existe déjà", async () => {
    const u = await createTestUser();
    await addSocialSnapshot(u.id, { platform: "INSTAGRAM", capturedAt: new Date("2026-12-01T10:00:00Z"), followers: 640 });
    expect(await ensureInstagramStartingPoint(u.id)).toBe(false);
    expect(await prisma.socialMetric.count({ where: { userId: u.id } })).toBe(1);
  });
});
