import { formatEuros, type Cents } from "@/lib/engine/money";

export interface Slice {
  label: string;
  value: Cents;
}

const COLORS = ["var(--color-chart-1)", "var(--color-chart-2)", "var(--color-chart-3)", "var(--color-chart-4)", "var(--color-chart-5)", "var(--color-chart-6)", "var(--color-chart-7)", "var(--color-chart-8)"];

/** Anneau léger, total au centre, légende libellé / montant / part. */
export function Donut({ slices, centerLabel }: { slices: Slice[]; centerLabel: string }) {
  const kept = slices.filter((slice) => slice.value > 0);
  const grouped = kept.length > COLORS.length ? [...kept.slice(0, COLORS.length - 1), { label: "Autres", value: kept.slice(COLORS.length - 1).reduce((acc, slice) => acc + slice.value, 0) }] : kept;
  const total = grouped.reduce((acc, slice) => acc + slice.value, 0);
  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  const gap = grouped.length > 1 ? 2.5 : 0;
  let offset = 0;
  const euros = formatEuros(total).replace(/,\d\d(?=\s€)/, "");
  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8">
      <div className="relative h-[168px] w-[168px] shrink-0">
        <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90" role="img" aria-label={`${centerLabel} : ${formatEuros(total)}`}>
          <circle cx="80" cy="80" r={radius} fill="none" stroke="var(--color-line)" strokeWidth="14" />
          {total > 0
            ? grouped.map((slice, index) => {
                const length = (slice.value / total) * circumference;
                const dash = Math.max(0, length - gap);
                const element = (
                  <circle
                    key={slice.label}
                    cx="80"
                    cy="80"
                    r={radius}
                    fill="none"
                    stroke={COLORS[index % COLORS.length]}
                    strokeWidth="14"
                    strokeDasharray={`${dash} ${circumference - dash}`}
                    strokeDashoffset={-offset}
                  />
                );
                offset += length;
                return element;
              })
            : null}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[11px] text-ink-3">{centerLabel}</span>
          <span className="num mt-0.5 text-lg font-medium text-ink">{euros}</span>
        </div>
      </div>
      <ul className="w-full min-w-0 flex-1 divide-y divide-line">
        {grouped.map((slice, index) => (
          <li key={slice.label} className="flex items-center gap-3 py-2 text-sm">
            <span className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: COLORS[index % COLORS.length] }} />
            <span className="min-w-0 flex-1 truncate text-ink-2">{slice.label}</span>
            <span className="num text-xs text-ink-4">{total > 0 ? `${Math.round((slice.value / total) * 100)}\u202f%` : ""}</span>
            <span className="num w-28 text-right text-ink">{formatEuros(slice.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
