import { redirect } from "next/navigation";

/** Ancienne adresse Réseaux : redirige vers l'onglet Réseaux de l'espace Contenu (messages de connexion conservés). */
export default async function SocialPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  for (const key of ["error", "connected"]) {
    const v = sp[key];
    if (typeof v === "string" && /^[a-z0-9_-]{1,30}$/i.test(v)) qs.set(key, v);
  }
  const q = qs.toString();
  redirect(q ? `/contents/reseaux?${q}` : "/contents/reseaux");
}
