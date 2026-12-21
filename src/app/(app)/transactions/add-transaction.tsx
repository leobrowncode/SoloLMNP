"use client";

import { useActionState, useState } from "react";
import type { ActionResult } from "@/app/actions/common";
import { addTransaction } from "@/app/actions/transactions";
import { AccountSelect } from "@/components/account-select";
import { Dialog, FormMessage, submitAction } from "@/components/dialog";
import { PlusIcon } from "@/components/icons";
import { Button, cx, Field } from "@/components/ui";
import { categorize } from "@/lib/csv/categorize";
import { parseAmount } from "@/lib/engine/money";

export function AddTransaction({ start, end }: { start: string; end: string }) {
  const [open, setOpen] = useState(false);
  const [direction, setDirection] = useState<"recette" | "charge">("charge");
  const [account, setAccount] = useState("");
  const [touched, setTouched] = useState(false);
  const [state, action, pending] = useActionState(async (previous: ActionResult | null, formData: FormData) => {
    const result = await addTransaction(previous, formData);
    if (result.ok) {
      setOpen(false);
      setAccount("");
      setTouched(false);
    }
    return result;
  }, null);
  const today = new Date().toISOString().slice(0, 10);

  function guess(label: string, amount: string) {
    if (touched) return;
    const cents = parseAmount(amount) ?? 1;
    setAccount(categorize(label, direction === "recette" ? Math.abs(cents) : -Math.abs(cents)) ?? "");
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon /> Ajouter
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Nouvelle transaction">
        <form onSubmit={submitAction(action)} className="grid grid-cols-2 gap-4" onChange={(event) => {
          const form = event.currentTarget;
          guess(String(new FormData(form).get("label") ?? ""), String(new FormData(form).get("amount") ?? ""));
        }}>
          <div className="col-span-2 grid grid-cols-2 gap-1 rounded-card border border-line bg-canvas p-1" role="radiogroup" aria-label="Sens">
            {(["recette", "charge"] as const).map((value) => (
              <label key={value} className={cx("cursor-pointer rounded-[4px] py-1.5 text-center text-sm", direction === value ? "bg-card font-medium text-ink shadow-[0_0_0_1px_var(--color-line)]" : "text-ink-3")}>
                <input type="radio" name="direction" value={value} checked={direction === value} onChange={() => setDirection(value)} className="sr-only" />
                {value === "recette" ? "Encaissement" : "Décaissement"}
              </label>
            ))}
          </div>
          <Field label="Date">
            <input type="date" name="date" required min={start} max={end} defaultValue={today >= start && today <= end ? today : start} className="field num" />
          </Field>
          <Field label="Montant">
            <input name="amount" required inputMode="decimal" placeholder="0,00" className="field num text-right" />
          </Field>
          <Field label="Libellé" className="col-span-2">
            <input name="label" required maxLength={200} className="field" />
          </Field>
          <Field label="Compte" className="col-span-2" info="Compte du plan comptable LMNP. Proposé automatiquement d'après le libellé, modifiable.">
            <AccountSelect
              name="account"
              direction={direction === "recette" ? "in" : "out"}
              value={account}
              onChange={(event) => {
                setTouched(true);
                setAccount(event.target.value);
              }}
            />
          </Field>
          <Field label="Pièce">
            <input name="piece" maxLength={40} className="field" />
          </Field>
          <Field label="Note">
            <input name="note" maxLength={500} className="field" />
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
