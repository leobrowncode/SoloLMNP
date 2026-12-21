import Link from "next/link";
import { UploadIcon } from "@/components/icons";
import { ButtonLink, Card, cx, PageHeader, pillItemClass, pillListClass } from "@/components/ui";
import { formatEuros } from "@/lib/engine/money";
import { IGNORED_ACCOUNT } from "@/lib/engine/types";
import { requireComputed } from "@/lib/workspace";
import { AddTransaction } from "./add-transaction";
import { TransactionTable, type TransactionView } from "./transaction-table";

export const metadata = { title: "Transactions" };

const FILTERS = [
  { id: "toutes", label: "Toutes" },
  { id: "a-categoriser", label: "À catégoriser" },
  { id: "recettes", label: "Recettes" },
  { id: "charges", label: "Charges" },
  { id: "ignorees", label: "Ignorées" },
] as const;

type FilterId = (typeof FILTERS)[number]["id"];

function matches(filter: FilterId, item: { amount: number; account: string | null }): boolean {
  switch (filter) {
    case "a-categoriser":
      return item.account === null;
    case "recettes":
      return item.amount > 0 && item.account !== null && item.account !== IGNORED_ACCOUNT;
    case "charges":
      return item.amount < 0 && item.account !== null && item.account !== IGNORED_ACCOUNT;
    case "ignorees":
      return item.account === IGNORED_ACCOUNT;
    default:
      return true;
  }
}

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<{ filtre?: string; q?: string }> }) {
  const params = await searchParams;
  const { workspace } = await requireComputed();
  const filter = (FILTERS.find((item) => item.id === params.filtre)?.id ?? "toutes") as FilterId;
  const query = (params.q ?? "").trim().toLowerCase();
  const all = workspace.transactions;
  const counts = Object.fromEntries(FILTERS.map((item) => [item.id, all.filter((row) => matches(item.id, row)).length])) as Record<FilterId, number>;
  const rows: TransactionView[] = all
    .filter((row) => matches(filter, row) && (!query || row.label.toLowerCase().includes(query) || row.note.toLowerCase().includes(query)))
    .map((row) => ({
      id: row.id,
      date: row.date,
      label: row.label,
      amount: row.amount,
      account: row.account,
      note: row.note,
      piece: row.piece,
      source: row.source,
      groupId: row.groupId,
      sourceAmount: row.sourceAmount,
    }));
  const inflow = rows.reduce((acc, row) => acc + (row.amount > 0 ? row.amount : 0), 0);
  const outflow = rows.reduce((acc, row) => acc + (row.amount < 0 ? row.amount : 0), 0);

  return (
    <div>
      <PageHeader title="Transactions" info="Lignes du relevé bancaire professionnel, signées du point de vue de la banque : positif = encaissement, négatif = décaissement. Chaque ligne reçoit un compte du plan comptable LMNP ; les lignes sans compte sont exclues du calcul.">
        <AddTransaction start={workspace.year.startDate} end={workspace.year.endDate} />
        <ButtonLink href="/transactions/import" variant="primary">
          <UploadIcon /> Importer un relevé
        </ButtonLink>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className={pillListClass()}>
          {FILTERS.map((item) => (
            <Link
              key={item.id}
              href={item.id === "toutes" ? "/transactions" : `/transactions?filtre=${item.id}`}
              aria-current={filter === item.id ? "page" : undefined}
              className={pillItemClass(filter === item.id)}
            >
              {item.label}
              <span
                className={cx(
                  "num text-xs",
                  item.id === "a-categoriser" && counts[item.id] > 0 ? (filter === item.id ? "text-[#f3c86b]" : "text-warning") : filter === item.id ? "text-white/60" : "text-ink-4",
                )}
              >
                {counts[item.id]}
              </span>
            </Link>
          ))}
        </div>
        <form className="flex items-center gap-2" action="/transactions">
          {filter !== "toutes" ? <input type="hidden" name="filtre" value={filter} /> : null}
          <input name="q" defaultValue={params.q ?? ""} placeholder="Rechercher" aria-label="Rechercher un libellé" className="field h-10 w-56 rounded-full! bg-card! px-4! shadow-soft" />
        </form>
      </div>

      <Card>
        <TransactionTable rows={rows} />
        <footer className="flex flex-wrap items-center justify-end gap-6 border-t border-line px-5 py-3 text-sm">
          <span className="text-ink-3">
            {rows.length} ligne{rows.length > 1 ? "s" : ""}
          </span>
          <span className="num text-positive">{formatEuros(inflow, { sign: true })}</span>
          <span className="num text-negative">{formatEuros(outflow, { sign: true })}</span>
        </footer>
      </Card>
    </div>
  );
}
