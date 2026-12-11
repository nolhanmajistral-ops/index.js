"use client";

import { useState, useTransition } from "react";
import clsx from "clsx";
import { deleteAppointmentAction, statusAction } from "./actions";

const BUTTONS = [
  { s: "COMPLETED", label: "✓", title: "Réalisé" },
  { s: "CANCELLED", label: "Annulé", title: "Annulé" },
  { s: "NO_SHOW", label: "Absent", title: "Absent" },
] as const;

export function AppointmentActions({ id, status }: { id: string; status: string }) {
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState(false);
  return (
    <div
      className="mt-1.5 flex flex-wrap gap-1"
      onKeyDown={(e) => {
        if (confirming && e.key === "Escape") setConfirming(false);
      }}
    >
      {BUTTONS.map((b) => (
        <button
          key={b.s}
          title={b.title}
          aria-label={b.title}
          disabled={pending}
          onClick={() => start(() => statusAction(id, status === b.s ? "BOOKED" : b.s))}
          className={clsx("rounded-md border px-1.5 py-0.5 text-[10px] transition", status === b.s ? "border-gold/60 bg-gold-soft text-bone" : "border-line-2 text-mute hover:text-bone")}
        >
          {b.label}
        </button>
      ))}
      {confirming ? (
        <span role="group" aria-label="Confirmer la suppression" className="flex items-center gap-1 text-[10px]">
          <span className="text-bone">Supprimer ?</span>
          <button
            disabled={pending}
            onClick={() => start(() => deleteAppointmentAction(id))}
            className="rounded-md border border-bad/60 px-1.5 py-0.5 text-bad transition hover:bg-bad/10"
          >
            Oui
          </button>
          <button
            autoFocus
            disabled={pending}
            onClick={() => setConfirming(false)}
            className="rounded-md border border-line-2 px-1.5 py-0.5 text-mute transition hover:text-bone"
          >
            Non
          </button>
        </span>
      ) : (
        <button
          title="Supprimer"
          aria-label="Supprimer"
          disabled={pending}
          onClick={() => setConfirming(true)}
          className="rounded-md px-1.5 py-0.5 text-[10px] text-mute hover:text-bad"
        >
          ✕
        </button>
      )}
    </div>
  );
}
