"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { guarded, fieldErrors, type ActionState } from "@/lib/actions";
import { formDataToObject, socialSnapshotSchema } from "@/lib/validation/schemas";
import { addSocialSnapshot, deleteSocialSnapshot } from "@/repositories/social";
import { disconnectSocial, syncSocial } from "@/datahub/social/service";
import { audit } from "@/repositories/audit";
import { formatNumber } from "@/lib/money";

/** Pages qui affichent les chiffres des réseaux. */
function refreshSocialPages() {
  revalidatePath("/contents/reseaux");
  revalidatePath("/dashboard");
}

export async function addSnapshotAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = socialSnapshotSchema.safeParse(formDataToObject(fd));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Vérifie les champs.", fieldErrors: fieldErrors(parsed.error) };
  const res = await guarded("social.snapshot", async (userId) => {
    try {
      await addSocialSnapshot(userId, { ...parsed.data, source: "MANUAL" });
    } catch {
      return { ok: false, message: "Un relevé existe déjà à cette date et heure exactes (l'historique n'est jamais écrasé)." };
    }
    await audit(userId, "social.snapshot.added", { metadata: { platform: parsed.data.platform } });
    return { ok: true, message: "Relevé ajouté." };
  });
  refreshSocialPages();
  return res;
}

const quickSchema = z.object({
  platform: z.enum(["INSTAGRAM", "TIKTOK"]),
  followers: z.coerce.number({ invalid_type_error: "Indique un nombre d'abonnés." }).int("Nombre entier uniquement.").min(0, "Le nombre ne peut pas être négatif.").max(100_000_000, "Nombre trop grand."),
});

/** Saisie rapide : nombre d'abonnés, date = maintenant. L'historique est conservé. */
export async function quickFollowersAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const raw = formDataToObject(fd);
  if (typeof raw.followers !== "string" || raw.followers.trim() === "") return { ok: false, message: "Indique le nombre d'abonnés.", fieldErrors: { followers: "Indique le nombre d'abonnés." } };
  const parsed = quickSchema.safeParse({ ...raw, followers: String(raw.followers).replace(/[\s'’]/g, "") });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Vérifie le nombre.", fieldErrors: fieldErrors(parsed.error) };
  const name = parsed.data.platform === "INSTAGRAM" ? "Instagram" : "TikTok";
  const res = await guarded("social.quick_followers", async (userId) => {
    try {
      await addSocialSnapshot(userId, { platform: parsed.data.platform, capturedAt: new Date(), followers: parsed.data.followers, source: "MANUAL" });
    } catch {
      return { ok: false, message: "Enregistrement impossible, réessaie dans quelques secondes." };
    }
    await audit(userId, "social.snapshot.added", { metadata: { platform: parsed.data.platform, quick: true } });
    return { ok: true, message: `${name} : ${formatNumber(parsed.data.followers)} abonnés enregistrés.` };
  });
  refreshSocialPages();
  return res;
}

export async function deleteSnapshotAction(id: string) {
  await guarded("social.snapshot.delete", async (userId) => ({ ok: await deleteSocialSnapshot(userId, z.string().max(40).parse(id)) }));
  refreshSocialPages();
}

export async function syncAction(platform: "INSTAGRAM" | "TIKTOK") {
  await guarded("social.sync", async (userId) => ({ ok: (await syncSocial(userId, z.enum(["INSTAGRAM", "TIKTOK"]).parse(platform))).ok }));
  refreshSocialPages();
}

export async function disconnectAction(platform: "INSTAGRAM" | "TIKTOK") {
  await guarded("social.disconnect", async (userId) => {
    await disconnectSocial(userId, z.enum(["INSTAGRAM", "TIKTOK"]).parse(platform));
    return { ok: true };
  });
  refreshSocialPages();
}
