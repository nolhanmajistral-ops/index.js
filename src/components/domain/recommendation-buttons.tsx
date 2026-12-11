"use client";

import { useTransition } from "react";
import clsx from "clsx";
import { recommendationAction } from "@/app/(app)/ai/actions";

const HERO_PRIMARY = "btn bg-[var(--hero-text)] font-semibold text-[var(--hero-btn-text)] hover:opacity-90";
const HERO_GHOST = "btn border border-[color-mix(in_oklab,var(--hero-text)_40%,transparent)] text-[var(--hero-text)] hover:bg-[color-mix(in_oklab,var(--hero-text)_10%,transparent)]";

export function RecommendationButtons({ id, status, hero = false }: { id: string; status: string; hero?: boolean }) {
  const [pending, start] = useTransition();
  if (status !== "PROPOSED") return <p className={clsx("mt-6 text-xs", hero ? "opacity-80" : "text-mute")}>Statut : {status === "DONE" ? "Done" : status === "PARTIAL" ? "Partially done" : "Skipped"} — le résultat sera évalué automatiquement.</p>;
  const act = (s: "DONE" | "PARTIAL" | "SKIPPED") => start(() => void recommendationAction(id, s));
  return (
    <div className="mt-6 flex flex-wrap gap-2">
      <button disabled={pending} onClick={() => act("DONE")} className={hero ? HERO_PRIMARY : "btn-primary"}>Fait</button>
      <button disabled={pending} onClick={() => act("PARTIAL")} className={hero ? HERO_GHOST : "btn-ghost"}>Partiellement</button>
      <button disabled={pending} onClick={() => act("SKIPPED")} className={hero ? HERO_GHOST : "btn-ghost"}>Passer</button>
    </div>
  );
}
