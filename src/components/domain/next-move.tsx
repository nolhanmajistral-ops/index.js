import type { ActionCandidate } from "@/domain/recommendations/types";
import { RecommendationButtons } from "./recommendation-buttons";

const CONFIDENCE = { HIGH: "haute", MEDIUM: "moyenne", LOW: "faible", UNKNOWN: "inconnue" } as Record<string, string>;

export interface HeroRing {
  /** 0 à 1. */
  progress: number;
  label: string;
  detail: string;
}

/** Anneau de progression animé (objectif principal). */
function Ring({ ring }: { ring: HeroRing }) {
  const r = 46;
  const full = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, ring.progress));
  return (
    <div className="relative h-[120px] w-[120px] shrink-0" role="img" aria-label={`${ring.label} : ${Math.round(p * 100)} %`}>
      <svg width="120" height="120" viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r={r} fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="10" />
        <circle
          cx="60" cy="60" r={r} fill="none" stroke="currentColor" strokeWidth="10" strokeLinecap="round"
          strokeDasharray={full} strokeDashoffset={full * (1 - p)} transform="rotate(-90 60 60)"
          className="ring-anim" style={{ ["--ring-full" as string]: `${full}`, animation: "ring-in 1.4s cubic-bezier(0.2,0.7,0.2,1) 0.3s backwards" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-semibold tabular-nums">{Math.round(p * 100)} %</span>
        <span className="text-[10px] opacity-75">{ring.label}</span>
      </div>
    </div>
  );
}

export function NextMoveCard({ move, recommendationId, status, ring }: { move: ActionCandidate | null; recommendationId?: string; status?: string; ring?: HeroRing | null }) {
  if (!move)
    return (
      <section className="hero fade-in">
        <div className="text-[11px] font-semibold uppercase tracking-[0.16em] opacity-80">Ton prochain move</div>
        <p className="mt-3 text-lg">Données insuffisantes pour proposer une action. Ajoute tes rendez-vous dans le Planning ou un contenu publié.</p>
      </section>
    );
  return (
    <section aria-labelledby="next-move" className="hero fade-in relative overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="next-move" className="text-[11px] font-semibold uppercase tracking-[0.16em] opacity-80">Ton prochain move</h2>
        <span className="rounded-full border border-current/25 px-2.5 py-0.5 text-[11px] font-medium opacity-90">Confiance {CONFIDENCE[move.confidence] ?? move.confidence}</span>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-6">
        <p className="min-w-[220px] flex-1 font-display text-[30px] leading-[1.08] md:text-[40px]">{move.action}</p>
        {ring ? <Ring ring={ring} /> : null}
      </div>
      {ring ? <p className="mt-2 text-xs opacity-80">{ring.detail}</p> : null}
      <dl className="mt-6 grid gap-5 text-sm md:grid-cols-3">
        <div>
          <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] opacity-70">Pourquoi</dt>
          <dd className="mt-1 opacity-90">{move.why}</dd>
        </div>
        <div>
          <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] opacity-70">Données utilisées</dt>
          <dd className="mt-1">
            <ul className="space-y-0.5 opacity-90">
              {Object.entries(move.dataUsed).map(([k, v]) => (
                <li key={k} className="flex justify-between gap-3">
                  <span className="opacity-75">{k.replace(/([A-Z])/g, " $1").toLowerCase()}</span>
                  <span className="tabular-nums">{v === null ? "—" : String(v)}</span>
                </li>
              ))}
            </ul>
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] opacity-70">Résultat attendu</dt>
          <dd className="mt-1 opacity-90">{move.expectedResult}</dd>
        </div>
      </dl>
      {recommendationId ? <RecommendationButtons id={recommendationId} status={status ?? "PROPOSED"} hero /> : null}
    </section>
  );
}
