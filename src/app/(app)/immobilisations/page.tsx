import { Amount, Badge, Card, CardHeader, Empty, InfoTip, PageHeader } from "@/components/ui";
import { formatFrenchDate } from "@/lib/engine/dates";
import { formatEuros } from "@/lib/engine/money";
import { requireComputed } from "@/lib/workspace";
import { AddAsset } from "./add-asset";
import { AssetActions } from "./asset-actions";
import { Ventilation } from "./ventilation";

export const metadata = { title: "Immobilisations" };

function duration(months: number): string {
  if (months === 0) return "Non amorti";
  return months % 12 === 0 ? `${months / 12} ans` : `${months} mois`;
}

export default async function AssetsPage() {
  const { workspace, result } = await requireComputed();
  const lines = result?.assets ?? [];
  const byKey = new Map(workspace.assets.map((asset) => [asset.key, asset]));
  const groups = new Map<string, typeof lines>();
  for (const line of lines) {
    const group = line.groupLabel || "Autres immobilisations";
    groups.set(group, [...(groups.get(group) ?? []), line]);
  }
  const later = workspace.assets.filter((asset) => asset.serviceDate > workspace.year.endDate);
  const totals = lines.reduce(
    (acc, line) => ({
      gross: acc.gross + line.gross,
      prior: acc.prior + line.priorDepreciation,
      dotation: acc.dotation + line.dotation,
      net: acc.net + line.net,
    }),
    { gross: 0, prior: 0, dotation: 0, net: 0 },
  );
  const year = workspace.year.year;

  return (
    <div className="space-y-6">
      <PageHeader title="Immobilisations" info="Registre des immobilisations amortissables par composants. Amortissement linéaire au prorata temporis, en jours réels à partir de la date de mise en service. Le terrain n'est jamais amorti.">
        <AddAsset defaultDate={workspace.year.startDate} />
        <Ventilation defaultDate={workspace.property.activityStart} />
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Valeur brute", value: totals.gross, info: "Prix d'acquisition, frais d'acquisition incorporés (notaire, agence) et mobilier." },
          { label: `Amortis avant ${year}`, value: totals.prior, info: "Cumul des amortissements comptables à l'ouverture de l'exercice, que la part ait été déduite fiscalement ou mise en stock 39 C." },
          { label: `Dotation ${year}`, value: totals.dotation, info: "Dotation comptable de l'exercice (2033-B case 254). La part déductible est limitée par le plafond de l'article 39 C." },
          { label: "Valeur nette", value: totals.net, info: `Valeur nette comptable au ${formatFrenchDate(workspace.year.endDate)}.` },
        ].map((item) => (
          <Card key={item.label} className="px-5 py-4">
            <div className="flex items-center gap-1.5 text-xs text-ink-3">
              {item.label}
              <InfoTip align="start">{item.info}</InfoTip>
            </div>
            <div className="num mt-2 text-[22px] font-medium tracking-tight">{formatEuros(item.value)}</div>
          </Card>
        ))}
      </div>

      {lines.length === 0 ? (
        <Card>
          <Empty>Aucune immobilisation</Empty>
        </Card>
      ) : null}

      {[...groups].map(([group, items]) => (
        <Card key={group}>
          <CardHeader title={group} action={<Amount value={items.reduce((acc, item) => acc + item.gross, 0)} className="text-sm text-ink-3" />} />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs text-ink-3">
                  <th className="px-5 py-2.5 font-normal">Composant</th>
                  <th className="px-3 py-2.5 font-normal">Mise en service</th>
                  <th className="px-3 py-2.5 font-normal">Durée</th>
                  <th className="px-3 py-2.5 text-right font-normal">Brut</th>
                  <th className="px-3 py-2.5 text-right font-normal">Cumul ouverture</th>
                  <th className="px-3 py-2.5 text-right font-normal">Dotation {year}</th>
                  <th className="px-3 py-2.5 text-right font-normal">Net</th>
                  <th className="w-20 px-5 py-2.5" />
                </tr>
              </thead>
              {items.map((line) => {
                const asset = byKey.get(line.key);
                return (
                  <tbody key={line.key} className="border-b border-line last:border-b-0">
                    <tr>
                      <td className="px-5 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className="text-ink">{line.label}</span>
                          <Badge>{line.categoryLabel}</Badge>
                        </div>
                      </td>
                      <td className="num px-3 py-2.5 text-ink-2">{formatFrenchDate(line.serviceDate)}</td>
                      <td className="px-3 py-2.5 text-ink-2">{duration(line.durationMonths)}</td>
                      <td className="num px-3 py-2.5 text-right">{formatEuros(line.gross)}</td>
                      <td className="num px-3 py-2.5 text-right text-ink-2">
                        <span className="inline-flex items-center gap-1.5">
                          {asset?.priorDepreciation !== null && asset?.priorDepreciation !== undefined ? <Badge tone="accent">saisi</Badge> : null}
                          {formatEuros(line.priorDepreciation)}
                        </span>
                      </td>
                      <td className="num px-3 py-2.5 text-right">{formatEuros(line.dotation)}</td>
                      <td className="num px-3 py-2.5 text-right font-medium">{formatEuros(line.net)}</td>
                      <td className="px-5 py-2.5">{asset ? <AssetActions id={asset.id} label={line.label} durationMonths={asset.durationMonths} priorDepreciation={asset.priorDepreciation} depreciable={line.durationMonths > 0} /> : null}</td>
                    </tr>
                    {line.schedule.length > 0 ? (
                      <tr>
                        <td colSpan={8} className="px-5 pb-2.5">
                          <details className="group/plan">
                            <summary className="cursor-pointer list-none text-xs text-ink-3 hover:text-ink [&::-webkit-details-marker]:hidden">
                              <span className="group-open/plan:hidden">Plan d&apos;amortissement</span>
                              <span className="hidden group-open/plan:inline">Masquer le plan</span>
                            </summary>
                            <table className="mt-2 w-full max-w-3xl text-xs">
                              <thead>
                                <tr className="text-left text-ink-4">
                                  <th className="py-1 font-normal">Exercice</th>
                                  <th className="py-1 text-right font-normal">Jours</th>
                                  <th className="py-1 text-right font-normal">Cumul début</th>
                                  <th className="py-1 text-right font-normal">Dotation</th>
                                  <th className="py-1 text-right font-normal">Cumul fin</th>
                                  <th className="py-1 text-right font-normal">Net</th>
                                </tr>
                              </thead>
                              <tbody className="num">
                                {line.schedule.map((row) => (
                                  <tr key={row.year} className={row.year === year ? "bg-accent-soft font-medium text-ink" : "text-ink-2"}>
                                    <td className="py-0.5 pl-1">{row.year}</td>
                                    <td className="py-0.5 text-right">{Math.round((Date.parse(row.end) - Date.parse(row.start)) / 86_400_000) + 1}</td>
                                    <td className="py-0.5 text-right">{formatEuros(row.opening)}</td>
                                    <td className="py-0.5 text-right">{formatEuros(row.dotation)}</td>
                                    <td className="py-0.5 text-right">{formatEuros(row.closing)}</td>
                                    <td className="py-0.5 pr-1 text-right">{formatEuros(row.net)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </details>
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                );
              })}
            </table>
          </div>
        </Card>
      ))}

      {later.length > 0 ? (
        <Card>
          <CardHeader title="Mises en service ultérieures" info="Immobilisations dont la date de mise en service est postérieure à la clôture : elles entreront dans un exercice suivant." />
          <ul className="divide-y divide-line">
            {later.map((asset) => (
              <li key={asset.id} className="flex items-center justify-between px-5 py-2.5 text-sm">
                <span>{asset.label}</span>
                <span className="num text-ink-3">{formatFrenchDate(asset.serviceDate)}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
