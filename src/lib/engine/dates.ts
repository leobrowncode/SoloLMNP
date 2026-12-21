/** Dates civiles ISO AAAA-MM-JJ, calculées en jours UTC pour éviter tout fuseau. */
export type ISODate = string;

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

export function parseISO(value: ISODate): { y: number; m: number; d: number } {
  const match = ISO.exec(value);
  if (!match) throw new RangeError(`Date AAAA-MM-JJ attendue : ${value}`);
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    throw new RangeError(`Date inexistante : ${value}`);
  }
  return { y, m, d };
}

export function isISODate(value: string): boolean {
  try {
    parseISO(value);
    return true;
  } catch {
    return false;
  }
}

export function toDays(value: ISODate): number {
  const { y, m, d } = parseISO(value);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

export function fromDays(days: number): ISODate {
  const date = new Date(days * DAY_MS);
  return [
    date.getUTCFullYear().toString().padStart(4, "0"),
    (date.getUTCMonth() + 1).toString().padStart(2, "0"),
    date.getUTCDate().toString().padStart(2, "0"),
  ].join("-");
}

export function addDays(value: ISODate, days: number): ISODate {
  return fromDays(toDays(value) + days);
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Même règle que le moteur Python : le jour est ramené au dernier jour du mois si besoin. */
export function addMonths(value: ISODate, months: number): ISODate {
  const { y, m, d } = parseISO(value);
  const index = m - 1 + months;
  const year = y + Math.floor(index / 12);
  const month = (((index % 12) + 12) % 12) + 1;
  const day = Math.min(d, daysInMonth(year, month));
  return `${year.toString().padStart(4, "0")}-${month.toString().padStart(2, "0")}-${day.toString().padStart(2, "0")}`;
}

export function maxDate(a: ISODate, b: ISODate): ISODate {
  return a > b ? a : b;
}

export function minDate(a: ISODate, b: ISODate): ISODate {
  return a < b ? a : b;
}

export function compact(value: ISODate): string {
  return value.replaceAll("-", "");
}

export function formatFrenchDate(value: ISODate): string {
  const { y, m, d } = parseISO(value);
  return `${d.toString().padStart(2, "0")}/${m.toString().padStart(2, "0")}/${y}`;
}

export function yearOf(value: ISODate): number {
  return parseISO(value).y;
}
