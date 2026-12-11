import { requireOnboardedUser } from "@/lib/auth/session";
import { aiStatus } from "@/ai/providers";
import { getStudioMode, type StudioModeId } from "@/ai/studio/modes";
import { PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StudioClient } from "../../studio/studio-client";
import { ContentTabs } from "../tabs";

export const metadata = { title: "Studio IA" };

export default async function ContentStudioPage({ searchParams }: { searchParams: Promise<{ mode?: string | string[] }> }) {
  await requireOnboardedUser();
  const m = (await searchParams).mode;
  const initialMode = typeof m === "string" && getStudioMode(m) ? (m as StudioModeId) : undefined;
  const status = aiStatus();
  return (
    <div>
      <PageHeader
        title="Contenu"
        subtitle="Studio IA : scripts, légendes, stories, messages, écrits avec ta voix et tes chiffres, prêts à poster."
        action={<Badge tone={status.configured ? "ok" : "warn"}>{status.configured ? "IA activée" : "IA non activée : trames à compléter"}</Badge>}
      />
      <ContentTabs active="studio" />
      <StudioClient llm={status.configured} initialMode={initialMode} />
    </div>
  );
}
