"use client";

import { useActionState, useState } from "react";
import { addAsset } from "@/app/actions/assets";
import { Dialog, FormMessage, submitAction } from "@/components/dialog";
import { PlusIcon } from "@/components/icons";
import { Button, Field } from "@/components/ui";
import { CATEGORY_DEFAULTS, CATEGORY_LABELS, CATEGORY_ORDER, type AssetCategory } from "@/lib/engine/components";
import type { ActionResult } from "@/app/actions/common";

export function AddAsset({ defaultDate }: { defaultDate: string }) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<AssetCategory>("mobilier");
  const [months, setMonths] = useState(CATEGORY_DEFAULTS.mobilier.durationMonths);
  const [state, action, pending] = useActionState(async (previous: ActionResult | null, formData: FormData) => {
    const result = await addAsset(previous, formData);
    if (result.ok) setOpen(false);
    return result;
  }, null);

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon /> Ajouter
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Nouvelle immobilisation" info="Achat isolé : lave-linge, literie, travaux d'amélioration. Un bien dont la valeur unitaire ne dépasse pas 500 EUR HT peut être passé directement en charge (606300) plutôt qu'immobilisé.">
        <form onSubmit={submitAction(action)} className="grid grid-cols-2 gap-4">
          <Field label="Libellé" className="col-span-2">
            <input name="label" required maxLength={120} className="field" />
          </Field>
          <Field label="Catégorie">
            <select
              name="category"
              value={category}
              onChange={(event) => {
                const next = event.target.value as AssetCategory;
                setCategory(next);
                setMonths(CATEGORY_DEFAULTS[next].durationMonths);
              }}
              className="field"
            >
              {CATEGORY_ORDER.map((item) => (
                <option key={item} value={item}>
                  {CATEGORY_LABELS[item]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Durée (mois)" info="Durée d'usage du composant. Valeurs proposées : grille par défaut, à adapter à l'état réel du bien.">
            <input name="durationMonths" type="number" min={0} max={1200} value={category === "terrain" ? 0 : months} disabled={category === "terrain"} onChange={(event) => setMonths(Number(event.target.value))} className="field num" />
          </Field>
          <Field label="Valeur brute">
            <input name="gross" required inputMode="decimal" placeholder="0,00" className="field num text-right" />
          </Field>
          <Field label="Mise en service">
            <input name="serviceDate" type="date" required defaultValue={defaultDate} className="field num" />
          </Field>
          <Field label="Groupe" className="col-span-2">
            <input name="groupLabel" maxLength={120} placeholder="Équipements" className="field" />
          </Field>
          <Field label="Cumul d'amortissement à l'ouverture" className="col-span-2" info="Seulement pour un élément mis en service avant le premier exercice suivi dans SoloLMNP, si le cumul déjà comptabilisé diffère du calcul automatique. Laisser vide pour le recalcul au prorata.">
            <input name="priorDepreciation" inputMode="decimal" placeholder="Calcul automatique" className="field num text-right" />
          </Field>
          <div className="col-span-2 flex items-center justify-between gap-3 pt-1">
            <FormMessage state={state} />
            <div className="ml-auto flex gap-2">
              <Button onClick={() => setOpen(false)}>Annuler</Button>
              <Button type="submit" variant="primary" disabled={pending}>
                Enregistrer
              </Button>
            </div>
          </div>
        </form>
      </Dialog>
    </>
  );
}
