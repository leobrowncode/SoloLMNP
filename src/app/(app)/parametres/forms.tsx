"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import type { ActionResult } from "@/app/actions/common";
import { addRule, deleteRule, openNextYear, saveCarries, saveProperty, saveYear } from "@/app/actions/settings";
import { AccountSelect } from "@/components/account-select";
import { FormMessage, submitAction } from "@/components/dialog";
import { PlusIcon, TrashIcon } from "@/components/icons";
import { Button, Field } from "@/components/ui";
import { accountLabel } from "@/lib/engine/accounts";
import { formatEuros, parseAmount } from "@/lib/engine/money";
import { sirenValid } from "@/lib/engine/siren";

function euros(cents: number): string {
  return cents === 0 ? "" : formatEuros(cents, { symbol: false }).replace(/\s/g, "");
}

function Submit({ pending, state }: { pending: boolean; state: ActionResult | null }) {
  return (
    <div className="col-span-full flex items-center justify-end gap-3 pt-1">
      <FormMessage state={state} />
      <Button type="submit" variant="primary" disabled={pending}>
        Enregistrer
      </Button>
    </div>
  );
}

export function PropertyForm({ property }: { property: { name: string; address: string; city: string; siret: string; activityStart: string } }) {
  const [state, action, pending] = useActionState(saveProperty, null);
  const [siret, setSiret] = useState(property.siret);
  const siren = siret.replace(/\s/g, "").slice(0, 9);
  return (
    <form onSubmit={submitAction(action)} className="grid gap-4 p-5 sm:grid-cols-2">
      <Field label="Nom du bien" className="sm:col-span-2">
        <input name="name" defaultValue={property.name} required className="field" />
      </Field>
      <Field label="Adresse">
        <input name="address" defaultValue={property.address} className="field" />
      </Field>
      <Field label="Code postal et ville">
        <input name="city" defaultValue={property.city} className="field" />
      </Field>
      <Field
        label="SIRET"
        info="Numéro attribué par le guichet unique de l'INPI à la déclaration de début d'activité (formulaire P0i). Les 9 premiers chiffres forment le SIREN, repris sur la 2031 et dans le nom du FEC."
        hint={siren.length === 9 ? (sirenValid(siren) ? `SIREN ${siren}` : "SIREN invalide") : undefined}
      >
        <input name="siret" value={siret} onChange={(event) => setSiret(event.target.value)} inputMode="numeric" maxLength={17} className="field num" />
      </Field>
      <Field label="Début d'activité">
        <input name="activityStart" type="date" defaultValue={property.activityStart} required className="field num" />
      </Field>
      <Field label="Régime" info="Location meublée non professionnelle au régime réel simplifié (BIC), déclaration 2031 et annexes 2033-A à 2033-D. Le micro-BIC n'est pas géré.">
        <input value="LMNP, réel simplifié" disabled className="field" />
      </Field>
      <Submit pending={pending} state={state} />
    </form>
  );
}

export function YearForm({ year }: { year: { startDate: string; endDate: string; openingBank: number; openingLoan: number; openingDeposits: number } }) {
  const [state, action, pending] = useActionState(saveYear, null);
  return (
    <form onSubmit={submitAction(action)} className="grid gap-4 p-5 sm:grid-cols-3">
      <Field label="Début">
        <input name="startDate" type="date" defaultValue={year.startDate} required className="field num" />
      </Field>
      <Field label="Clôture">
        <input name="endDate" type="date" defaultValue={year.endDate} required className="field num" />
      </Field>
      <div />
      <Field label="Banque à l'ouverture" info="Solde du compte bancaire dédié au premier jour de l'exercice.">
        <input name="openingBank" defaultValue={euros(year.openingBank)} inputMode="decimal" placeholder="0,00" className="field num text-right" />
      </Field>
      <Field label="Capital restant dû" info="Capital de l'emprunt restant dû à l'ouverture, d'après le tableau d'amortissement de la banque.">
        <input name="openingLoan" defaultValue={euros(year.openingLoan)} inputMode="decimal" placeholder="0,00" className="field num text-right" />
      </Field>
      <Field label="Dépôts de garantie" info="Dépôts de garantie reçus des locataires et détenus à l'ouverture (compte 165).">
        <input name="openingDeposits" defaultValue={euros(year.openingDeposits)} inputMode="decimal" placeholder="0,00" className="field num text-right" />
      </Field>
      <Submit pending={pending} state={state} />
    </form>
  );
}

