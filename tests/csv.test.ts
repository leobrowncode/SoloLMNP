import { describe, expect, it } from "vitest";
import { guessMapping, mapRows, markDuplicates, parseBankDate, readBankFile, readBankText } from "@/lib/csv/bank";
import { categorize } from "@/lib/csv/categorize";
import { decodeBytes, detectSeparator, parseCsv } from "@/lib/csv/parse";

function windows1252(text: string): Uint8Array {
  return Uint8Array.from([...text].map((char) => {
    const code = char.charCodeAt(0);
    if (code === 0x20ac) return 0x80;
    if (code > 0xff) throw new Error(char);
    return code;
  }));
}

const CREDIT_AGRICOLE = [
  "Téléchargement du 15/12/2026;;;;",
  "Compte de dépôt n° 12345678901;;;;",
  ";;;;",
  "Date;Libellé;Débit euros;Crédit euros;",
  '03/12/2026;"VIR SEPA LOYER DEC CHAMBRE 1";;595,00;',
  '05/12/2026;"PRLV ECHEANCE PRET 0012345";1 292,59;;',
  '12/12/2026;"PRLV EDF CLIENT 456; FACTURE";142,00;;',
  '18/12/2026;"CB AMAZON MKTP";23,90;;',
].join("\r\n");

describe("lecture des fichiers", () => {
  it("détecte l'encodage Windows-1252 et UTF-8 avec BOM", () => {
    const legacy = decodeBytes(windows1252("Date;Libellé;Débit\r\n"));
    expect(legacy.encoding).toBe("windows-1252");
    expect(legacy.text).toContain("Libellé");
    const bom = decodeBytes(new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode("Date;Libellé")]));
    expect(bom.encoding).toBe("utf-8");
    expect(bom.text.startsWith("Date")).toBe(true);
  });

  it("détecte le séparateur", () => {
    expect(detectSeparator("a;b;c\n1;2;3")).toBe(";");
    expect(detectSeparator("a,b,c\n1,2,3")).toBe(",");
    expect(detectSeparator("a\tb\tc\n1\t2\t3")).toBe("\t");
    expect(detectSeparator('date,libelle,montant\n2026-01-01,"Loyer; janvier",595.00')).toBe(",");
  });

  it("respecte les guillemets", () => {
    expect(parseCsv('a;"b;c";"d ""e"""\n', ";")).toEqual([["a", "b;c", 'd "e"']]);
  });

  it("trouve l'en-tête après le préambule de la banque et lit débit / crédit", () => {
    const table = readBankFile(windows1252(CREDIT_AGRICOLE));
    expect(table.encoding).toBe("windows-1252");
    expect(table.separator).toBe(";");
    expect(table.headers.slice(0, 4)).toEqual(["Date", "Libellé", "Débit euros", "Crédit euros"]);
    const mapping = guessMapping(table.headers, table.rows);
    expect(mapping).toMatchObject({ date: 0, label: 1, amount: -1, debit: 2, credit: 3 });
    const rows = mapRows(table, mapping);
    expect(rows.map((row) => [row.date, row.amount])).toEqual([
      ["2026-12-03", 59_500],
      ["2026-12-05", -129_259],
      ["2026-12-12", -14_200],
      ["2026-12-18", -2_390],
    ]);
    expect(rows[2]!.label).toBe("PRLV EDF CLIENT 456; FACTURE");
    expect(rows.every((row) => row.errors.length === 0)).toBe(true);
  });

  it("lit une colonne de montant signée et signale les lignes illisibles", () => {
    const table = readBankText("Date opération,Date valeur,Libellé,Montant\n2026-01-03,2026-01-04,Loyer,595.00\n32/01/2026,,Erreur,abc\n");
    const mapping = guessMapping(table.headers, table.rows);
    expect(mapping).toMatchObject({ date: 0, label: 2, amount: 3 });
    const rows = mapRows(table, mapping);
    expect(rows[0]).toMatchObject({ date: "2026-01-03", amount: 59_500, errors: [] });
    expect(rows[1]!.errors).toEqual(["Date illisible", "Montant illisible"]);
  });

  it.each([
    ["03/12/2026", "2026-12-03"],
    ["3/2/26", "2026-02-03"],
    ["2026-02-03", "2026-02-03"],
    ["03.02.2026", "2026-02-03"],
    ["29/02/2026", null],
  ])("lit la date %s", (text, iso) => {
    expect(parseBankDate(text)).toBe(iso);
  });
});

describe("doublons et catégories", () => {
  it("compte les doublons par multiplicité date et montant", () => {
    const rows = [
      { date: "2026-01-03", amount: 59_500 },
      { date: "2026-01-03", amount: 59_500 },
      { date: "2026-01-03", amount: 59_500 },
      { date: "2026-01-05", amount: -129_259 },
    ];
    const existing = [
      { date: "2026-01-03", amount: 59_500 },
      { date: "2026-01-03", amount: 59_500 },
    ];
    expect(markDuplicates(rows, existing)).toEqual([true, true, false, false]);
  });

  it.each([
    ["VIR SEPA LOYER DEC CHAMBRE 1", 59_500, "706000"],
    ["PRLV ECHEANCE PRET 0012345", -129_259, "164000"],
    ["PRLV EDF CLIENT 456", -14_200, "606100"],
    ["PRLV SUEZ EAU T4", -8_450, "606100"],
    ["PRLV FREE MOBILE BOX", -2_999, "626000"],
    ["PRLV DGFIP TAXE FONCIERE", -151_200, "635120"],
    ["PRLV DGFIP CFE 2026", -38_200, "635110"],
    ["CB AMAZON MKTP", -2_390, "606300"],
    ["FRAIS TENUE DE COMPTE", -800, "627000"],
    ["VIR DEPOT DE GARANTIE", 59_500, "165000"],
    ["CB BUREAU VALLEE", -1_000, null],
  ])("catégorise %s", (label, amount, accountNumber) => {
    expect(categorize(label, amount)).toBe(accountNumber);
  });

  it("donne la priorité aux règles de l'utilisateur", () => {
    expect(categorize("VIR SEPA LOYER DEC", 59_500, [{ pattern: "loyer dec", account: "708000", direction: "in" }])).toBe("708000");
  });
});
