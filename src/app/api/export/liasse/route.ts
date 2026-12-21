import { download, exportContext, liasseCsv } from "@/lib/exports";

export async function GET() {
  const context = await exportContext();
  if (context instanceof Response) return context;
  return download(liasseCsv(context.result), `liasse-${context.workspace.year.year}.csv`, "text/csv; charset=utf-8");
}
