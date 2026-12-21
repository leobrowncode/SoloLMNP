import { download, exportContext } from "@/lib/exports";

export async function GET() {
  const context = await exportContext();
  if (context instanceof Response) return context;
  const { workspace } = context;
  const payload = {
    format: "sololmnp-dossier",
    version: 2,
    exportedAt: new Date().toISOString(),
    property: workspace.property,
    fiscalYear: workspace.year,
    carryforwards: workspace.carries,
    assets: workspace.assets,
    transactions: workspace.transactions,
    rules: workspace.rules,
  };
  return download(JSON.stringify(payload, null, 2), `sololmnp-${workspace.year.year}.json`, "application/json; charset=utf-8");
}
