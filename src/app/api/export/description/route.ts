import { descriptionText, download, exportContext } from "@/lib/exports";

export async function GET() {
  const context = await exportContext();
  if (context instanceof Response) return context;
  const name = context.result.fec.filename.replace(/\.txt$/, "-description.txt");
  return download(await descriptionText(context.workspace, context.result), name, "text/plain; charset=utf-8");
}
