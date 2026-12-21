import { PageHeader } from "@/components/ui";
import { bankLines } from "@/lib/csv/bank";
import { requireComputed } from "@/lib/workspace";
import { ImportWizard } from "./import-wizard";

export const metadata = { title: "Import bancaire" };

export default async function ImportPage() {
  const { workspace } = await requireComputed();
  const existing = bankLines(workspace.transactions);
  return (
    <div>
      <PageHeader
        title="Importer un relevé"
        info="Export CSV du compte bancaire dédié à la location. Encodage (UTF-8, Windows-1252) et séparateur détectés automatiquement ; colonnes Débit / Crédit ou Montant signé. Une ligne déjà présente à la même date pour le même montant est marquée comme doublon et décochée."
      />
      <ImportWizard existing={existing} rules={workspace.rules} start={workspace.year.startDate} end={workspace.year.endDate} />
    </div>
  );
}
