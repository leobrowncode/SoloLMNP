import { asc } from "drizzle-orm";
import { CopyValue } from "@/components/copy-value";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { getDb } from "@/lib/db/client";
import { categoryRules } from "@/lib/db/schema";
import { resourceUrl } from "@/lib/mcp/oauth";
import { requestOrigin } from "@/lib/mcp/origin";
import { requireComputed } from "@/lib/workspace";
import { CarryEditor, NextYearButton, PropertyForm, RulesEditor, YearForm } from "./forms";

export const metadata = { title: "Paramètres" };

export default async function SettingsPage() {
  const { workspace } = await requireComputed();
  const rules = await (await getDb()).select().from(categoryRules).orderBy(asc(categoryRules.id));
  const { year } = workspace;
  const carries = (kind: string) => workspace.carries.filter((item) => item.kind === kind).map((item) => ({ originYear: item.originYear, amount: item.amount }));
  const latest = workspace.years[0]!.id === year.id;
  const connector = resourceUrl(await requestOrigin());

  return (
    <div className="space-y-4">
      <PageHeader title="Paramètres" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Bien" />
          <PropertyForm property={workspace.property} />
        </Card>
        <Card>
          <CardHeader title={`Exercice ${year.year}`} info="Exercice civil en LMNP : du 1er janvier au 31 décembre, ou du début d'activité au 31 décembre la première année. Les soldes d'ouverture reprennent la clôture de l'exercice précédent." />
          <YearForm key={year.id} year={year} />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Amortissements en stock (39 C)"
            info="Amortissements des exercices antérieurs non encore déduits, par année d'origine, tels qu'ils figurent dans le suivi de la dernière liasse déposée. Reportables sans limite de durée."
          />
          <CarryEditor key={`a-${year.id}`} kind="amortissement" items={carries("amortissement")} year={year.year} />
        </Card>
        <Card>
          <CardHeader
            title="Déficits reportables"
            info="Déficits BIC non professionnels restant à imputer, par année d'origine (cases 5GA à 5GJ de la dernière déclaration). Ils expirent au bout de dix ans."
          />
          <CarryEditor key={`d-${year.id}`} kind="deficit" items={carries("deficit")} year={year.year} />
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Connecteur Claude (MCP)"
          info="Dans Claude : Paramètres, Connecteurs, Ajouter un connecteur personnalisé, coller cette URL puis se connecter avec Google. Claude peut alors lire le dossier, répondre sur l'amortissement et les charges, et saisir transactions et immobilisations après accord. Claude Code : claude mcp add --transport http sololmnp suivi de l'URL."
        />
        <div className="flex items-center gap-2 px-5 py-3">
          <code className="num min-w-0 flex-1 truncate text-sm text-ink-2">{connector}</code>
          <CopyValue value={connector} label="l'URL du connecteur" />
        </div>
      </Card>

      <Card>
        <CardHeader title="Règles de catégorisation" info="Appliquées à l'import avant les règles par défaut : un libellé bancaire contenant le motif (sans tenir compte des accents ni de la casse) reçoit le compte choisi." />
        <RulesEditor rules={rules} />
      </Card>

      {latest ? (
        <Card>
          <CardHeader
            title="Exercice suivant"
            info="Crée l'exercice suivant : banque, emprunt et dépôts repris de la clôture, stocks 39 C et déficits reportés. L'exercice en cours reste modifiable ; ses reports ne sont pas recalculés ensuite."
            action={<NextYearButton next={year.year + 1} />}
          />
        </Card>
      ) : null}
    </div>
  );
}
