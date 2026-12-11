import Link from "next/link";
import type { AcquisitionChannel } from "@prisma/client";
import { requireOnboardedUser } from "@/lib/auth/session";
import { listClientRows, visitStatsFor, clientContacts } from "@/repositories/clients";
import { byLastVisitDesc, clientVisitSummaries } from "@/domain/clients/metrics";
import { relanceMessage, whatsAppLink } from "@/domain/clients/relance";
import { isOpenLead, leadNeedsFollowUp } from "@/domain/clients/leads";
import { listLeads } from "@/repositories/leads";
import { listContentOptions } from "@/repositories/contents";
import { countPendingReviews } from "@/repositories/match-reviews";
import { getAnalytics } from "@/domain/analytics/service";
import { PageHeader, Card, SectionTitle } from "@/components/ui/card";
import { Badge, DemoBadge } from "@/components/ui/badge";
import { Stat } from "@/components/ui/stat";
import { EmptyState } from "@/components/ui/empty";
import { CHANNEL_LABEL } from "@/lib/labels";
import { acquisitionChannels } from "@/lib/validation/schemas";
import { formatCHF, formatNumber, formatPercent } from "@/lib/money";
import { formatDateFr, formatMonthYear } from "@/lib/dates";
import { LeadForm } from "./lead-form";
import { CopyButton } from "./copy-button";
import { leadStatusAction } from "./actions";

export const metadata = { title: "Clients" };

