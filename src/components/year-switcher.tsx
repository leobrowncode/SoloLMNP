"use client";

import { useTransition } from "react";
import { selectYear } from "@/app/actions/settings";

export function YearSwitcher({ years, current }: { years: { id: number; year: number }[]; current: number }) {
  const [pending, start] = useTransition();
  if (years.length < 2) return <span className="num text-sm font-medium text-ink">{years[0]?.year}</span>;
  return (
    <select
      aria-label="Exercice"
      className="num h-8 rounded-card border border-line bg-card px-2 text-sm font-medium text-ink"
      value={current}
      disabled={pending}
      onChange={(event) => start(() => selectYear(Number(event.target.value)))}
    >
      {years.map((item) => (
        <option key={item.id} value={item.id}>
          {item.year}
        </option>
      ))}
    </select>
  );
}
