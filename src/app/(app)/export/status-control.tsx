"use client";

import { useTransition } from "react";
import { setStatus } from "@/app/actions/settings";
import { cx } from "@/components/ui";

const STATUSES = [
  { id: "brouillon", label: "Brouillon" },
  { id: "verifie", label: "Vérifié" },
  { id: "declare", label: "Déclaré" },
] as const;

export function StatusControl({ current, blocked }: { current: string; blocked: boolean }) {
  const [pending, start] = useTransition();
  return (
    <div className="grid grid-cols-3 gap-1 rounded-card border border-line bg-canvas p-1" role="radiogroup" aria-label="Statut de l'exercice">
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
              "rounded-[4px] py-1.5 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40",
              current === status.id ? "bg-card font-medium text-ink shadow-[0_0_0_1px_var(--color-line)]" : "text-ink-3 hover:text-ink",
            )}
          >
            {status.label}
          </button>
        );
      })}
    </div>
  );
}