export default async function ClientsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireOnboardedUser();
  const sp = await searchParams;
  const channel = acquisitionChannels.includes(sp.channel as AcquisitionChannel) ? (sp.channel as AcquisitionChannel) : undefined;
  const page = Math.max(1, Number(sp.page) || 1);
  const cat = (["nouveaux", "reguliers", "a-relancer"] as const).find((c) => c === sp.cat) ?? "tous";
  const PAGE_SIZE = 25;
  const [rows, reviews, { snapshot: s, ds }, leads, contents] = await Promise.all([listClientRows(user.id, { q: sp.q?.slice(0, 100), channel }), countPendingReviews(user.id), getAnalytics(user.id), listLeads(user.id), listContentOptions(user.id)]);
  // Catégories sur tout l'historique (mêmes données et même règle « À relancer » que le reste de l'app).
  const summaries = clientVisitSummaries(ds.appointments, s.now);
  const all = rows.map((c) => ({ ...c, name: c.displayName, v: summaries.get(c.id) ?? null, lastVisit: summaries.get(c.id)?.lastVisit ?? null })).sort(byLastVisitDesc);
  const groups = {
    tous: all,
    nouveaux: all.filter((c) => c.v?.category === "NEW"),
    reguliers: all.filter((c) => c.v?.category === "REGULAR"),
    "a-relancer": all.filter((c) => c.v?.toRelance),
  };
  const filtered = groups[cat];
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const stats = await visitStatsFor(user.id, pageItems.map((c) => c.id));
  const overdueContacts = new Map((await clientContacts(user.id, s.clients.overdue.slice(0, 10).map((o) => o.clientId))).map((c) => [c.id, c]));
  const now = s.now;
  const openLeads = leads.filter(isOpenLead);
  const qs = (extra: Record<string, string | undefined>) => new URLSearchParams(Object.entries({ ...sp, ...extra }).filter(([, v]) => v) as [string, string][]).toString();

  return (
    <div>
      <PageHeader title="Clients" subtitle="Nouveaux, réguliers, à relancer, et d'où viennent tes clients." action={<><Link href="/clients/review" className="btn-ghost">À vérifier {reviews ? <Badge tone="warn">{reviews}</Badge> : null}</Link><Link href="/clients/new" className="btn-primary">Ajouter un client</Link></>} />
      <Card className="mb-3">
        <Stat
          label="Taux de retour"
          value={formatPercent(s.clients.allTime.recurrenceRate)}
          hint={`${s.clients.allTime.recurringClients} client(s) revenu(s) une 2e fois sur ${s.clients.allTime.clientsWithVisit} venu(s) une 1re fois${s.clients.allTime.since ? `, depuis ${formatMonthYear(s.clients.allTime.since)}` : ""}${s.clients.allTime.avgFrequencyDays === null ? "" : ` · retour moyen tous les ${Math.round(s.clients.allTime.avgFrequencyDays)} j`}`}
        />
      </Card>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card><Stat label="Nouveaux" value={formatNumber(groups.nouveaux.length)} hint="1 visite" /></Card>
        <Card><Stat label="Réguliers" value={formatNumber(groups.reguliers.length)} hint="2 visites et plus" /></Card>
        <Card><Stat label="À relancer" value={formatNumber(groups["a-relancer"].length)} hint="réguliers absents depuis 5 sem." /></Card>
        <Card><Stat label="CA / client (mois)" value={formatCHF(s.clients.month.revenuePerClientCents)} hint={`${s.clients.month.clientsServed} client(s) servi(s)`} /></Card>
      </div>

      {s.clients.overdue.length ? (
        <>
          <SectionTitle>À relancer ({s.clients.overdue.length})</SectionTitle>
          <Card>
            <p className="mb-2 text-xs text-mute">Clients venus au moins 2 fois et pas revenus depuis 5 semaines ou plus (sans rendez-vous réservé). Le bouton ouvre WhatsApp avec un message prêt : relis-le, puis envoie-le toi-même.</p>
            <ul className="divide-y divide-line text-sm">
              {s.clients.overdue.slice(0, 10).map((o) => {
                const contact = overdueContacts.get(o.clientId);
                const message = contact ? relanceMessage(contact, o.daysSince) : "";
                const wa = contact ? whatsAppLink(contact.phone, message) : null;
                return (
                  <li key={o.clientId} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <Link href={`/clients/${o.clientId}`} className="font-medium">{contact?.displayName ?? "Client"}</Link>
                      <div className="text-xs text-mute">{o.daysSince} j sans visite · {o.visits} visites · habituellement tous les {o.usualInterval} j</div>
                    </div>
                    {wa ? (
                      <a href={wa} target="_blank" rel="noopener noreferrer" className="btn-primary px-3 py-1.5 text-xs">Relancer sur WhatsApp</a>
                    ) : message ? (
                      <CopyButton text={message} />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </Card>
        </>
      ) : null}

      <SectionTitle>Clients</SectionTitle>
      <nav aria-label="Catégories de clients" className="mb-3 flex flex-wrap gap-2">
        {([["tous", "Tous"], ["nouveaux", "Nouveaux"], ["reguliers", "Réguliers"], ["a-relancer", "À relancer"]] as const).map(([k, label]) => (
          <Link
            key={k}
            href={`/clients?${qs({ cat: k === "tous" ? undefined : k, page: undefined })}`}
            aria-current={cat === k ? "page" : undefined}
            className={cat === k ? "rounded-full bg-bone px-3 py-1.5 text-xs font-medium text-ink" : "rounded-full border border-line-2 px-3 py-1.5 text-xs text-soft hover:text-bone"}
          >
            {label} ({groups[k].length})
          </Link>
        ))}
      </nav>
      <form className="card mb-3 grid gap-2 sm:grid-cols-[1fr_200px_auto]" role="search">
        {cat !== "tous" ? <input type="hidden" name="cat" value={cat} /> : null}
        <input name="q" defaultValue={sp.q} className="input" placeholder="Nom, email ou téléphone exact…" aria-label="Recherche client" />
        <select name="channel" defaultValue={channel ?? ""} className="input" aria-label="Source"><option value="">Toutes sources</option>{acquisitionChannels.map((c) => <option key={c} value={c}>{CHANNEL_LABEL[c]}</option>)}</select>
        <button className="btn-ghost">Rechercher</button>
      </form>
      {pageItems.length === 0 ? (
        cat === "tous" ? <EmptyState title="Aucun client" href="/clients/new" cta="Ajouter un client" /> : <Card><p className="text-sm text-mute">Aucun client dans cette catégorie.</p></Card>
      ) : (
        <Card className="p-0 md:p-0">
          <ul className="divide-y divide-line">
            {pageItems.map((c) => {
              const st = stats.get(c.id);
              const v = c.v;
              return (
                <li key={c.id}>
                  <Link href={`/clients/${c.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-ink-3/40">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 font-medium">{c.displayName}{c.source === "DEMO" ? <DemoBadge /> : null}</div>
                      <div className="text-xs text-mute">
                        {CHANNEL_LABEL[c.acquisitionChannel]} ·{" "}
                        {!v ? "aucune visite" : v.category === "NEW" ? `1er passage le ${formatDateFr(v.firstVisit!)}` : `${v.visits} visites · dernière le ${formatDateFr(v.lastVisit!)}`}
                        {v?.toRelance ? ` · ${v.daysSince} j sans visite` : ""}
                      </div>
                    </div>
                    {v?.toRelance ? <Badge tone="warn">À relancer</Badge> : null}
                    {v?.category === "REGULAR" ? <Badge tone="gold">Régulier</Badge> : v?.category === "NEW" ? <Badge>Nouveau</Badge> : null}
                    <span className="w-24 text-right text-sm tabular-nums text-soft">{formatCHF(st?.revenueCents ?? 0)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="flex justify-between px-4 py-3 text-sm">
            {page > 1 ? <Link className="text-gold" href={`/clients?${qs({ page: String(page - 1) })}`}>← Précédent</Link> : <span />}
            <span className="text-mute">{filtered.length} client{filtered.length > 1 ? "s" : ""} · tri : dernière visite</span>
            {page * PAGE_SIZE < filtered.length ? <Link className="text-gold" href={`/clients?${qs({ page: String(page + 1) })}`}>Suivant →</Link> : <span />}
          </div>
        </Card>
      )}

      <SectionTitle>Prospects ouverts ({s.leads.open}){s.leads.stale ? ` · ${s.leads.stale} à relancer` : ""}</SectionTitle>
      <Card className="space-y-4">
        <LeadForm contents={contents} />
        {openLeads.length ? (
          <ul className="divide-y divide-line text-sm">
            {openLeads.slice(0, 20).map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>{l.name ?? "Prospect"} <span className="text-xs text-mute">· {CHANNEL_LABEL[l.channel]}{l.content ? ` · ${l.content.title}` : ""} · {formatDateFr(l.createdAt)}</span> {l.source === "DEMO" ? <DemoBadge /> : null}</span>
                <span className="flex gap-1">
                  {leadNeedsFollowUp(l, now) ? <Badge tone="warn">À relancer</Badge> : null}
                  <Badge>{{ NEW: "Nouveau", CONTACTED: "Contacté", BOOKED: "Réservé" }[l.status as "NEW"]}</Badge>
                  {(["CONTACTED", "BOOKED", "CONVERTED", "LOST"] as const).map((st) => (
                    <form key={st} action={leadStatusAction.bind(null, l.id, st)}><button className="rounded-lg px-2 py-0.5 text-xs text-mute hover:text-bone">{{ CONTACTED: "Contacté", BOOKED: "Réservé", CONVERTED: "Converti", LOST: "Perdu" }[st]}</button></form>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-mute">Aucun prospect ouvert.</p>
        )}
      </Card>
    </div>
  );
}
