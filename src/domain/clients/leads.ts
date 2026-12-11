import type { LeadStatus } from "@prisma/client";
import { DAY_MS } from "@/lib/dates";

/**
 * DÉFINITIONS UNIQUES des prospects (leads), utilisées par Clients, Missions et le Coach IA.
 *  - Prospect ouvert : ni converti, ni perdu (Nouveau, Contacté, Réservé).
 *  - Prospect à relancer : encore « Nouveau » plus de 24 h après son arrivée (personne ne lui a répondu).
 */
export const OPEN_LEAD_STATUSES: readonly LeadStatus[] = ["NEW", "CONTACTED", "BOOKED"];
export const LEAD_FOLLOW_UP_AFTER_MS = DAY_MS;

export const isOpenLead = (l: { status: LeadStatus }) => OPEN_LEAD_STATUSES.includes(l.status);
export const leadNeedsFollowUp = (l: { status: LeadStatus; createdAt: Date }, now: Date) => l.status === "NEW" && now.getTime() - l.createdAt.getTime() > LEAD_FOLLOW_UP_AFTER_MS;

export interface LeadSummary {
  open: number;
  /** Prospects à relancer (Nouveau depuis plus de 24 h). */
  stale: number;
  month: number;
}

export function summarizeLeads(leads: { status: LeadStatus; createdAt: Date }[], now: Date, monthStart: Date): LeadSummary {
  return {
    open: leads.filter(isOpenLead).length,
    stale: leads.filter((l) => leadNeedsFollowUp(l, now)).length,
    month: leads.filter((l) => l.createdAt >= monthStart).length,
  };
}