export function CarryEditor({ kind, items, year }: { kind: "amortissement" | "deficit"; items: { originYear: number; amount: number }[]; year: number }) {
  const [rows, setRows] = useState(items.map((item) => ({ originYear: String(item.originYear), amount: euros(item.amount) })));
  const [state, setState] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();

  function save() {
    const parsed = rows.filter((row) => row.originYear || row.amount).map((row) => ({ originYear: Number(row.originYear), amount: parseAmount(row.amount) ?? 0 }));
    start(async () => setState(await saveCarries({ kind, items: parsed })));
  }

  return (
    <div className="p-5">
      <div className="space-y-2">
        {rows.map((row, index) => (
          <div key={index} className="grid grid-cols-[6rem_1fr_2rem] items-center gap-2">
            <input
              aria-label="Année d'origine"
              value={row.originYear}
              inputMode="numeric"
              maxLength={4}
              placeholder={String(year - 1)}
              onChange={(event) => setRows((current) => current.map((item, position) => (position === index ? { ...item, originYear: event.target.value } : item)))}
              className="field num"
            />
            <input
              aria-label="Montant"
              value={row.amount}
              inputMode="decimal"
              placeholder="0,00"
              onChange={(event) => setRows((current) => current.map((item, position) => (position === index ? { ...item, amount: event.target.value } : item)))}
              className="field num text-right"
            />
            <button type="button" aria-label="Retirer" onClick={() => setRows((current) => current.filter((_, position) => position !== index))} className="rounded-card p-1.5 text-ink-3 hover:bg-canvas hover:text-negative">
              <TrashIcon />
            </button>
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <Button size="sm" variant="ghost" onClick={() => setRows((current) => [...current, { originYear: "", amount: "" }])}>
          <PlusIcon size={13} /> Ligne
        </Button>
        <div className="flex items-center gap-3">
          <FormMessage state={state} />
          <Button size="sm" variant="primary" disabled={pending} onClick={save}>
            Enregistrer
          </Button>
        </div>
      </div>
    </div>
  );
}

const DIRECTIONS = { in: "Encaissement", out: "Décaissement", any: "Les deux" } as const;

export function RulesEditor({ rules }: { rules: { id: number; pattern: string; account: string; direction: string }[] }) {
  const form = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(async (previous: ActionResult | null, formData: FormData) => {
    const result = await addRule(previous, formData);
    if (result.ok) form.current?.reset();
    return result;
  }, null);
  const [, start] = useTransition();
  return (
    <div>
      {rules.length > 0 ? (
        <ul className="divide-y divide-line border-b border-line">
          {rules.map((rule) => (
            <li key={rule.id} className="flex items-center gap-3 px-5 py-2 text-sm">
              <code className="num rounded-[4px] bg-canvas px-1.5 py-0.5 text-xs text-ink">{rule.pattern}</code>
              <span className="flex-1 truncate text-ink-2">
                {rule.account.slice(0, 3)} · {accountLabel(rule.account)}
              </span>
              <span className="text-xs text-ink-4">{DIRECTIONS[rule.direction as keyof typeof DIRECTIONS]}</span>
              <button type="button" aria-label={`Supprimer la règle ${rule.pattern}`} onClick={() => start(async () => void (await deleteRule(rule.id)))} className="rounded-card p-1.5 text-ink-3 hover:bg-canvas hover:text-negative">
                <TrashIcon />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <form ref={form} onSubmit={submitAction(action)} className="grid gap-3 p-5 sm:grid-cols-[1fr_16rem_9rem_auto] sm:items-end">
        <Field label="Libellé contient">
          <input name="pattern" required minLength={2} maxLength={80} placeholder="lavomatic" className="field" />
        </Field>
        <Field label="Compte">
          <AccountSelect name="account" required defaultValue="" />
        </Field>
        <Field label="Sens">
          <select name="direction" defaultValue="out" className="field">
            {Object.entries(DIRECTIONS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Button type="submit" disabled={pending}>
          <PlusIcon /> Ajouter
        </Button>
        {state && !state.ok ? <p className="text-sm text-negative sm:col-span-4">{state.error}</p> : null}
      </form>
    </div>
  );
}

export function NextYearButton({ next }: { next: number }) {
  const [state, setState] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex items-center gap-3">
      <FormMessage state={state} />
      <Button
        disabled={pending}
        onClick={() => {
          if (window.confirm(`Ouvrir l'exercice ${next} avec les soldes de clôture et les stocks reportés ?`)) start(async () => setState(await openNextYear()));
        }}
      >
        Ouvrir {next}
      </Button>
    </div>
  );
}
