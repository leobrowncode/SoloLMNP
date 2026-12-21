import { download, exportContext } from "@/lib/exports";

export async function GET() {
  const context = await exportContext();
  if (context instanceof Response) return context;
  return download(context.result.fec.content, context.result.fec.filename, "text/plain; charset=utf-8");
}
