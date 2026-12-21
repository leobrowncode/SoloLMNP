import { describe, expect, it } from "vitest";
import { computeYear } from "@/lib/engine/build";
import { FEC_COLUMNS, fecDescription, fecFilename, fecText } from "@/lib/engine/fec";
import { validateFec } from "@/lib/engine/fec-validate";
import type { YearInput } from "@/lib/engine/types";

const input: YearInput = {
  siren: "912345675",
  year: 2026,
  start: "2026-01-01",
  end: "2026-12-31",
  activityStart: "2024-09-01",
  opening: { bank: 823_098, loan: 24_216_438, deposits: 0 },
  assets: [
    { key: "terrain", label: "Terrain", category: "terrain", account: "211000", depreciationAccount: null, gross: 4_020_000, durationMonths: 0, serviceDate: "2024-09-01" },
    { key: "gros_oeuvre", label: "Gros oeuvre", category: "gros_oeuvre", account: "213000", depreciationAccount: "281300", gross: 9_896_000, durationMonths: 480, serviceDate: "2024-09-01" },
  ],
  transactions: [
    { id: "1", date: "2026-01-03", label: "Loyer =HYPERLINK(1)", amount: 59_500, account: "706000" },
    { id: "2", date: "2026-01-05", label: "Echeance pret\tcapital", amount: -51_000, account: "164000" },
    { id: "3", date: "2026-01-05", label: "Echeance pret interets", amount: -76_176, account: "661000" },
  ],
  carry: { depreciation: [], deficits: [] },
};

describe("FEC", () => {
  const result = computeYear(input);
  const lines = result.fec.content.split("\r\n");

  it("a 18 zones, un en-tête A47 A-1, des CR LF et un nom normé", () => {
    expect(lines[0]).toBe(FEC_COLUMNS.join("\t"));
    expect(FEC_COLUMNS).toHaveLength(18);
    expect(lines.at(-1)).toBe("");
    for (const line of lines.slice(1, -1)) expect(line.split("\t")).toHaveLength(18);
    expect(result.fec.filename).toBe("912345675FEC20261231.txt");
    expect(fecFilename("912345675", "2026-12-31")).toBe("912345675FEC20261231.txt");
  });

  it("numérote les écritures de façon continue et chronologique, chacune équilibrée", () => {
    expect(result.fec.report.valid).toBe(true);
    const numbers = [...new Set(lines.slice(1, -1).map((line) => Number(line.split("\t")[2])))];
    expect(numbers).toEqual(numbers.map((_, index) => index + 1));
    expect(result.fec.report.totalDebit).toBe(result.fec.report.totalCredit);
  });

  it("neutralise formules et tabulations dans les libellés", () => {
    expect(fecText("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(fecText("-12,50")).toBe("-12,50");
    expect(fecText("-abc")).toBe("'-abc");
    expect(result.fec.content).toContain("Echeance pret capital");
    expect(result.fec.content).not.toMatch(/\t=/);
  });

  it("encode en UTF-8 sans BOM", () => {
    const bytes = new TextEncoder().encode(result.fec.content);
    expect(bytes[0]).not.toBe(0xef);
    expect(validateFec(bytes, input.start, input.end).valid).toBe(true);
  });

  it("rejette un FEC déséquilibré, mal découpé ou mal numéroté", () => {
    const header = FEC_COLUMNS.join("\t");
    const line = (num: string, debit: string, credit: string, date = "20260105") =>
      ["BQ", "Banque", num, date, "512000", "Banque", "", "", "P1", date, "Libellé", debit, credit, "", "", date, "", ""].join("\t");
    const unbalanced = [header, line("1", "10,00", "0,00"), line("1", "0,00", "9,99")].join("\r\n") + "\r\n";
    expect(validateFec(unbalanced, "2026-01-01", "2026-12-31").blocking.map((item) => item.code)).toContain("DESEQUILIBRE");
    const gap = [header, line("1", "10,00", "0,00"), line("1", "0,00", "10,00"), line("3", "5,00", "0,00"), line("3", "0,00", "5,00")].join("\r\n") + "\r\n";
    expect(validateFec(gap, "2026-01-01", "2026-12-31").blocking.map((item) => item.code)).toContain("NUMEROTATION");
    const backwards = [header, line("1", "1,00", "0,00", "20260210"), line("1", "0,00", "1,00", "20260210"), line("2", "1,00", "0,00"), line("2", "0,00", "1,00")].join("\r\n") + "\r\n";
    expect(validateFec(backwards, "2026-01-01", "2026-12-31").blocking.map((item) => item.code)).toContain("ORDRE");
    const lf = [header, line("1", "1,00", "0,00"), line("1", "0,00", "1,00")].join("\n") + "\n";
    expect(validateFec(lf, "2026-01-01", "2026-12-31").blocking.map((item) => item.code)).toContain("SEPARATEUR");
    const short = [header, "BQ\tBanque"].join("\r\n") + "\r\n";
    expect(validateFec(short, "2026-01-01", "2026-12-31").blocking.map((item) => item.code)).toContain("COLONNES");
    const outside = [header, line("1", "1,00", "0,00", "20270101"), line("1", "0,00", "1,00", "20270101")].join("\r\n") + "\r\n";
    expect(validateFec(outside, "2026-01-01", "2026-12-31").blocking.map((item) => item.code)).toContain("HORS_EXERCICE");
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(header + "\r\n")]);
    expect(validateFec(bom, "2026-01-01", "2026-12-31").blocking.map((item) => item.code)).toContain("BOM");
  });

  it("produit la notice descriptive des 18 zones", () => {
    const text = fecDescription({ filename: result.fec.filename, siren: "912345675", start: input.start, end: input.end, entryCount: 4, lineCount: 9, sha256: "abc" });
    for (const column of FEC_COLUMNS) expect(text).toContain(`${column} :`);
    expect(text).toContain("du 01/01/2026 au 31/12/2026");
  });
});
