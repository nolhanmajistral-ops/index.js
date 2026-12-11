import { requireOnboardedUser } from "@/lib/auth/session";
import { ensureInstagramStartingPoint, socialIntegrationStatus } from "@/datahub/social/service";
import { listSocialMetrics } from "@/repositories/social";
import { followerHistory, followersChange30d } from "@/domain/analytics/social";
import { PageHeader, Card, SectionTitle } from "@/components/ui/card";
import { Badge, DemoBadge } from "@/components/ui/badge";
import { Stat } from "@/components/ui/stat";
import { Chart } from "@/components/charts";
import { formatNumber } from "@/lib/money";
import { formatDateFr, formatDateTimeFr, localDateKey, shortDayLabel, toLocalInput } from "@/lib/dates";
import { SOURCE_LABEL } from "@/lib/labels";
import { SnapshotForm } from "../../social/snapshot-form";
import { QuickFollowersForm } from "../../social/quick-followers-form";
import { deleteSnapshotAction, disconnectAction, syncAction } from "../../social/actions";
import { ContentTabs } from "../tabs";

export const metadata = { title: "Réseaux" };

const MESSAGES: Record<string, string> = {
  config: "La connexion automatique n'est pas encore disponible. Saisis tes abonnés à la main en attendant.",
  oauth: "La connexion a été annulée ou n'a pas pu être vérifiée. Réessaie.",
  connect: "La connexion a échoué. Réessaie plus tard.",
  platform: "Réseau inconnu.",
};

const PLATFORMS = [
  { id: "INSTAGRAM", name: "Instagram", slug: "instagram" },
  { id: "TIKTOK", name: "TikTok", slug: "tiktok" },
] as const;

const signed = (n: number) => `${n > 0 ? "+" : ""}${formatNumber(n)}`;

export default async function ReseauxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireOnboardedUser();
  const sp = await searchParams;
  await ensureInstagramStartingPoint(user.id);
  const [integrations, metrics] = await Promise.all([socialIntegrationStatus(user.id), listSocialMetrics(user.id)]);
  const now = new Date();

  return (
    <div>
      <PageHeader title="Contenu" subtitle="Tes abonnés Instagram et TikTok, relevé après relevé." />
      <ContentTabs active="reseaux" />
      {sp.error ? <p role="alert" className="mb-4 rounded-lg bg-warn/10 px-3 py-2 text-sm text-warn">{MESSAGES[sp.error] ?? "Une erreur est survenue."}</p> : null}
      {sp.connected ? <p className="mb-4 rounded-lg bg-ok/10 px-3 py-2 text-sm text-ok">Compte connecté et chiffres mis à jour.</p> : null}

      <div className="grid gap-3 md:grid-cols-2">
        {PLATFORMS.map((p) => {
          const integration = integrations.find((i) => i.platform === p.id);
          const history = followerHistory(metrics, p.id, now);
          const latest = history.at(-1) ?? null;
          const change = followersChange30d(metrics, p.id, now);
          // Un point par jour (le dernier relevé de la journée) pour le graphique.
          const byDay = new Map<string, { label: string; value: number }>();
          for (const h of history) byDay.set(localDateKey(h.capturedAt), { label: shortDayLabel(h.capturedAt), value: h.followers });
          const points = [...byDay.values()].slice(-60);
          const connected = integration && integration.configured && integration.status !== "DISCONNECTED" && integration.status !== "CONFIGURATION_REQUIRED";
          return (
            <Card key={p.id} className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-xl">{p.name}{integration?.handle ? <span className="ml-2 text-sm text-mute">@{integration.handle}</span> : null}</span>
                {connected ? <Badge tone="ok">Connecté</Badge> : <Badge>Saisie manuelle</Badge>}
              </div>

              {latest ? (
                <div className="grid grid-cols-2 gap-4">
                  <Stat label="Abonnés" value={formatNumber(latest.followers)} hint={`relevé du ${formatDateFr(latest.capturedAt)}`} />
                  <Stat
                    label="Variation 30 jours"
                    value={change ? signed(change.delta) : "—"}
                    delta={change ? change.rate : undefined}
                    hint={change ? (change.fullWindow ? "sur 30 jours" : `depuis le ${formatDateFr(change.since)}`) : "dès le 2e relevé"}
                  />
                </div>
              ) : (
                <p className="text-sm text-mute">Aucun chiffre pour l&apos;instant. Saisis ton nombre d&apos;abonnés ci-dessous.</p>
              )}

              <QuickFollowersForm platform={p.id} name={p.name} last={latest?.followers ?? null} />

              {points.length >= 2 ? (
                <Chart kind="line" height={160} title="Évolution des abonnés" data={points} />
              ) : latest ? (
                <p className="text-xs text-mute">Le graphique d&apos;évolution apparaît dès le 2e relevé (un autre jour).</p>
              ) : null}

              {integration?.configured ? (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {integration.status === "DISCONNECTED" ? (
                    <a href={`/api/integrations/${p.slug}/connect`} className="btn-ghost">Connecter mon compte {p.name}</a>
                  ) : (
                    <>
                      <form action={syncAction.bind(null, p.id)}><button className="btn-ghost">Mettre à jour</button></form>
                      <form action={disconnectAction.bind(null, p.id)}><button className="btn-ghost">Déconnecter</button></form>
                    </>
                  )}
                  {integration.lastError ? <Badge tone="bad">Dernière mise à jour en échec</Badge> : null}
                </div>
              ) : (
                <p className="text-xs text-mute">La mise à jour automatique arrive bientôt (en attente de validation par {p.id === "INSTAGRAM" ? "Meta" : "TikTok"}). En attendant, la saisie manuelle suffit.</p>
              )}
            </Card>
          );
        })}
      </div>

      <details className="mt-6">
        <summary className="cursor-pointer select-none text-sm text-gold">Saisie détaillée (vues, likes, date précise…)</summary>
        <Card className="mt-3"><SnapshotForm now={toLocalInput(now)} /></Card>
      </details>

      <SectionTitle>Historique des relevés</SectionTitle>
      <Card>
        {metrics.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead className="text-left text-xs text-mute"><tr><th className="py-1 font-normal">Date</th><th className="font-normal">Réseau</th><th className="font-normal">Abonnés</th><th className="font-normal">Vues</th><th className="font-normal">Likes</th><th className="font-normal">Origine</th><th /></tr></thead>
              <tbody>
                {[...metrics].reverse().slice(0, 60).map((m) => (
                  <tr key={m.id} className="border-t border-line">
                    <td className="py-1.5 text-xs">{formatDateTimeFr(m.capturedAt)}</td><td>{m.platform === "INSTAGRAM" ? "Instagram" : "TikTok"}</td><td>{formatNumber(m.followers)}</td><td>{formatNumber(m.views)}</td><td>{formatNumber(m.likes)}</td>
                    <td>{m.source === "DEMO" ? <DemoBadge /> : <span className="text-xs text-mute">{m.source === "MANUAL" ? "Saisie" : SOURCE_LABEL[m.source]}</span>}</td>
                    <td className="text-right">{m.source === "MANUAL" ? <form action={deleteSnapshotAction.bind(null, m.id)}><button className="text-xs text-mute hover:text-bad" aria-label="Supprimer ce relevé">✕</button></form> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="text-sm text-mute">Aucun relevé pour l&apos;instant.</p>}
      </Card>
    </div>
  );
}
