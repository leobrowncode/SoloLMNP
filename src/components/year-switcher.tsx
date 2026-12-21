"use client";

import { useTransition } from "react";
import { selectYear } from "@/app/actions/settings";

export function YearSwitcher({ years, current }: { years: { id: number; year: number }[]; current: number }) {
  const [pending, start] = useTransition();
  if (years.length < 2) return <span className="num inline-flex h-9 items-center rounded-full bg-card px-3.5 text-sm font-medium text-ink shadow-soft">{years[0]?.year}</span>;
  return (
    <select
      aria-label="Exercice"
      className="num pill-select h-9 cursor-pointer rounded-full bg-card pr-8 pl-3.5 text-sm font-medium text-ink shadow-soft focus:outline-none focus-visible:outline-2 focus-visible:outline-accent"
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
