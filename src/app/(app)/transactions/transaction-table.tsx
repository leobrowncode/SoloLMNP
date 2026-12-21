"use client";

import { useOptimistic, useState, useTransition } from "react";
import { deleteTransactions, splitTransaction, updateTransaction } from "@/app/actions/transactions";
import { AccountOptions, AccountSelect } from "@/components/account-select";
import { Dialog } from "@/components/dialog";
import { SplitIcon, TrashIcon } from "@/components/icons";
import { Badge, Button, cx, Empty, InfoTip } from "@/components/ui";
import { formatEuros, parseAmount } from "@/lib/engine/money";
import { IGNORED_ACCOUNT } from "@/lib/engine/types";

export interface TransactionView {
  id: number;
  date: string;
  label: string;
  amount: number;
  account: string | null;
  note: string;
  piece: string;
  source: string;
  groupId: string | null;
  sourceAmount: number | null;
}

const MONTHS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];

function inputEuros(cents: number): string {
  return formatEuros(cents, { symbol: false }).replace(/\s/g, "");
}

export function TransactionTable({ rows }: { rows: TransactionView[] }) {
  const [optimistic, applyAccount] = useOptimistic(rows, (current, change: { id: number; account: string | null }) =>
    current.map((row) => (row.id === change.id ? { ...row, account: change.account } : row)),
  );
  const [, start] = useTransition();
  const [splitting, setSplitting] = useState<TransactionView | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (rows.length === 0) return <Empty>Aucune transaction</Empty>;

  function changeAccount(row: TransactionView, value: string) {
    const account = value === "" ? null : value;
    start(async () => {
      applyAccount({ id: row.id, account });
      const result = await updateTransaction({ id: row.id, account });
      setError(result.ok ? null : result.error);
    });
  }

  function remove(row: TransactionView) {
    const ids = row.groupId ? rows.filter((item) => item.groupId === row.groupId).map((item) => item.id) : [row.id];
    if (!window.confirm(ids.length > 1 ? `Supprimer les ${ids.length} lignes de cette ventilation ?` : "Supprimer cette transaction ?")) return;
    start(async () => {
      const result = await deleteTransactions(ids);
      setError(result.ok ? null : result.error);
    });
  }

  return (
    <div className="overflow-x-auto">
      {error ? <p role="alert" className="border-b border-line bg-negative-soft px-5 py-2 text-sm text-negative">{error}</p> : null}
      <table className="w-full min-w-[760px] text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs text-ink-3">
            <th className="w-24 px-5 py-2.5 font-normal">Date</th>
            <th className="px-3 py-2.5 font-normal">Libellé</th>
            <th className="w-72 px-3 py-2.5 font-normal">Compte</th>
            <th className="w-32 px-3 py-2.5 text-right font-normal">Montant</th>
            <th className="w-20 px-5 py-2.5" />
          </tr>
        </thead>
        <tbody>
          {optimistic.map((row, index) => {
            const month = row.date.slice(0, 7);
            const header = index === 0 || optimistic[index - 1]!.date.slice(0, 7) !== month;
            return [
              header ? (
                <tr key={`m-${month}`} className="bg-canvas">
                  <td colSpan={5} className="px-5 py-1.5 text-xs font-medium text-ink-3">
                    {MONTHS[Number(month.slice(5)) - 1]} {month.slice(0, 4)}
                  </td>
                </tr>
              ) : null,
              <tr key={row.id} className="group border-b border-line last:border-b-0 hover:bg-[#fafbfc]">
                <td className="num px-5 py-2 text-ink-3">
                  {row.date.slice(8)}/{row.date.slice(5, 7)}
                </td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className={cx("truncate", row.account === IGNORED_ACCOUNT ? "text-ink-4 line-through decoration-ink-4/40" : "text-ink")}>{row.label}</span>
                    {row.groupId ? (
                      <Badge tone="accent">
                        <SplitIcon size={11} /> ventilée
                      </Badge>
                    ) : null}
                    {row.note ? <InfoTip label="Note">{row.note}</InfoTip> : null}
                  </div>
                </td>
                <td className="px-3 py-1.5">
                  <select
                    aria-label={`Compte de ${row.label}`}
                    value={row.account ?? ""}
                    onChange={(event) => changeAccount(row, event.target.value)}
                    className={cx("field h-8 py-1 text-[13px]", row.account === null && "border-[#e9cf94] bg-warning-soft")}
                  >
                    <AccountOptions direction={row.amount > 0 ? "in" : "out"} />
                  </select>
                </td>
                <td className={cx("num px-3 py-2 text-right", row.amount > 0 ? "text-positive" : "text-ink")}>{formatEuros(row.amount, { sign: true })}</td>
                <td className="px-5 py-2">
                  <div className="flex justify-end gap-0.5 opacity-40 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                    <button type="button" title="Ventiler" aria-label={`Ventiler ${row.label}`} onClick={() => setSplitting(row)} className="rounded-card p-1.5 text-ink-3 hover:bg-canvas hover:text-ink">
                      <SplitIcon />
                    </button>
                    <button type="button" title="Supprimer" aria-label={`Supprimer ${row.label}`} onClick={() => remove(row)} className="rounded-card p-1.5 text-ink-3 hover:bg-negative-soft hover:text-negative">
                      <TrashIcon />
                    </button>
                  </div>
                </td>
              </tr>,
            ];
          })}
        </tbody>
      </table>
      {splitting ? <SplitDialog row={splitting} siblings={rows.filter((item) => splitting.groupId !== null && item.groupId === splitting.groupId)} onClose={() => setSplitting(null)} /> : null}
    </div>
  );
}

