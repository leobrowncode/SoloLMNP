import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { formatEuros, type Cents } from "@/lib/engine/money";
import { InfoIcon } from "./icons";

export function cx(...values: (string | false | null | undefined)[]): string {
  return values.filter(Boolean).join(" ");
}

export function Card({ children, className, ...props }: ComponentProps<"section">) {
  return (
    <section className={cx("rounded-card bg-card shadow-soft", className)} {...props}>
      {children}
    </section>
  );
}

export function CardHeader({ title, info, action, className }: { title: ReactNode; info?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <header className={cx("flex min-h-14 items-center justify-between gap-3 px-5 pt-4 pb-2 last:pb-4", className)}>
      <h2 className="flex items-center gap-1.5 text-[15px] font-semibold tracking-tight text-ink">
        {title}
        {info ? <InfoTip>{info}</InfoTip> : null}
      </h2>
      {action ? <div className="flex items-center gap-2">{action}</div> : null}
    </header>
  );
}

export function PageHeader({ title, info, children }: { title: string; info?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <h1 className="flex items-center gap-2 text-3xl font-semibold tracking-tight text-ink sm:text-[34px]">
        {title}
        {info ? <InfoTip>{info}</InfoTip> : null}
      </h1>
      {children ? <div className="soft-stagger flex flex-wrap items-center gap-2">{children}</div> : null}
    </div>
  );
}

export function InfoTip({ children, align = "center", label = "Explication" }: { children: ReactNode; align?: "center" | "start" | "end"; label?: string }) {
  const position = { center: "left-1/2 -translate-x-1/2", start: "left-0", end: "right-0" }[align];
  return (
    <span className="group/tip relative inline-flex align-middle font-normal">
      <button type="button" aria-label={label} className="inline-flex rounded-full text-ink-4 transition-colors hover:text-ink-2 focus-visible:text-ink-2">
        <InfoIcon size={15} />
      </button>
      <span
        role="tooltip"
        className={cx(
          "pointer-events-none invisible absolute top-full z-40 mt-2 w-80 max-w-[80vw] translate-y-1 rounded-soft-sm bg-card p-3.5 text-left text-xs leading-relaxed font-normal tracking-normal whitespace-normal text-ink-2 opacity-0 shadow-soft-hover transition-[opacity,translate] duration-200 ease-out group-focus-within/tip:visible group-focus-within/tip:translate-y-0 group-focus-within/tip:opacity-100 group-hover/tip:visible group-hover/tip:translate-y-0 group-hover/tip:opacity-100 motion-reduce:transition-none",
          position,
        )}
      >
        {children}
      </span>
    </span>
  );
}

type Variant = "primary" | "secondary" | "ghost" | "danger";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-ink text-white shadow-soft hover:bg-ink-2",
  secondary: "bg-card text-ink shadow-soft hover:bg-[#fafbfc] hover:shadow-soft-hover",
  ghost: "bg-transparent text-ink-2 hover:bg-canvas hover:text-ink",
  danger: "bg-card text-negative shadow-soft hover:bg-negative-soft",
};

export function buttonClass(variant: Variant = "secondary", size: "sm" | "md" = "md"): string {
  return cx(
    "inline-flex items-center justify-center gap-1.5 rounded-full font-medium whitespace-nowrap transition-[background-color,box-shadow,scale] duration-200 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 motion-reduce:transition-none",
    size === "md" ? "h-10 px-4 text-sm" : "h-8 px-3 text-xs",
    VARIANTS[variant],
  );
}

export function Button({ variant, size, className, ...props }: ComponentProps<"button"> & { variant?: Variant; size?: "sm" | "md" }) {
  return <button type="button" className={cx(buttonClass(variant, size), className)} {...props} />;
}

export function ButtonLink({ variant, size, className, ...props }: ComponentProps<typeof Link> & { variant?: Variant; size?: "sm" | "md" }) {
  return <Link className={cx(buttonClass(variant, size), className)} {...props} />;
}

type Tone = "neutral" | "accent" | "positive" | "negative" | "warning";

const TONES: Record<Tone, string> = {
  neutral: "bg-[#eceef2] text-ink-2",
  accent: "bg-accent-soft text-accent",
  positive: "bg-positive-soft text-positive",
  negative: "bg-negative-soft text-negative",
  warning: "bg-warning-soft text-warning",
};

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap", TONES[tone], className)}>{children}</span>;
}

export function Amount({ value, signed = false, colored = false, className }: { value: Cents; signed?: boolean; colored?: boolean; className?: string }) {
  return (
    <span className={cx("num whitespace-nowrap", colored && value > 0 && "text-positive", colored && value < 0 && "text-negative", className)}>
      {formatEuros(value, { sign: signed })}
    </span>
  );
}

export function Row({ label, value, info, strong, muted }: { label: ReactNode; value: ReactNode; info?: ReactNode; strong?: boolean; muted?: boolean }) {
  return (
    <div className={cx("flex items-baseline justify-between gap-4 py-2 text-sm", strong && "font-medium text-ink", muted ? "text-ink-3" : "text-ink-2")}>
      <span className="flex items-center gap-1.5">
        {label}
        {info ? <InfoTip>{info}</InfoTip> : null}
      </span>
      <span className={cx("text-right", strong && "text-ink")}>{value}</span>
    </div>
  );
}

export function Field({ label, info, children, className, hint }: { label: string; info?: ReactNode; children: ReactNode; className?: string; hint?: ReactNode }) {
  return (
    <label className={cx("flex flex-col gap-1.5", className)}>
      <span className="flex items-center gap-1.5 text-xs font-medium text-ink-3">
        {label}
        {info ? <InfoTip align="start">{info}</InfoTip> : null}
        {hint ? <span className="ml-auto font-normal text-ink-4">{hint}</span> : null}
      </span>
      {children}
    </label>
  );
}

/** Pastilles d'un choix exclusif : la pilule blanche porte des pilules, l'active est noire. */
export function pillListClass(surface: "canvas" | "card" = "card"): string {
  return cx("flex max-w-full gap-1 overflow-x-auto rounded-full p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", surface === "card" ? "bg-card shadow-soft" : "bg-canvas");
}

export function pillItemClass(active: boolean): string {
  return cx(
    "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 text-sm whitespace-nowrap transition-colors duration-200 motion-reduce:transition-none",
    active ? "bg-ink font-medium text-white" : "text-ink-3 hover:bg-canvas hover:text-ink",
  );
}

/** Bouton icône rond, pour les actions de ligne. */
export function iconButtonClass(tone: "neutral" | "danger" = "neutral"): string {
  return cx(
    "inline-flex size-8 items-center justify-center rounded-full text-ink-3 transition-colors disabled:opacity-30",
    tone === "danger" ? "hover:bg-negative-soft hover:text-negative" : "hover:bg-canvas hover:text-ink",
  );
}

export function BrandMark({ size = "md" }: { size?: "md" | "lg" }) {
  return (
    <span aria-hidden className={cx("flex shrink-0 items-center justify-center rounded-full bg-ink text-white shadow-soft", size === "lg" ? "size-12" : "size-9")}>
      <svg viewBox="0 0 20 20" fill="none" className={size === "lg" ? "size-5" : "size-4"}>
        <path d="M3.5 9 10 3.5 16.5 9M5.5 7.5V16h9V7.5M8.5 16v-4h3v4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="px-5 py-10 text-center text-sm text-ink-3">{children}</div>;
}
