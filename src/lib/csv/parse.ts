/** Lecture de relevés bancaires CSV : encodage, séparateur, guillemets RFC 4180. */

export type Encoding = "utf-8" | "windows-1252" | "utf-16le";
export type Separator = ";" | "," | "\t" | "|";

export const SEPARATORS: Separator[] = [";", ",", "\t", "|"];

export function decodeBytes(bytes: Uint8Array): { text: string; encoding: Encoding } {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { text: new TextDecoder("utf-16le").decode(bytes.subarray(2)), encoding: "utf-16le" };
  }
  const body = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(3) : bytes;
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(body), encoding: "utf-8" };
  } catch {
    return { text: new TextDecoder("windows-1252").decode(body), encoding: "windows-1252" };
  }
}

/** Découpe un texte CSV en lignes de cellules. Les guillemets protègent séparateurs et retours. */
export function parseCsv(text: string, separator: Separator): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else quoted = false;
      } else cell += char;
      continue;
    }
    if (char === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (char === separator) {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows
    .map((cells) => cells.map((value) => value.trim()))
    .filter((cells) => cells.some((value) => value !== ""));
}

/** Le séparateur qui donne le nombre de colonnes le plus stable (et supérieur à 1). */
export function detectSeparator(text: string): Separator {
  const sample = text.split(/\r?\n/).filter((line) => line.trim()).slice(0, 30).join("\n");
  let best: { separator: Separator; score: number } = { separator: ";", score: -1 };
  for (const separator of SEPARATORS) {
    const rows = parseCsv(sample, separator);
    const counts = rows.map((cells) => cells.length);
    const frequency = new Map<number, number>();
    for (const count of counts) frequency.set(count, (frequency.get(count) ?? 0) + 1);
    let mode = 1;
    let modeCount = 0;
    for (const [count, times] of frequency) if (count > 1 && (times > modeCount || (times === modeCount && count > mode))) [mode, modeCount] = [count, times];
    if (mode <= 1) continue;
    const score = modeCount * 100 + mode;
    if (score > best.score) best = { separator, score };
  }
  return best.separator;
}
