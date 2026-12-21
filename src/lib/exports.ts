import "server-only";
import { AuthError, requireUser } from "@/lib/auth/server";
import type { YearResult } from "@/lib/engine/build";
import { fecDescription } from "@/lib/engine/fec";
import { formatEuros, roundToEuro } from "@/lib/engine/money";
import { getComputed, type Workspace } from "@/lib/workspace";

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function download(body: string, filename: string, type: string): Response {
  return new Response(body, {
    headers: {
      "content-type": type,
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
    },
  });
}

/** Contexte authentifié d'un export ; renvoie une réponse d'erreur sinon. */
export async function exportContext(): Promise<{ workspace: Workspace; result: YearResult } | Response> {
  try {
    await requireUser();
  } catch (error) {
    if (error instanceof AuthError) return Response.json({ error: error.message }, { status: 401 });
    throw error;
  }
  const computed = await getComputed();
  if (!computed) return Response.json({ error: "Aucun dossier" }, { status: 404 });
  if (!computed.result) return Response.json({ error: computed.error }, { status: 422 });
  return { workspace: computed.workspace, result: computed.result };
}

export async function descriptionText(workspace: Workspace, result: YearResult): Promise<string> {
  return fecDescription({
    filename: result.fec.filename,
    siren: result.input.siren,
    start: workspace.year.startDate,
    end: workspace.year.endDate,
    entryCount: result.fec.report.entryCount,
    lineCount: result.fec.report.lineCount,
    sha256: await sha256(result.fec.content),
  });
}

function csvCell(value: string): string {
  return /[;"\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function liasseCsv(result: YearResult): string {
  const lines = [["Formulaire", "Case", "Libellé", "Montant arrondi", "Montant exact"].join(";")];
  for (const form of result.liasse.forms) {
    for (const section of form.sections) {
      for (const row of section.rows) {
        lines.push([form.id, row.box ?? "", row.label, String(roundToEuro(row.value)), formatEuros(row.value, { symbol: false }).replace(/\s/g, "")].map(csvCell).join(";"));
      }
    }
  }
  return `\ufeff${lines.join("\r\n")}\r\n`;
}
