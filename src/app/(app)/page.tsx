import Link from "next/link";
import { Donut } from "@/components/donut";
import { AlertIcon, CheckIcon, ChevronIcon, CrossIcon } from "@/components/icons";
import { Amount, Card, CardHeader, cx, InfoTip, Row } from "@/components/ui";
import { LMP_THRESHOLD, type Control, type YearResult } from "@/lib/engine/build";
import { lossLastYear } from "@/lib/engine/fiscal";
import { formatEuros } from "@/lib/engine/money";
import { requireComputed, type Workspace } from "@/lib/workspace";

export const metadata = { title: "Tableau de bord" };

interface Step {
  href: string;
  label: string;
  done: boolean;
  count?: string;
}

function steps(workspace: Workspace, result: YearResult): Step[] {
  const control = (code: string) => result.controls.find((item) => item.code === code);
  const { counts } = result;
  return [
    { href: "/parametres", label: "Bien et exercice", done: control("SIREN") === undefined },
    {
      href: "/transactions",
      label: "Transactions",
      done: counts.transactions > 0 && counts.uncategorized === 0 && counts.outside === 0,
      count: counts.uncategorized > 0 ? `${counts.uncategorized} à catégoriser` : `${counts.transactions}`,
    },
    { href: "/immobilisations", label: "Immobilisations", done: workspace.assets.length > 0 && control("IMMOBILISATIONS")?.severity === "ok", count: `${workspace.assets.length}` },
    { href: "/liasse", label: "Liasse", done: result.liasse.errors.length === 0 && control("BILAN")?.severity === "ok" },
    { href: "/export", label: "Export FEC", done: result.fec.report.valid && workspace.year.status !== "brouillon" },
  ];
}

