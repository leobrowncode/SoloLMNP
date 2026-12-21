"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon } from "./icons";
import { cx } from "./ui";

export function CopyValue({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Copier ${label}`}
      title="Copier"
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1200);
      }}
      className={cx("rounded-full p-1.5 transition-colors", copied ? "text-positive" : "text-ink-4 hover:bg-canvas hover:text-ink")}
    >
      {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
    </button>
  );
}
