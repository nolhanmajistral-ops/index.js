import { redirect } from "next/navigation";

/** Ancienne adresse du Studio : redirige vers l'onglet Studio IA de l'espace Contenu. */
export default async function StudioPage({ searchParams }: { searchParams: Promise<{ mode?: string | string[] }> }) {
  const m = (await searchParams).mode;
  redirect(typeof m === "string" && /^[a-z]{1,20}$/.test(m) ? `/contents/studio?mode=${m}` : "/contents/studio");
}
