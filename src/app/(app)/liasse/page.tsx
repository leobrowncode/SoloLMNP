import Link from "next/link";
import { CopyValue } from "@/components/copy-value";
import { AlertIcon, CrossIcon } from "@/components/icons";
import { Card, CardHeader, cx, InfoTip, PageHeader } from "@/components/ui";
import { describeAccounts, type FormId } from "@/lib/engine/liasse";
import { formatEuros, formatWholeEuros, roundToEuro } from "@/lib/engine/money";
import { requireComputed } from "@/lib/workspace";

export const metadata = { title: "Liasse" };

const TABS: { id: FormId; label: string }[] = [
  { id: "2031", label: "2031" },
  { id: "2033-A", label: "2033-A" },
  { id: "2033-B", label: "2033-B" },
  { id: "2033-C", label: "2033-C" },
  { id: "2033-D", label: "2033-D" },
  { id: "2042-C-PRO", label: "2042-C-PRO" },
];

export default async function LiassePage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const { f } = await searchParams;
  const { workspace, result, error } = await requireComputed();
  if (!result) return <Card className="p-6 text-sm text-negative">Calcul impossible : {error}</Card>;
  const active = TABS.find((tab) => tab.id === f)?.id ?? "2033-B";
  const sheet = result.liasse.forms.find((form) => form.id === active)!;
  const issues = [...result.liasse.errors.map((item) => ({ ...item, error: true })), ...result.liasse.warnings.map((item) => ({ ...item, error: false }))];
  const year = workspace.year.year;

  return (
    <div>
      <PageHeader
        title={`Liasse ${year}`}
        info={`Feuille de recopie pour la déclaration en ligne (EFI, espace professionnel). Montants arrondis à l'euro le plus proche. Nomenclature des cases reprise du millésime 2025 : les formulaires des revenus ${year} ne sont pas encore publiés, vérifier les numéros sur le formulaire officiel au moment du dépôt.`}
      />

      {issues.length > 0 ? (
        <Card className="mb-4">
          <ul className="divide-y divide-line">
            {issues.map((issue) => (
              <li key={issue.code} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                {issue.error ? <CrossIcon size={15} className="text-negative" /> : <AlertIcon size={15} className="text-warning" />}
                {issue.message}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <div className="mb-4 flex flex-wrap gap-1 rounded-card border border-line bg-card p-1">
        {TABS.map((tab) => (
          <Link
            key={tab.id}
            href={`/liasse?f=${tab.id}`}
            className={cx("num rounded-[4px] px-3 py-1.5 text-sm transition-colors", active === tab.id ? "bg-accent-soft font-medium text-accent" : "text-ink-3 hover:text-ink")}
          >
            {tab.label}
          </Link>
        ))}
      </div>

      <Card>
        <CardHeader
          title={sheet.title}
          info={
            sheet.notes.length > 0 ? (
              <span className="block space-y-1.5">
                {sheet.notes.map((note) => (
                  <span key={note} className="block">
                    {note}
                  </span>
                ))}
              </span>
            ) : undefined
          }
          action={<span className="text-xs text-ink-4">Nomenclature 2025</span>}
        />
        {sheet.sections.map((section) => (
          <div key={section.title} className="border-b border-line last:border-b-0">
            <h3 className="bg-canvas px-5 py-2 text-xs font-medium text-ink-3">{section.title}</h3>
            <table className="w-full text-sm">
              <tbody>
                {section.rows.map((row) => (
                  <tr key={row.key} className={cx("border-t border-line first:border-t-0", row.total && "font-medium")}>
                    <td className="w-20 py-2 pl-5">
                      {row.box ? <span className="num inline-block min-w-11 rounded-[4px] border border-line bg-canvas px-1.5 py-px text-center text-xs text-ink-2">{row.box}</span> : null}
                    </td>
                    <td className="py-2 pr-3 text-ink-2">
                      <span className="inline-flex items-center gap-1.5">
                        {row.label}
                        {row.accounts && row.accounts.length > 0 ? <InfoTip label="Comptes">{`Comptes : ${describeAccounts(row.accounts)}. Montant exact : ${formatEuros(row.value)}.`}</InfoTip> : null}
                      </span>
                    </td>
                    <td className={cx("num w-40 py-2 text-right", row.value === 0 ? "text-ink-4" : "text-ink")}>{formatWholeEuros(row.value)}</td>
                    <td className="w-14 py-1 pr-4 text-right">{row.box ? <CopyValue value={String(roundToEuro(row.value))} label={`case ${row.box}`} /> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </Card>
    </div>
  );
}