interface Part {
  label: string;
  account: string;
  amount: string;
}

function SplitDialog({ row, siblings, onClose }: { row: TransactionView; siblings: TransactionView[]; onClose: () => void }) {
  const total = row.groupId ? (row.sourceAmount ?? row.amount) : row.amount;
  const sign = total < 0 ? -1 : 1;
  const base = row.groupId ? row.label.replace(/\s+(capital|intérêts|interets|assurance)$/i, "") : row.label;
  const [parts, setParts] = useState<Part[]>(
    row.groupId
      ? siblings.map((item) => ({ label: item.label, account: item.account ?? "", amount: inputEuros(Math.abs(item.amount)) }))
      : [
          { label: row.label, account: row.account ?? "", amount: inputEuros(Math.abs(row.amount)) },
          { label: row.label, account: "", amount: "" },
        ],
  );
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const cents = parts.map((part) => parseAmount(part.amount));
  const allocated = cents.reduce<number>((acc, value) => acc + (value ?? 0), 0);
  const remaining = Math.abs(total) - allocated;

  function update(index: number, change: Partial<Part>) {
    setParts((current) => current.map((part, position) => (position === index ? { ...part, ...change } : part)));
  }

  function loanPreset() {
    setParts([
      { label: `${base} capital`, account: "164000", amount: "" },
      { label: `${base} intérêts`, account: "661000", amount: "" },
      { label: `${base} assurance`, account: "616000", amount: "" },
    ]);
  }

  function save() {
    if (cents.some((value) => value === null || value <= 0)) return setError("Montants positifs attendus sur chaque ligne.");
    if (remaining !== 0) return setError("La ventilation doit égaler le montant de la ligne bancaire.");
    start(async () => {
      const result = await splitTransaction({
        id: row.id,
        parts: parts.map((part, index) => ({ label: part.label, account: part.account === "" ? null : part.account, amount: sign * (cents[index] ?? 0) })),
      });
      if (result.ok) onClose();
      else setError(result.error);
    });
  }

  return (
    <Dialog open onClose={onClose} title="Ventiler la ligne" wide info="Une ligne bancaire peut couvrir plusieurs comptes. Échéance de prêt : le capital (164) réduit la dette sans être une charge, seuls les intérêts (661) et l'assurance emprunteur (616) sont déductibles. Le tableau d'amortissement de la banque donne la répartition.">
      <div className="mb-4 flex items-center justify-between rounded-card border border-line bg-canvas px-4 py-2.5 text-sm">
        <span className="truncate text-ink-2">{base}</span>
        <span className="num font-medium">{formatEuros(total, { sign: true })}</span>
      </div>
      <div className="space-y-2">
        {parts.map((part, index) => (
          <div key={index} className="grid grid-cols-[1fr_15rem_7.5rem_2rem] items-center gap-2">
            <input aria-label="Libellé" value={part.label} onChange={(event) => update(index, { label: event.target.value })} className="field" />
            <AccountSelect aria-label="Compte" direction={sign > 0 ? "in" : "out"} value={part.account} onChange={(event) => update(index, { account: event.target.value })} />
            <input aria-label="Montant" inputMode="decimal" value={part.amount} onChange={(event) => update(index, { amount: event.target.value })} className="field num text-right" placeholder="0,00" />
            <button
              type="button"
              aria-label="Retirer la ligne"
              disabled={parts.length <= 2}
              onClick={() => setParts((current) => current.filter((_, position) => position !== index))}
              className="rounded-card p-1.5 text-ink-3 hover:bg-canvas disabled:opacity-30"
            >
              <TrashIcon />
            </button>
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <Button size="sm" onClick={() => setParts((current) => [...current, { label: base, account: "", amount: remaining > 0 ? inputEuros(remaining) : "" }])}>
          Ajouter une ligne
        </Button>
        <Button size="sm" variant="ghost" onClick={loanPreset}>
          Échéance de prêt
        </Button>
        <span className={cx("num ml-auto text-sm", remaining === 0 ? "text-positive" : "text-warning")}>
          {remaining === 0 ? "Équilibré" : `Reste ${formatEuros(remaining)}`}
        </span>
      </div>
      <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-4">
        {error ? <p role="alert" className="text-sm text-negative">{error}</p> : <span />}
        <div className="flex gap-2">
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" onClick={save} disabled={pending}>
            Ventiler
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