function Stepper({ items }: { items: Step[] }) {
  const current = items.findIndex((item) => !item.done);
  return (
    <ol className="grid grid-cols-1 gap-1 rounded-card bg-card p-1.5 shadow-soft sm:grid-cols-5">
      {items.map((item, index) => {
        const active = index === current;
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              className={cx("group flex h-full items-center gap-3 rounded-soft-sm px-3.5 py-3 transition-colors", active ? "bg-accent-soft" : "hover:bg-canvas")}
            >
              <span
                className={cx(
                  "num flex size-7 shrink-0 items-center justify-center rounded-full text-xs",
                  item.done ? "bg-ink text-white" : active ? "bg-accent text-white" : "bg-canvas text-ink-4",
                )}
              >
                {item.done ? <CheckIcon size={13} /> : index + 1}
              </span>
              <span className="min-w-0">
                <span className={cx("block truncate text-sm", active ? "font-medium text-ink" : "text-ink-2")}>{item.label}</span>
                {item.count ? <span className="num block truncate text-xs text-ink-4">{item.count}</span> : null}
              </span>
              <ChevronIcon size={14} className="ml-auto shrink-0 text-ink-4 opacity-0 transition-opacity group-hover:opacity-100" />
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

function Kpi({ label, value, info, tone }: { label: string; value: number; info: string; tone?: "result" }) {
  const result = tone === "result";
  return (
    <Card className={cx("px-5 pt-4 pb-5", result && "bg-ink text-white [&_button]:text-white/50 [&_button:hover]:text-white")}>
      <div className={cx("flex items-center gap-1.5 text-xs", result ? "text-white/70" : "text-ink-3")}>
        {label}
        <InfoTip align="start">{info}</InfoTip>
      </div>
      <div className={cx("num mt-3 text-[26px] leading-none font-medium tracking-tight", result ? "text-white" : "text-ink")}>{formatEuros(value)}</div>
    </Card>
  );
}

function ControlIcon({ control }: { control: Control }) {
  if (control.severity === "ok") return <CheckIcon size={15} className="text-positive" />;
  if (control.severity === "warning") return <AlertIcon size={15} className="text-warning" />;
  return <CrossIcon size={15} className="text-negative" />;
}

export default async function DashboardPage() {
  const { workspace, result, error } = await requireComputed();
  if (!result) {
    return (
      <Card className="p-6 text-sm text-negative">
        Calcul impossible : {error}
      </Card>
    );
  }
  const { split } = result;
  const year = workspace.year.year;
  const deducted = split.currentDeductible + split.priorDepreciationUsed;
  const charges = [...result.chargeGroups.map((group) => ({ label: group.group, value: group.amount })), { label: "Amortissements", value: result.depreciation }].sort((a, b) => b.value - a.value);
  const lmpRatio = Math.min(1, result.revenue / LMP_THRESHOLD);
  const ordered = [...result.controls].sort((a, b) => ["error", "warning", "ok"].indexOf(a.severity) - ["error", "warning", "ok"].indexOf(b.severity));
  const issues = ordered.filter((item) => item.severity !== "ok").length;
  const cases = result.liasse.cases;
  const stock39 = result.depreciationStocksClosing.reduce((acc, stock) => acc + stock.remaining, 0);
  const stockDeficits = result.taxLossStocksClosing.reduce((acc, stock) => acc + stock.remaining, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-2">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-[34px]">Tableau de bord</h1>
        {workspace.property.siret ? (
          <span className="num soft-pop rounded-full bg-card px-3.5 py-1.5 text-xs text-ink-3 shadow-soft">SIREN {workspace.property.siret.slice(0, 9).replace(/(\d{3})(?=\d)/g, "$1 ")}</span>
        ) : null}
      </div>

      <Stepper items={steps(workspace, result)} />

      <div className="soft-stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Recettes" value={result.income} info="Loyers et produits encaissés sur l'exercice (comptes 70 à 76), hors dépôts de garantie. Ce total sert au suivi du seuil LMP." />
        <Kpi label="Charges déductibles" value={result.otherCharges} info="Charges de l'exercice hors amortissements : intérêts, assurances, taxe foncière, CFE, copropriété, énergie, entretien, frais bancaires. Le capital remboursé n'est pas une charge." />
        <Kpi
          label="Amortissements déduits"
          value={deducted}
          info="Amortissements admis en déduction : la dotation de l'exercice dans la limite du plafond de l'article 39 C (recettes moins autres charges), puis le stock des années précédentes s'il reste de la marge."
        />
        <Kpi
          label={`Résultat fiscal ${year}`}
          value={split.fiscalResult}
          tone="result"
          info="Résultat à reporter case 5NA (bénéfice) ou 5NY (déficit) de la 2042-C-PRO, après plafonnement 39 C et imputation des déficits antérieurs. L'amortissement ne peut pas créer de déficit."
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title={`Charges ${year}`} info="Charges comptables de l'exercice, amortissements compris. La part d'amortissement non déduite cette année reste en stock (art. 39 C) sans limite de durée." />
          <div className="p-5">
            <Donut slices={charges} centerLabel="Total" />
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Du comptable au fiscal" info="Passage du résultat comptable au résultat fiscal : réintégration de l'amortissement excédentaire (2033-B case 318), déduction du stock antérieur (case 350), puis imputation des déficits BIC non professionnels des dix années précédentes." />
          <div className="divide-y divide-line px-5 py-1">
            <Row label="Résultat comptable" value={<Amount value={split.accountingResult} />} />
            <Row label="Amortissement réintégré" value={<Amount value={split.unusedDepreciation} signed />} />
            <Row label="Stock 39 C utilisé" value={<Amount value={0 - split.priorDepreciationUsed} signed />} />
            <Row label="Avant déficits" value={<Amount value={split.fiscalBeforeLosses} />} muted />
            <Row label="Déficits imputés" value={<Amount value={0 - split.priorTaxLossUsed} signed />} />
            <Row label="Résultat fiscal" value={<Amount value={split.fiscalResult} className="text-accent" />} strong />
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Seuil LMP" info="Le statut de loueur meublé professionnel s'applique si les recettes annuelles dépassent 23 000 € et excèdent les autres revenus d'activité du foyer. Les deux conditions sont cumulatives (CGI art. 155, IV)." />
          <div className="px-5 py-4">
            <div className="flex items-baseline justify-between text-sm">
              <Amount value={result.revenue} className="text-base font-medium text-ink" />
              <span className="num text-xs text-ink-3">/ {formatEuros(LMP_THRESHOLD)}</span>
            </div>
            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-canvas">
              <div className={cx("h-full rounded-full", result.revenue > LMP_THRESHOLD ? "bg-warning" : "bg-accent")} style={{ width: `${lmpRatio * 100}%` }} />
            </div>
            <div className="mt-2 text-xs text-ink-3">{result.revenue > LMP_THRESHOLD ? "Seuil dépassé" : `Marge ${formatEuros(LMP_THRESHOLD - result.revenue)}`}</div>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Stock 39 C"
            info="Amortissements non déduits, reportables sans limite de durée sur les bénéfices futurs de l'activité. Le stock le plus ancien est consommé en premier."
            action={<Amount value={stock39} className="text-sm font-medium text-ink" />}
          />
          <div className="divide-y divide-line px-5 py-1">
            {result.depreciationStocksOpening.map((stock) => (
              <Row key={stock.originYear} label={`Ouverture ${stock.originYear}`} value={<Amount value={stock.remaining} />} muted />
            ))}
            <Row label="Utilisé" value={<Amount value={0 - split.priorDepreciationUsed} signed />} />
            <Row label={`Créé en ${year}`} value={<Amount value={split.unusedDepreciation} signed />} />
            <Row label="Clôture" value={<Amount value={stock39} />} strong />
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Déficits reportables"
            info="Déficits BIC non professionnels : imputables uniquement sur les bénéfices LMNP des dix années suivantes, du plus ancien au plus récent (CGI art. 156, I-1° ter). Report case 5GA à 5GJ de la 2042-C-PRO."
            action={<Amount value={stockDeficits} className="text-sm font-medium text-ink" />}
          />
          <div className="divide-y divide-line px-5 py-1">
            {result.taxLossStocksClosing.length === 0 ? <Row label="Aucun" value="" muted /> : null}
            {result.taxLossStocksClosing.map((stock) => (
              <Row key={stock.originYear} label={`Déficit ${stock.originYear}`} value={<span className="flex items-baseline gap-3"><span className="text-xs text-ink-4">jusqu&apos;en {lossLastYear(stock.originYear)}</span><Amount value={stock.remaining} /></span>} />
            ))}
            {split.priorTaxLossUsed > 0 ? <Row label={`Imputé en ${year}`} value={<Amount value={0 - split.priorTaxLossUsed} signed />} muted /> : null}
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Contrôles" action={issues > 0 ? <span className="text-xs text-ink-3">{issues} à traiter</span> : <span className="text-xs text-positive">Tout est cohérent</span>} />
          <ul className="divide-y divide-line">
            {ordered.map((control) => (
              <li key={`${control.code}-${control.title}`} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                <ControlIcon control={control} />
                <span className={cx("flex-1", control.severity === "ok" ? "text-ink-2" : "text-ink")}>{control.title}</span>
                {control.detail ? <InfoTip align="end">{control.detail}</InfoTip> : null}
              </li>
            ))}
          </ul>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title={`Bilan au ${workspace.year.endDate.slice(8)}/${workspace.year.endDate.slice(5, 7)}/${year}`} info="Bilan simplifié de clôture, repris case par case sur la 2033-A. Le compte de l'exploitant (108) équilibre les apports et retraits personnels." />
          <div className="divide-y divide-line px-5 py-1">
            <Row label="Immobilisations nettes" value={<Amount value={cases["2033-A-SD/048"] ?? 0} />} />
            <Row label="Banque" value={<Amount value={cases["2033-A-SD/086"] ?? 0} />} />
            <Row label="Total actif" value={<Amount value={cases["2033-A-SD/112"] ?? 0} />} strong />
            <Row label="Capitaux propres" value={<Amount value={cases["2033-A-SD/142"] ?? 0} />} />
            <Row label="Emprunt" value={<Amount value={cases["2033-A-SD/156"] ?? 0} />} />
            <Row label="Total passif" value={<Amount value={cases["2033-A-SD/180"] ?? 0} />} strong />
          </div>
        </Card>
      </div>
    </div>
  );
}
