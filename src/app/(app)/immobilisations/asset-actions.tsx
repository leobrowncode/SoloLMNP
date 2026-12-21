"use client";

import { useState, useTransition } from "react";
import { deleteAsset, updateAsset } from "@/app/actions/assets";
import { Dialog } from "@/components/dialog";
import { GearIcon, TrashIcon } from "@/components/icons";
import { Button, Field } from "@/components/ui";
import { formatEuros, parseAmount } from "@/lib/engine/money";

export function AssetActions({ id, label, durationMonths, priorDepreciation, depreciable }: { id: number; label: string; durationMonths: number; priorDepreciation: number | null; depreciable: boolean }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(label);
  const [months, setMonths] = useState(String(durationMonths));
  const [prior, setPrior] = useState(priorDepreciation === null ? "" : formatEuros(priorDepreciation, { symbol: false }).replace(/\s/g, ""));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function save() {
    const cents = prior.trim() ? parseAmount(prior) : null;
    if (prior.trim() && cents === null) return setError("Montant invalide");
    start(async () => {
      const result = await updateAsset({ id, label: name, durationMonths: depreciable ? Number(months) : 0, priorDepreciation: cents });
      if (result.ok) setOpen(false);
      else setError(result.error);
    });
  }

  function remove() {
    if (!window.confirm(`Supprimer « ${label} » du registre ?`)) return;
    start(async () => {
      const result = await deleteAsset(id);
      if (!result.ok) window.alert(result.error);
    });
  }

  return (
    <div className="flex justify-end gap-0.5">
      <button type="button" title="Modifier" aria-label={`Modifier ${label}`} onClick={() => setOpen(true)} className="rounded-card p-1.5 text-ink-3 hover:bg-canvas hover:text-ink">
        <GearIcon size={15} />
      </button>
      <button type="button" title="Supprimer" aria-label={`Supprimer ${label}`} onClick={remove} disabled={pending} className="rounded-card p-1.5 text-ink-3 hover:bg-negative-soft hover:text-negative">
        <TrashIcon />
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={label}>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Libellé" className="col-span-2">
            <input value={name} onChange={(event) => setName(event.target.value)} className="field" />
          </Field>
          <Field label="Durée (mois)">
            <input type="number" min={1} max={1200} value={months} disabled={!depreciable} onChange={(event) => setMonths(event.target.value)} className="field num" />
          </Field>
          <Field label="Cumul à l'ouverture" info="Cumul déjà comptabilisé au début du premier exercice suivi. Vide : recalculé au prorata depuis la mise en service.">
            <input value={prior} disabled={!depreciable} onChange={(event) => setPrior(event.target.value)} placeholder="Calcul automatique" inputMode="decimal" className="field num text-right" />
          </Field>
        </div>
        <div className="mt-5 flex items-center justify-between gap-3">
          {error ? <p role="alert" className="text-sm text-negative">{error}</p> : <span />}
          <div className="flex gap-2">
            <Button onClick={() => setOpen(false)}>Annuler</Button>
            <Button variant="primary" disabled={pending} onClick={save}>
              Enregistrer
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
