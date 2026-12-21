/** Montants en centimes entiers. Aucun flottant dans les calculs. */
export type Cents = number;

export function assertCents(value: number, label = "montant"): Cents {
  if (!Number.isSafeInteger(value)) {
    throw new TypeError(`${label} : centimes entiers attendus, reçu ${value}.`);
  }
  return value;
}

export function sum(values: Iterable<Cents>): Cents {
  let total = 0;
  for (const value of values) total += value;
  return total;
}

const GROUP = "\u202f";

function groupDigits(whole: string): string {
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, GROUP);
}

/** "12 345,67 €" avec espace fine insécable. */
export function formatEuros(cents: Cents, options: { sign?: boolean; symbol?: boolean } = {}): string {
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100).toString();
  const fraction = (abs % 100).toString().padStart(2, "0");
  const sign = negative ? "-" : options.sign && cents > 0 ? "+" : "";
  const symbol = options.symbol === false ? "" : "\u00a0€";
  return `${sign}${groupDigits(whole)},${fraction}${symbol}`;
}

/** Arrondi à l'euro, moitié vers le haut en valeur absolue, comme sur EFI. */
export function roundToEuro(cents: Cents): number {
  const abs = Math.abs(cents);
  const euros = Math.floor((abs + 50) / 100);
  return cents < 0 ? -euros : euros;
}

export function formatWholeEuros(cents: Cents): string {
  const euros = roundToEuro(cents);
  const text = groupDigits(Math.abs(euros).toString());
  return `${euros < 0 ? "-" : ""}${text}`;
}

/** Format FEC : virgule décimale, sans signe ni séparateur de milliers. */
export function fecAmount(cents: Cents): string {
  const abs = Math.abs(cents);
  return `${Math.floor(abs / 100)},${(abs % 100).toString().padStart(2, "0")}`;
}

/**
 * Lit un montant saisi ou importé : "1 234,56", "-12,3", "1,234.56", "(45,00)", "+120 €".
 * Retourne null si illisible. Conversion par chaînes, sans flottant.
 */
export function parseAmount(input: string): Cents | null {
  let text = input.trim().replace(/[\s\u00a0\u202f'€]|EUR/gi, "");
  if (!text) return null;
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  if (text.endsWith("-")) {
    negative = !negative;
    text = text.slice(0, -1);
  }
  if (text.startsWith("-")) {
    negative = !negative;
    text = text.slice(1);
  } else if (text.startsWith("+")) {
    text = text.slice(1);
  }
  if (!/^[\d.,]+$/.test(text)) return null;
  const lastComma = text.lastIndexOf(",");
  const lastDot = text.lastIndexOf(".");
  let decimalIndex = -1;
  if (lastComma >= 0 && lastDot >= 0) {
    decimalIndex = Math.max(lastComma, lastDot);
  } else if (lastComma >= 0) {
    decimalIndex = text.length - lastComma - 1 <= 2 || text.indexOf(",") === lastComma ? lastComma : -1;
  } else if (lastDot >= 0) {
    const digitsAfter = text.length - lastDot - 1;
    decimalIndex = digitsAfter <= 2 && text.indexOf(".") === lastDot ? lastDot : -1;
  }
  let whole = text;
  let fraction = "";
  if (decimalIndex >= 0) {
    whole = text.slice(0, decimalIndex);
    fraction = text.slice(decimalIndex + 1);
  }
  whole = whole.replace(/[.,]/g, "");
  if (!/^\d*$/.test(whole) || !/^\d{0,2}$/.test(fraction)) return null;
  if (!whole && !fraction) return null;
  const cents = Number(whole || "0") * 100 + Number(fraction.padEnd(2, "0") || "0");
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}
