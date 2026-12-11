"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/actions";
import { Field, Select, TextInput } from "@/components/ui/field";
import { FormMessage, SubmitButton } from "@/components/ui/form";
import { createIdeaAction } from "../actions";

export function IdeaForm() {
  const [state, action] = useActionState<ActionState, FormData>(createIdeaAction, {});
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
      <Field label="Nouvelle idée" name="idea-title" error={state.fieldErrors?.title}>
        <TextInput id="idea-title" name="title" required maxLength={200} placeholder="Ex. : avant/après d'un client aux cheveux bouclés" />
      </Field>
      <Field label="Réseau" name="idea-platform">
        <Select id="idea-platform" name="platform" options={[{ value: "INSTAGRAM", label: "Instagram" }, { value: "TIKTOK", label: "TikTok" }]} />
      </Field>
      <SubmitButton pendingText="…">Ajouter</SubmitButton>
      <div className="sm:col-span-3"><FormMessage state={state} /></div>
    </form>
  );
}
