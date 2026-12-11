"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/actions";
import { FormMessage, SubmitButton } from "@/components/ui/form";
import { quickFollowersAction } from "./actions";

/** Saisie rapide du nombre d'abonnés : la date est ajoutée automatiquement. */
export function QuickFollowersForm({ platform, name, last }: { platform: "INSTAGRAM" | "TIKTOK"; name: string; last: number | null }) {
  const [state, action] = useActionState<ActionState, FormData>(quickFollowersAction, {});
  const id = `quick-${platform.toLowerCase()}`;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="platform" value={platform} />
      <label htmlFor={id} className="label block">Abonnés {name} aujourd&apos;hui</label>
      <div className="flex gap-2">
        <input
          id={id}
          name="followers"
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          required
          placeholder={last !== null ? String(last) : "Ex. : 670"}
          className="input min-w-0 flex-1 tabular-nums"
        />
        <SubmitButton pendingText="…">Enregistrer</SubmitButton>
      </div>
      <p className="text-xs text-mute">La date du jour est ajoutée automatiquement. Les anciens chiffres sont conservés.</p>
      <FormMessage state={state} />
    </form>
  );
}
