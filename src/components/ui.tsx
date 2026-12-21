import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { formatEuros, type Cents } from "@/lib/engine/money";
import { InfoIcon } from "./icons";

export function cx(...values: (string | false | null | undefined)[]): string {
  return values.filter(Boolean).join(" ");
}

export function Card({ children, className, ...props }: ComponentProps<"section">) {
  return (
    <section className={cx("rounded-card border border-line bg-card", className)} {...props}>
      {children}
    </section>
  );
}

export function CardHeader({ title, info, action, className }: { title: ReactNode; info?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <header className={cx("flex min-h-12 items-center justify-between gap-3 border-b border-line px-5 py-3", className)}>
      <h2 className="flex items-center gap-1.5 text-sm font-medium text-ink">
        {title}
        {info ? <InfoTip>{info}</InfoTip> : null}
      </h2>
      {action ? <div className="flex items-center gap-2">{action}</div> : null}
    </header>
  );
}

export function PageHeader({ title, info, children }: { title: string; info?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight text-ink">
        {title}
        {info ? <InfoTip>{info}</InfoTip> : null}
      </h1>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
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
          "pointer-events-none invisible absolute top-full z-40 mt-2 w-80 max-w-[80vw] rounded-card border border-line bg-card p-3 text-left text-xs leading-relaxed whitespace-normal text-ink-2 opacity-0 shadow-[0_6px_20px_rgba(22,26,35,0.07)] transition-opacity duration-100 group-focus-within/tip:visible group-focus-within/tip:opacity-100 group-hover/tip:visible group-hover/tip:opacity-100",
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
  primary: "border-accent bg-accent text-white hover:bg-[#233d66]",
  secondary: "border-line-strong bg-card text-ink hover:border-ink-4 hover:bg-canvas",
  ghost: "border-transparent bg-transparent text-ink-2 hover:bg-canvas hover:text-ink",
  danger: "border-line-strong bg-card text-negative hover:border-negative hover:bg-negative-soft",
};

export function buttonClass(variant: Variant = "secondary", size: "sm" | "md" = "md"): string {
  return cx(
    "inline-flex items-center justify-center gap-1.5 rounded-card border font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50",
    size === "md" ? "h-9 px-3.5 text-sm" : "h-7 px-2.5 text-xs",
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
  neutral: "bg-canvas text-ink-2 border-line",
  accent: "bg-accent-soft text-accent border-[#d6dfee]",
  positive: "bg-positive-soft text-positive border-[#cfe6d9]",
  negative: "bg-negative-soft text-negative border-[#f1d3cc]",
  warning: "bg-warning-soft text-warning border-[#f1e0b8]",
};

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cx("inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-px text-[11px] font-medium whitespace-nowrap", TONES[tone], className)}>{children}</span>;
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
      <span className="flex items-center gap-1.5 text-xs font-medium text-ink-2">
        {label}
        {info ? <InfoTip align="start">{info}</InfoTip> : null}
        {hint ? <span className="ml-auto font-normal text-ink-4">{hint}</span> : null}
      </span>
      {children}
    </label>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="px-5 py-10 text-center text-sm text-ink-3">{children}</div>;
}
