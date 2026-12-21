/**
 * Amortissement linéaire au prorata des jours réels.
 * Même formule que le moteur Python v1 : cumul arrondi moitié vers le haut,
 * dotation d'une période = écart de deux cumuls. La somme des dotations
 * retrouve donc exactement la base en fin de plan.
 */
import { addDays, addMonths, maxDate, minDate, toDays, type ISODate } from "./dates";
import type { Cents } from "./money";

export interface DepreciablePlan {
  base: Cents;
  durationMonths: number;
  serviceDate: ISODate;
}

export function planEnd(plan: Pick<DepreciablePlan, "durationMonths" | "serviceDate">): ISODate {
  return addDays(addMonths(plan.serviceDate, plan.durationMonths), -1);
}

function roundedShare(base: Cents, days: number, totalDays: number): Cents {
  const numerator = 2n * BigInt(base) * BigInt(days) + BigInt(totalDays);
  return Number(numerator / (2n * BigInt(totalDays)));
}

export function isDepreciable(plan: DepreciablePlan): boolean {
  return plan.durationMonths > 0 && plan.base > 0;
}

/** Dotation de la fenêtre [start, end], en centimes. 0 si la fenêtre ne recoupe pas le plan. */
export function dotation(plan: DepreciablePlan, start: ISODate, end: ISODate): Cents {
  if (!isDepreciable(plan)) return 0;
  const last = planEnd(plan);
  const from = maxDate(start, plan.serviceDate);
  const to = minDate(end, last);
  if (from > to) return 0;
  const service = toDays(plan.serviceDate);
  const totalDays = toDays(last) - service + 1;
  const beforeDays = Math.max(0, toDays(from) - service);
  const endDays = Math.min(totalDays, toDays(to) - service + 1);
  return roundedShare(plan.base, endDays, totalDays) - roundedShare(plan.base, beforeDays, totalDays);
}

/** Cumul des dotations avant le jour `start` (amortissements antérieurs). */
export function cumulativeBefore(plan: DepreciablePlan, start: ISODate): Cents {
  if (!isDepreciable(plan) || start <= plan.serviceDate) return 0;
  return dotation(plan, plan.serviceDate, addDays(start, -1));
}

export interface ScheduleRow {
  year: number;
  start: ISODate;
  end: ISODate;
  opening: Cents;
  dotation: Cents;
  closing: Cents;
  net: Cents;
}

/** Tableau d'amortissement par exercice civil, de la mise en service à la fin du plan. */
export function schedule(plan: DepreciablePlan): ScheduleRow[] {
  if (!isDepreciable(plan)) return [];
  const rows: ScheduleRow[] = [];
  const last = planEnd(plan);
  const firstYear = Number(plan.serviceDate.slice(0, 4));
  const lastYear = Number(last.slice(0, 4));
  let cumulative = 0;
  for (let year = firstYear; year <= lastYear; year += 1) {
    const start = maxDate(`${year}-01-01`, plan.serviceDate);
    const end = minDate(`${year}-12-31`, last);
    const amount = dotation(plan, start, end);
    rows.push({
      year,
      start,
      end,
      opening: cumulative,
      dotation: amount,
      closing: cumulative + amount,
      net: plan.base - cumulative - amount,
    });
    cumulative += amount;
  }
  return rows;
}

/** Répartit une base selon des quotes-parts en dix-millièmes, reliquat sur le dernier poste. */
export function splitBase(base: Cents, ratios: readonly number[]): Cents[] {
  if (!Number.isSafeInteger(base) || base < 0) {
    throw new RangeError("La base amortissable est un nombre de centimes positif.");
  }
  const total = ratios.reduce((acc, ratio) => acc + ratio, 0);
  const parts = ratios.map((ratio) => Math.floor((base * ratio) / 10_000));
  if (parts.length > 0 && total === 10_000) {
    parts[parts.length - 1]! += base - parts.reduce((acc, part) => acc + part, 0);
  }
  return parts;
}
