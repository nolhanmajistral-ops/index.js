import { requireOnboardedUser } from "@/lib/auth/session";
import { aiStatus } from "@/ai/providers";
import { SUGGESTED_QUESTIONS } from "@/ai/coach/deterministic";
import { listExperiments, listMemories, listRecommendations } from "@/repositories/ai";
import { PageHeader, Card, SectionTitle } from "@/components/ui/card";
import { Badge, ConfidenceBadge } from "@/components/ui/badge";
import { formatDateFr, localDateKey } from "@/lib/dates";
import { EXPERIMENT_STATUS_LABEL, MEMORY_KIND_LABEL, RECOMMENDATION_STATUS_LABEL, humanizeMemory } from "@/lib/labels";
import { getNextMove } from "@/ai/recommendations/service";
import { CoachChat } from "./coach-chat";
import Link from "next/link";
import { CompleteExperimentForm, ExperimentForm, LearningButton, PreferenceForm } from "./forms";
import { abandonExperimentAction, deleteMemoryAction } from "./actions";

export const metadata = { title: "Coach IA" };

const OUTCOME: Record<string, { label: string; tone: "ok" | "neutral" | "bad" | "warn" }> = { POSITIVE: { label: "Positif", tone: "ok" }, NEUTRAL: { label: "Neutre", tone: "neutral" }, NEGATIVE: { label: "Négatif", tone: "bad" }, INCONCLUSIVE: { label: "Non concluant", tone: "warn" } };

