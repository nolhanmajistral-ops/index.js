import { describe, expect, it } from "vitest";
import type { AppointmentStatus } from "@prisma/client";
import { cancellationRate, dedupeSameSlot, formatDuration, freeGaps, needsConfirmation, nextAppointment } from "@/domain/planning/agenda";

// 2026-12-11 : Lausanne est en UTC+1 (heure d'hiver). « 10:00 » local = 09:00Z.
const at = (hhmm: string) => new Date(`2026-12-11T${hhmm}:00+01:00`);
let seq = 0;
const appt = (time: string, status: AppointmentStatus, extra: { clientId?: string | null; durationMinutes?: number | null; manual?: boolean } = {}) => ({
  id: `a${++seq}`,
  clientId: extra.clientId === undefined ? `c${seq}` : extra.clientId,
  startsAt: at(time),
  status,
  statusSetManuallyAt: extra.manual ? at("23:00") : null,
  durationMinutes: extra.durationMinutes ?? null,
});

describe("Planning — doublons à l'affichage", () => {
  it("même client, même heure ⇒ une seule ligne ; garde le statut choisi à la main, sinon le plus « avancé »", () => {
    const a = appt("10:00", "BOOKED", { clientId: "karim" });
    const b = appt("10:00", "COMPLETED", { clientId: "karim" });
    const c = appt("11:00", "BOOKED", { clientId: "karim" }); // autre heure : gardé
    const d = appt("10:00", "BOOKED", { clientId: "luca" }); // autre client : gardé
    const r = dedupeSameSlot([a, b, c, d]);
    expect(r.items.map((x) => x.id)).toEqual([b.id, c.id, d.id]);
    expect(r.hidden).toBe(1);

    const manual = appt("12:00", "NO_SHOW", { clientId: "sami", manual: true });
    const auto = appt("12:00", "COMPLETED", { clientId: "sami" });
    expect(dedupeSameSlot([auto, manual]).items.map((x) => x.id)).toEqual([manual.id]);
  });

  it("ne regroupe jamais les rendez-vous sans client", () => {
    const r = dedupeSameSlot([appt("10:00", "BOOKED", { clientId: null }), appt("10:00", "BOOKED", { clientId: null })]);
    expect(r.items).toHaveLength(2);
    expect(r.hidden).toBe(0);
  });
});

describe("Planning — taux d'annulation", () => {
  it("annulés / tous les rendez-vous, doublons d'affichage exclus", () => {
    const rate = cancellationRate([
      appt("09:00", "COMPLETED"),
      appt("10:00", "CANCELLED", { clientId: "x" }),
      appt("10:00", "CANCELLED", { clientId: "x" }), // doublon : compté une fois
      appt("11:00", "NO_SHOW"),
      appt("12:00", "BOOKED"),
    ]);
    expect(rate).toEqual({ cancelled: 1, total: 4, rate: 0.25 });
  });
  it("aucun rendez-vous ⇒ taux inconnu", () => {
    expect(cancellationRate([]).rate).toBeNull();
  });
});

describe("Planning — à confirmer et prochain client", () => {
  it("à confirmer : réservé dont l'heure est passée, rien d'autre", () => {
    const now = at("14:00");
    expect(needsConfirmation(appt("13:30", "BOOKED"), now)).toBe(true);
    expect(needsConfirmation(appt("14:30", "BOOKED"), now)).toBe(false);
    expect(needsConfirmation(appt("13:00", "COMPLETED"), now)).toBe(false);
    expect(needsConfirmation(appt("13:00", "CANCELLED"), now)).toBe(false);
  });

  it("prochain client : premier réservé pas encore terminé", () => {
    const list = [appt("15:00", "BOOKED"), appt("13:40", "BOOKED", { durationMinutes: 45 }), appt("13:00", "COMPLETED")];
    expect(nextAppointment(list, at("14:00"))?.id).toBe(list[1]!.id); // 13:40 + 45 min : encore en cours
    expect(nextAppointment(list, at("14:30"))?.id).toBe(list[0]!.id);
    expect(nextAppointment(list, at("16:00"))).toBeNull();
  });
});

describe("Planning — créneaux libres", () => {
  it("trous d'au moins 30 min entre 08:00 et 20:00, durée de prestation ou 30 min, annulés ignorés", () => {
    const gaps = freeGaps([
      appt("09:00", "COMPLETED", { durationMinutes: 60 }),
      appt("10:00", "BOOKED"), // 30 min par défaut → libre à 10:30
      appt("10:50", "BOOKED"), // trou de 20 min : non affiché
      appt("13:00", "CANCELLED"), // ne bloque pas
      appt("19:30", "BOOKED", { durationMinutes: 60 }), // déborde après 20:00
    ]);
    expect(gaps).toEqual([
      { start: "08:00", end: "09:00", minutes: 60 },
      { start: "11:20", end: "19:30", minutes: 490 },
    ]);
  });

  it("journée en cours : ne compte que ce qui reste", () => {
    expect(freeGaps([appt("18:00", "BOOKED")], { fromMinute: 17 * 60 + 15 })).toEqual([
      { start: "17:15", end: "18:00", minutes: 45 },
      { start: "18:30", end: "20:00", minutes: 90 },
    ]);
    expect(freeGaps([], { fromMinute: 21 * 60 })).toEqual([]);
  });

  it("formate les durées", () => {
    expect(formatDuration(45)).toBe("45 min");
    expect(formatDuration(90)).toBe("1 h 30");
    expect(formatDuration(120)).toBe("2 h");
  });
});
