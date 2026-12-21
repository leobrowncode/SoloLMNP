"use client";

import { useTransition } from "react";
import { setStatus } from "@/app/actions/settings";
import { cx, pillItemClass, pillListClass } from "@/components/ui";

const STATUSES = [
  { id: "brouillon", label: "Brouillon" },
  { id: "verifie", label: "Vérifié" },
  { id: "declare", label: "Déclaré" },
] as const;

export function StatusControl({ current, blocked }: { current: string; blocked: boolean }) {
  const [pending, start] = useTransition();
  return (
    <div className={cx(pillListClass("canvas"), "grid grid-cols-3")} role="radiogroup" aria-label="Statut de l'exercice">
      {STATUSES.map((status) => {
        const disabled = pending || (blocked && status.id !== "brouillon");
        return (
          <button
            key={status.id}
            type="button"
            role="radio"
            aria-checked={current === status.id}
            disabled={disabled}
            onClick={() => start(async () => void (await setStatus(status.id)))}
            className={cx(
              pillItemClass(current === status.id),
              "disabled:cursor-not-allowed disabled:opacity-40",
            )}
          >
            {status.label}
          </button>
        );
      })}
    </div>
  );
}
