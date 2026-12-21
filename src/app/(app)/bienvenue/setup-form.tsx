"use client";

import { useActionState } from "react";
import { createWorkspace } from "@/app/actions/settings";
import { FormMessage, submitAction } from "@/components/dialog";
import { Button, Field } from "@/components/ui";

export function SetupForm({ defaultYear }: { defaultYear: number }) {
  const [state, action, pending] = useActionState(createWorkspace, null);
  return (
    <form onSubmit={submitAction(action)} className="grid gap-4 p-5 sm:grid-cols-2">
      <Field label="Nom du bien" className="sm:col-span-2">
        <input name="name" required className="field" />
      </Field>
      <Field label="Adresse">
        <input name="address" className="field" />
      </Field>
      <Field label="Code postal et ville">
        <input name="city" className="field" />
      </Field>
      <Field label="SIRET">
        <input name="siret" inputMode="numeric" className="field num" />
      </Field>
      <Field label="Début d'activité">
        <input name="activityStart" type="date" required className="field num" />
      </Field>
      <Field label="Premier exercice suivi">
        <input name="year" type="number" min={2020} max={2100} defaultValue={defaultYear} required className="field num" />
      </Field>
      <div className="flex items-end justify-end gap-3 sm:col-span-2">
        <FormMessage state={state} />
        <Button type="submit" variant="primary" disabled={pending}>
          Créer
        </Button>
      </div>
    </form>
  );
}