export default async function AiPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const user = await requireOnboardedUser();
  const q = (await searchParams).q;
  const initialQuestion = typeof q === "string" && q.trim().length >= 2 ? q.trim().slice(0, 300) : undefined;
  // Recommandations recalculées sur les données du jour (mêmes règles que « Ton prochain move » et les Missions).
  const [{ nba }, recs, experiments, memories] = await Promise.all([getNextMove(user.id), listRecommendations(user.id, 60), listExperiments(user.id), listMemories(user.id, undefined, 40)]);
  const status = aiStatus();
  const today = nba.candidates.slice(0, 5);
  const todayRules = new Set(today.map((c) => c.ruleCode));
  // Historique : seulement les recommandations sur lesquelles tu as agi (les propositions d'anciens jours sont périmées),
  // une seule ligne par recommandation (la plus récente), sans celles déjà proposées aujourd'hui.
  const seen = new Set<string>();
  const history = recs.filter((r) => {
    if (r.status === "PROPOSED" || todayRules.has(r.ruleCode) || seen.has(r.ruleCode)) return false;
    seen.add(r.ruleCode);
    return true;
  }).slice(0, 10);
  return (
    <div>
      <PageHeader title="Coach IA" subtitle="Ton expert barber : tes chiffres NOLHAN OS + ce qui marche en ce moment dans la niche. Jamais de chiffre inventé." action={<Badge tone={status.configured ? "ok" : "warn"}>{status.label}</Badge>} />
      <Card><CoachChat suggestions={SUGGESTED_QUESTIONS} llm={status.configured} initialQuestion={initialQuestion} /></Card>

      <SectionTitle>Créer du contenu</SectionTitle>
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-soft">Scripts de Reels, légendes, stories, plan de la semaine, messages et audit de tes contenus : tout est dans le Studio.</p>
        <Link href="/contents/studio" className="btn-primary">Ouvrir le Studio</Link>
      </Card>

      <SectionTitle action={<LearningButton />}>Recommandations du jour</SectionTitle>
      <Card>
        {today.length ? (
          <ol className="divide-y divide-line text-sm">
            {today.map((c, i) => (
              <li key={c.ruleCode} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{i + 1}. {c.title}</span>
                  <ConfidenceBadge level={c.confidence} />
                </div>
                <p className="mt-1 text-soft">{c.action}</p>
                <p className="mt-1 text-xs text-mute">{c.why}</p>
              </li>
            ))}
          </ol>
        ) : <p className="text-sm text-mute">Rien d&apos;urgent dans tes données aujourd&apos;hui.</p>}
        <p className="mt-3 text-xs text-mute">Recalculées à chaque visite sur tes données du jour : ce sont les mêmes que sur Aujourd&apos;hui et dans les Missions.</p>
      </Card>

      <SectionTitle>Historique & apprentissage</SectionTitle>
      <Card>
        {history.length ? (
          <ul className="divide-y divide-line text-sm">
            {history.map((r) => (
              <li key={r.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{r.action}</span>
                  <span className="flex flex-wrap gap-1">
                    <Badge>{RECOMMENDATION_STATUS_LABEL[r.status] ?? r.status}</Badge>
                    {r.outcome ? <Badge tone={OUTCOME[r.outcome]?.tone}>{OUTCOME[r.outcome]?.label}</Badge> : null}
                  </span>
                </div>
                <div className="mt-1 text-xs text-mute">{formatDateFr(r.createdAt)}{r.evaluatedAt && r.evaluationNote ? ` · ${r.evaluationNote}` : r.status === "DONE" || r.status === "PARTIAL" ? ` · évaluation prévue le ${formatDateFr(r.evaluateAfter)}` : ""}</div>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-mute">Aucune recommandation suivie pour l&apos;instant : marque « Fait » ou « Ignorer » sur Aujourd&apos;hui ou dans les Missions.</p>}
        <p className="mt-3 text-xs text-mute">Boucle : Observation → Recommandation → Action → Résultat → Évaluation → Mémoire → Recommandation future. L&apos;évaluation compare la métrique visée avant/après : c&apos;est une corrélation, pas une preuve de causalité.</p>
      </Card>

      <SectionTitle>Expériences</SectionTitle>
      <div className="grid gap-3 md:grid-cols-[1fr_1fr]">
        <Card><ExperimentForm today={localDateKey(new Date())} /></Card>
        <Card>
          {experiments.length ? (
            <ul className="space-y-4 text-sm">
              {experiments.map((e) => (
                <li key={e.id} className="border-b border-line pb-3 last:border-0">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{e.hypothesis}</span>{e.source === "DEMO" ? <Badge tone="warn">DEMO</Badge> : null}<Badge>{EXPERIMENT_STATUS_LABEL[e.status] ?? e.status}</Badge>{e.outcome ? <Badge tone={OUTCOME[e.outcome]?.tone}>{OUTCOME[e.outcome]?.label}</Badge> : null}</div>
                  <div className="mt-1 text-xs text-mute">{e.action} · {e.durationDays} j dès le {formatDateFr(e.startDate)} · attendu : {e.expectedResult}</div>
                  {e.conclusion ? <div className="mt-1 text-xs text-soft">Conclusion : {e.conclusion}</div> : null}
                  {e.status === "RUNNING" || e.status === "PLANNED" ? (
                    <>
                      <CompleteExperimentForm id={e.id} />
                      <form action={abandonExperimentAction.bind(null, e.id)}><button className="mt-1 text-xs text-mute hover:text-bad">Abandonner</button></form>
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-mute">Aucune expérience.</p>}
        </Card>
      </div>

      <SectionTitle>Mémoire</SectionTitle>
      <Card className="space-y-4">
        <PreferenceForm />
        <ul className="divide-y divide-line text-sm">
          {memories.map((m) => (
            <li key={m.id} className="flex items-start justify-between gap-3 py-2">
              <span><Badge>{MEMORY_KIND_LABEL[m.kind] ?? m.kind}</Badge> <span className="text-soft">{humanizeMemory(m.content)}</span></span>
              <form action={deleteMemoryAction.bind(null, m.id)}><button className="text-xs text-mute hover:text-bad" aria-label="Oublier">✕</button></form>
            </li>
          ))}
          {memories.length === 0 ? <li className="py-2 text-mute">Mémoire vide.</li> : null}
        </ul>
      </Card>
    </div>
  );
}
