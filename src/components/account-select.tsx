import type { ComponentProps } from "react";
import { TRANSACTION_ACCOUNTS } from "@/lib/engine/accounts";
import { IGNORED_ACCOUNT } from "@/lib/engine/types";
import { cx } from "./ui";

const GROUPS = [
  { kind: "recette", label: "Recettes" },
  { kind: "charge", label: "Charges" },
  { kind: "financement", label: "Financement" },
] as const;

export function AccountOptions({ direction }: { direction?: "in" | "out" }) {
  return (
    <>
      <option value="">À catégoriser</option>
      {GROUPS.filter((group) => !(direction === "in" && group.kind === "charge") && !(direction === "out" && group.kind === "recette")).map((group) => (
        <optgroup key={group.kind} label={group.label}>
          {TRANSACTION_ACCOUNTS.filter((item) => item.kind === group.kind).map((item) => (
            <option key={item.number} value={item.number}>
              {item.number.slice(0, 3)} · {item.label}
            </option>
          ))}
        </optgroup>
      ))}
      <optgroup label="Autre">
        <option value={IGNORED_ACCOUNT}>Ignorer (perso ou achat immobilisé)</option>
      </optgroup>
    </>
  );
}

export function AccountSelect({ direction, className, ...props }: ComponentProps<"select"> & { direction?: "in" | "out" }) {
  return (
    <select className={cx("field", className)} {...props}>
      <AccountOptions direction={direction} />
    </select>
  );
}
