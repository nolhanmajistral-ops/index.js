import type { Platform } from "@prisma/client";
import type { SocialMetricRow } from "./dataset";
import { DAY_MS, type Period } from "@/lib/dates";

/** Métriques sociales dérivées des SNAPSHOTS (jamais écrasés). */
export function latestSnapshot(rows: SocialMetricRow[], platform: Platform, before?: Date, field: "followers" | "views" = "followers"): SocialMetricRow | null {
  let best: SocialMetricRow | null = null;
  for (const r of rows) {
    if (r.platform !== platform || r[field] === null) continue;
    if (before && r.capturedAt.getTime() > before.getTime()) continue;
    if (!best || r.capturedAt > best.capturedAt) best = r;
  }
  return best;
}

export interface SocialSummary {
  platform: Platform;
  snapshots: number;
  latestFollowers: number | null;
  latestAt: Date | null;
  followersDelta7d: number | null;
  followersDelta30d: number | null;
  growth30d: number | null;
}

export function socialSummary(rows: SocialMetricRow[], platform: Platform, now: Date): SocialSummary {
  const mine = rows.filter((r) => r.platform === platform);
  const latest = latestSnapshot(mine, platform, now);
  const ref = (days: number) => latestSnapshot(mine, platform, new Date(now.getTime() - days * DAY_MS));
  const r7 = ref(7);
  const r30 = ref(30);
  const delta = (r: SocialMetricRow | null) => (latest?.followers != null && r?.followers != null && r !== latest ? latest.followers - r.followers : null);
  return {
    platform,
    snapshots: mine.length,
    latestFollowers: latest?.followers ?? null,
    latestAt: latest?.capturedAt ?? null,
    followersDelta7d: delta(r7),
    followersDelta30d: delta(r30),
    growth30d: latest?.followers != null && r30?.followers ? (latest.followers - r30.followers) / r30.followers : null,
  };
}

/** Série hebdomadaire : dernier snapshot connu à la fin de chaque semaine (null si aucun). */
export function weeklyFollowerSeries(rows: SocialMetricRow[], platform: Platform, weeks: Period[]) {
  return weeks.map((w) => ({ start: w.start, followers: latestSnapshot(rows, platform, new Date(w.end.getTime() - 1))?.followers ?? null }));
}

/** Vues gagnées sur une période = différence de compteurs cumulés (si snapshots disponibles). */
export function viewsGained(rows: SocialMetricRow[], platform: Platform, period: Period): number | null {
  const end = latestSnapshot(rows, platform, new Date(period.end.getTime() - 1), "views");
  const start = latestSnapshot(rows, platform, period.start, "views");
  if (!end || !start || end === start || end.views === null || start.views === null) return null;
  return Math.max(0, end.views - start.views);
}

export interface FollowerPoint { capturedAt: Date; followers: number }

/** Relevés d'abonnés d'une plateforme, du plus ancien au plus récent (sans valeur vide). */
export function followerHistory(rows: SocialMetricRow[], platform: Platform, now?: Date): FollowerPoint[] {
  return rows
    .filter((r) => r.platform === platform && r.followers !== null && (!now || r.capturedAt.getTime() <= now.getTime()))
    .map((r) => ({ capturedAt: r.capturedAt, followers: r.followers! }))
    .sort((a, b) => a.capturedAt.getTime() - b.capturedAt.getTime());
}

/**
 * Variation sur 30 jours : dernier relevé comparé au relevé d'il y a 30 jours.
 * S'il n'existe pas encore de relevé aussi ancien, on compare au plus ancien relevé disponible
 * (`fullWindow = false`, avec la date de départ) pour afficher une évolution honnête.
 */
export function followersChange30d(rows: SocialMetricRow[], platform: Platform, now: Date): { delta: number; rate: number | null; since: Date; fullWindow: boolean } | null {
  const history = followerHistory(rows, platform, now);
  const latest = history.at(-1);
  if (!latest || history.length < 2) return null;
  const cutoff = now.getTime() - 30 * DAY_MS;
  const before = history.filter((p) => p.capturedAt.getTime() <= cutoff).at(-1);
  const ref = before ?? history[0]!;
  if (ref === latest) return null;
  return { delta: latest.followers - ref.followers, rate: ref.followers ? (latest.followers - ref.followers) / ref.followers : null, since: ref.capturedAt, fullWindow: Boolean(before) };
}
