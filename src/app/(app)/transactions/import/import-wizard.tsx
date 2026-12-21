"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { importTransactions } from "@/app/actions/transactions";
import { AccountOptions } from "@/components/account-select";
import { UploadIcon } from "@/components/icons";
import { Badge, Button, ButtonLink, Card, CardHeader, cx, Field } from "@/components/ui";
import { guessMapping, mapRows, markDuplicates, readBankFile, type BankTable, type ColumnMapping } from "@/lib/csv/bank";
import { categorize, type CategoryRule } from "@/lib/csv/categorize";
import { formatEuros } from "@/lib/engine/money";

const SEPARATOR_LABELS: Record<string, string> = { ";": "point-virgule", ",": "virgule", "\t": "tabulation", "|": "barre verticale" };
const ENCODING_LABELS: Record<string, string> = { "utf-8": "UTF-8", "windows-1252": "Windows-1252", "utf-16le": "UTF-16" };

interface Decision {
  include: boolean;
  account: string;
}

export function ImportWizard({ existing, rules, start, end }: { existing: { date: string; amount: number }[]; rules: CategoryRule[]; start: string; end: string }) {
  const router = useRouter();
  const [file, setFile] = useState<{ name: string; table: BankTable } | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [decisions, setDecisions] = useState<Record<number, Decision>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [dragging, setDragging] = useState(false);

  const preview = useMemo(() => {
    if (!file || !mapping) return [];
    const rows = mapRows(file.table, mapping);
    const duplicates = markDuplicates(rows, existing);
    return rows.map((row, index) => {
      const outside = row.date !== null && (row.date < start || row.date > end);
      const suggested = row.amount !== null ? categorize(row.label, row.amount, rules) : null;
      return { ...row, index, duplicate: duplicates[index] ?? false, outside, suggested };
    });
  }, [file, mapping, existing, rules, start, end]);

  function decision(row: (typeof preview)[number]): Decision {
    const importable = row.errors.length === 0 && !row.outside;
    return decisions[row.index] ?? { include: importable && !row.duplicate, account: row.suggested ?? "" };
  }

  async function load(selected: File | undefined) {
    if (!selected) return;
    setError(null);
    if (selected.size > 5_000_000) return setError("Fichier trop volumineux (5 Mo maximum).");
    try {
      const table = readBankFile(new Uint8Array(await selected.arrayBuffer()));
      if (table.rows.length === 0) return setError("Aucune ligne lisible dans ce fichier.");
      setFile({ name: selected.name, table });
      setMapping(guessMapping(table.headers, table.rows));
      setDecisions({});
    } catch {
      setError("Fichier illisible.");
    }
  }

  function setColumn(key: keyof ColumnMapping, value: number) {
    setMapping((current) => {
      if (!current) return current;
      const next = { ...current, [key]: value };
      if (key === "amount" && value >= 0) Object.assign(next, { debit: -1, credit: -1 });
      if ((key === "debit" || key === "credit") && value >= 0) next.amount = -1;
      return next;
    });
    setDecisions({});
  }

  const selected = preview.filter((row) => decision(row).include);
  const counts = {
    total: preview.length,
    duplicates: preview.filter((row) => row.duplicate).length,
    invalid: preview.filter((row) => row.errors.length > 0 || row.outside).length,
    uncategorized: selected.filter((row) => !decision(row).account).length,
  };

  function submit() {
    setError(null);
    startTransition(async () => {
      const result = await importTransactions({
        fileName: file?.name ?? "releve.csv",
        rows: selected.map((row) => ({ date: row.date!, label: row.label, amount: row.amount!, account: decision(row).account || null })),
      });
      if (result.ok) router.push("/transactions");
      else setError(result.error);
    });
  }

  if (!file || !mapping) {
    return (
      <Card>
        <label
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            void load(event.dataTransfer.files[0]);
          }}
          className={cx("m-5 flex cursor-pointer flex-col items-center justify-center gap-3 rounded-card border border-dashed px-6 py-16 text-sm transition-colors", dragging ? "border-accent bg-accent-soft" : "border-line-strong hover:border-ink-4")}
        >
          <UploadIcon size={22} className="text-ink-3" />
          <span className="font-medium text-ink">Déposer un fichier CSV</span>
          <span className="text-xs text-ink-4">ou cliquer pour choisir</span>
          <input type="file" accept=".csv,.txt,text/csv" className="sr-only" onChange={(event) => void load(event.target.files?.[0])} />
        </label>
        <div className="flex items-center justify-between border-t border-line px-5 py-3 text-sm">
          {error ? <p role="alert" className="text-negative">{error}</p> : <span />}
          <a href="/exemples/releve-merignac-decembre-2026.csv" download className="text-accent hover:underline">
            Fichier d&apos;exemple
          </a>
        </div>
      </Card>
    );
  }

  const columns = file.table.headers.map((header, index) => ({ index, header: header || `Colonne ${index + 1}` }));
  const mappingFields: { key: keyof ColumnMapping; label: string }[] = [
    { key: "date", label: "Date" },
    { key: "label", label: "Libellé" },
    { key: "amount", label: "Montant signé" },
    { key: "debit", label: "Débit" },
    { key: "credit", label: "Crédit" },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title={file.name}
          action={
            <>
              <Badge>{ENCODING_LABELS[file.table.encoding]}</Badge>
              <Badge>{SEPARATOR_LABELS[file.table.separator]}</Badge>
              <Button size="sm" variant="ghost" onClick={() => setFile(null)}>
                Changer de fichier
              </Button>
            </>
          }
        />
        <div className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-5">
          {mappingFields.map((field) => (
            <Field key={field.key} label={field.label}>
              <select className="field" value={mapping[field.key]} onChange={(event) => setColumn(field.key, Number(event.target.value))}>
                <option value={-1}>Aucune</option>
                {columns.map((column) => (
                  <option key={column.index} value={column.index}>
                    {column.header}
                  </option>
                ))}
              </select>
            </Field>
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Aperçu"
          info="Les comptes proposés viennent des règles de catégorisation (Paramètres) puis des règles par défaut. Les doublons, les lignes illisibles et les dates hors exercice sont décochés."
          action={
            <div className="flex items-center gap-2 text-xs">
              <Badge>{counts.total} lignes</Badge>
              {counts.duplicates > 0 ? <Badge tone="accent">{counts.duplicates} doublons</Badge> : null}
              {counts.invalid > 0 ? <Badge tone="negative">{counts.invalid} écartées</Badge> : null}
            </div>
          }
        />
        <div className="max-h-[560px] overflow-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="sticky top-0 bg-card">
              <tr className="border-b border-line text-left text-xs text-ink-3">
                <th className="w-10 px-5 py-2.5" />
                <th className="w-24 px-2 py-2.5 font-normal">Date</th>
                <th className="px-3 py-2.5 font-normal">Libellé</th>
                <th className="w-72 px-3 py-2.5 font-normal">Compte</th>
                <th className="w-32 px-3 py-2.5 text-right font-normal">Montant</th>
                <th className="w-28 px-5 py-2.5 font-normal" />
              </tr>
            </thead>
            <tbody>
              {preview.map((row) => {
                const current = decision(row);
                const blocked = row.errors.length > 0 || row.outside;
                return (
                  <tr key={row.index} className={cx("border-b border-line last:border-b-0", !current.include && "text-ink-4")}>
                    <td className="px-5 py-1.5">
                      <input
                        type="checkbox"
                        aria-label={`Importer la ligne ${row.line}`}
                        checked={current.include}
                        disabled={blocked}
                        onChange={(event) => setDecisions((all) => ({ ...all, [row.index]: { ...current, include: event.target.checked } }))}
                        className="h-4 w-4 accent-[var(--color-accent)]"
                      />
                    </td>
                    <td className="num px-2 py-1.5">{row.date ? `${row.date.slice(8)}/${row.date.slice(5, 7)}/${row.date.slice(2, 4)}` : "?"}</td>
                    <td className="max-w-0 truncate px-3 py-1.5">{row.label}</td>
                    <td className="px-3 py-1">
                      <select
                        aria-label={`Compte ligne ${row.line}`}
                        value={current.account}
                        disabled={blocked}
                        onChange={(event) => setDecisions((all) => ({ ...all, [row.index]: { ...current, account: event.target.value } }))}
                        className={cx("field h-8 py-1 text-[13px]", current.include && !current.account && "border-[#e9cf94] bg-warning-soft")}
                      >
                        <AccountOptions direction={row.amount !== null && row.amount > 0 ? "in" : "out"} />
                      </select>
                    </td>
                    <td className={cx("num px-3 py-1.5 text-right", current.include && row.amount !== null && row.amount > 0 && "text-positive")}>
                      {row.amount !== null ? formatEuros(row.amount, { sign: true }) : "?"}
                    </td>
                    <td className="px-5 py-1.5 text-right">
                      {row.errors.length > 0 ? <Badge tone="negative">{row.errors[0]}</Badge> : row.outside ? <Badge tone="negative">Hors exercice</Badge> : row.duplicate ? <Badge tone="accent">Doublon</Badge> : <Badge tone="positive">Nouvelle</Badge>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3">
          <div className="flex items-center gap-3 text-sm">
            {error ? <p role="alert" className="text-negative">{error}</p> : null}
            {counts.uncategorized > 0 ? <span className="text-warning">{counts.uncategorized} sans compte</span> : null}
          </div>
          <div className="flex gap-2">
            <ButtonLink href="/transactions">Annuler</ButtonLink>
            <Button variant="primary" disabled={pending || selected.length === 0} onClick={submit}>
              Importer {selected.length} ligne{selected.length > 1 ? "s" : ""}
            </Button>
          </div>
        </footer>
      </Card>
    </div>
  );
}
