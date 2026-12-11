import type { AppointmentStatus } from "@prisma/client";
import { DEFAULT_TZ } from "@/lib/dates";

/**
 * Calculs d'affichage du planning (fonctions pures, sans base de données) :
 * doublons à l'affichage, rendez-vous à confirmer, prochain client, créneaux libres, taux d'annulation.
 */

export interface AgendaAppointment {
  id: string;
  clientId: string | null;
  startsAt: Date;
  status: AppointmentStatus;
  statusSetManuallyAt?: Date | null;
}

/** Plage de la journée utilisée pour les créneaux libres (la même que le formulaire du Planning). */
export const DAY_OPEN_MIN = 8 * 60;
export const DAY_CLOSE_MIN = 20 * 60;
/** Durée retenue quand la prestation n'a pas de durée renseignée. */
export const DEFAULT_DURATION_MIN = 30;
/** Plus petit trou affiché comme « libre ». */
export const MIN_GAP_MIN = 30;

const minuteOf = (d: Date) => Math.floor(d.getTime() / 60_000);

/** Ordre de préférence quand deux rendez-vous du même client tombent à la même minute. */
const STATUS_RANK: Record<AppointmentStatus, number> = { COMPLETED: 0, BOOKED: 1, NO_SHOW: 2, CANCELLED: 3 };

function better<T extends AgendaAppointment>(a: T, b: T): T {
  const ma = a.statusSetManuallyAt ? 0 : 1;
  const mb = b.statusSetManuallyAt ? 0 : 1;
  if (ma !== mb) return ma < mb ? a : b; // ton statut choisi à la main d'abord
  return STATUS_RANK[a.status] <= STATUS_RANK[b.status] ? a : b;
}

/**
 * Doublons à l'affichage : même client à la même minute ⇒ une seule ligne (celle dont le statut a été choisi
 * à la main, sinon réalisé > réservé > absent > annulé). Rien n'est supprimé en base. L'ordre d'entrée est conservé.
 * Les rendez-vous sans client ne sont jamais regroupés.
 */
export function dedupeSameSlot<T extends AgendaAppointment>(appts: T[]): { items: T[]; hidden: number } {
  const kept = new Map<string, T>();
  for (const a of appts) {
    if (!a.clientId) continue;
    const key = `${a.clientId}|${minuteOf(a.startsAt)}`;
    const cur = kept.get(key);
    kept.set(key, cur ? better(cur, a) : a);
  }
  const winners = new Set([...kept.values()].map((a) => a.id));
  const items = appts.filter((a) => !a.clientId || winners.has(a.id));
  return { items, hidden: appts.length - items.length };
}

/** À confirmer : réservés dont l'heure est passée. Rien n'est décidé automatiquement tant que tu n'as pas répondu. */
export function needsConfirmation(a: AgendaAppointment, now: Date): boolean {
  return a.status === "BOOKED" && a.startsAt.getTime() <= now.getTime();
}

export interface CancellationRate {
  cancelled: number;
  total: number;
  rate: number | null; // null si aucun rendez-vous
}

/** Taux d'annulation = annulés / tous les rendez-vous de la période (tous statuts, doublons d'affichage exclus). */
export function cancellationRate(appts: AgendaAppointment[]): CancellationRate {
  const { items } = dedupeSameSlot(appts);
  const cancelled = items.filter((a) => a.status === "CANCELLED").length;
  return { cancelled, total: items.length, rate: items.length ? cancelled / items.length : null };
}

const durationOf = (a: { durationMinutes?: number | null }) => (a.durationMinutes && a.durationMinutes > 0 ? a.durationMinutes : DEFAULT_DURATION_MIN);

/** Prochain client : premier réservé de la liste qui n'est pas encore terminé (début + durée > maintenant). */
export function nextAppointment<T extends AgendaAppointment & { durationMinutes?: number | null }>(appts: T[], now: Date): T | null {
  const t = now.getTime();
  return [...appts].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()).find((a) => a.status === "BOOKED" && a.startsAt.getTime() + durationOf(a) * 60_000 > t) ?? null;
}

/** Minute de la journée (heure de Lausanne). */
export function localMinuteOfDay(d: Date, tz = DEFAULT_TZ): number {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const [h, m] = f.format(d).split(":").map(Number) as [number, number];
  return h * 60 + m;
}

export const formatMinuteOfDay = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

export interface FreeGap {
  start: string; // "HH:MM"
  end: string;
  minutes: number;
}

/**
 * Créneaux libres d'une journée entre DAY_OPEN_MIN et DAY_CLOSE_MIN (heure de Lausanne).
 * Occupent un créneau : les rendez-vous réservés, réalisés et absents (pas les annulés), sur la durée de leur prestation.
 * `fromMinute` : ne compte que ce qui reste (ex. maintenant, pour la journée en cours).
 */
export function freeGaps(appts: (AgendaAppointment & { durationMinutes?: number | null })[], opts: { fromMinute?: number; tz?: string } = {}): FreeGap[] {
  const tz = opts.tz ?? DEFAULT_TZ;
  const busy = appts
    .filter((a) => a.status !== "CANCELLED")
    .map((a) => {
      const s = localMinuteOfDay(a.startsAt, tz);
      return [s, s + durationOf(a)] as const;
    })
    .sort((x, y) => x[0] - y[0]);
  const gaps: FreeGap[] = [];
  let cursor = Math.max(DAY_OPEN_MIN, opts.fromMinute ?? DAY_OPEN_MIN);
  const push = (from: number, to: number) => {
    const end = Math.min(to, DAY_CLOSE_MIN);
    if (end - from >= MIN_GAP_MIN) gaps.push({ start: formatMinuteOfDay(from), end: formatMinuteOfDay(end), minutes: end - from });
  };
  for (const [s, e] of busy) {
    if (s > cursor) push(cursor, s);
    cursor = Math.max(cursor, e);
    if (cursor >= DAY_CLOSE_MIN) break;
  }
  if (cursor < DAY_CLOSE_MIN) push(cursor, DAY_CLOSE_MIN);
  return gaps;
}

/** « 1 h 30 », « 45 min ». */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}
