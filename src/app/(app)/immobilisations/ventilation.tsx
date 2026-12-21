"use client";

import { useMemo, useState, useTransition } from "react";
import { ventilateAcquisition } from "@/app/actions/assets";
import { Dialog } from "@/components/dialog";
import { SplitIcon } from "@/components/icons";
import { Button, cx, Field } from "@/components/ui";
import { CATEGORY_LABELS, DEFAULT_FURNITURE_MONTHS, DEFAULT_GRID, DEFAULT_LAND_RATIO, ventilate, type GridComponent } from "@/lib/engine/components";
import { formatEuros, parseAmount } from "@/lib/engine/money";

function percent(ratio: number): string {
  return (ratio / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 });
}

export function Ventilation({ defaultDate }: { defaultDate: string }) {
  const [open, setOpen] = useState(false);
  const [groupLabel, setGroupLabel] = useState("Appartement");
  const [serviceDate, setServiceDate] = useState(defaultDate);
  const [price, setPrice] = useState("");
  const [fees, setFees] = useState("");
  const [land, setLand] = useState("");
  const [landTouched, setLandTouched] = useState(false);
  const [furniture, setFurniture] = useState("");
  const [furnitureYears, setFurnitureYears] = useState(String(DEFAULT_FURNITURE_MONTHS / 12));
  const [grid, setGrid] = useState<GridComponent[]>(() => DEFAULT_GRID.map((item) => ({ ...item })));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const priceCents = parseAmount(price) ?? 0;
  const landCents = landTouched ? (parseAmount(land) ?? 0) : Math.round((priceCents * DEFAULT_LAND_RATIO) / 10_000);
  const feesCents = parseAmount(fees) ?? 0;
  const furnitureCents = parseAmount(furniture) ?? 0;
  const ratioTotal = grid.reduce((acc, item) => acc + item.ratio, 0);
  const furnitureMonths = Math.round(Number(furnitureYears.replace(",", ".")) * 12) || DEFAULT_FURNITURE_MONTHS;

  const drafts = useMemo(() => {
    if (priceCents <= 0 || landCents > priceCents || ratioTotal !== 10_000) return [];
    return ventilate({ groupLabel, serviceDate, price: priceCents, fees: feesCents, land: landCents, furniture: furnitureCents, furnitureMonths, grid });
  }, [groupLabel, serviceDate, priceCents, feesCents, landCents, furnitureCents, furnitureMonths, grid, ratioTotal]);

  function updateGrid(index: number, change: Partial<GridComponent>) {
    setGrid((current) => current.map((item, position) => (position === index ? { ...item, ...change } : item)));
  }

  function save() {
    setError(null);
    if (drafts.length === 0) return setError(ratioTotal !== 10_000 ? "Les quotes-parts doivent totaliser 100 %." : "Prix du bien manquant ou terrain supérieur au prix.");
    start(async () => {
      const result = await ventilateAcquisition({ groupLabel, serviceDate, price: priceCents, fees: feesCents, land: landCents, furniture: furnitureCents, furnitureMonths, grid });
      if (result.ok) setOpen(false);
      else setError(result.error);
    });
  }

  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>
        <SplitIcon /> Ventiler un achat
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        wide
        title="Ventilation par composants"
        info="Le prix est réparti entre terrain (non amortissable), composants du bâtiment et mobilier. Les frais d'acquisition sont ajoutés au bâtiment. Quote-part du terrain proposée à 15 %, à ajuster selon la localisation. La grille est indicative : chaque quote-part et durée est modifiable."
      >
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Field label="Bien" className="col-span-2">
            <input value={groupLabel} onChange={(event) => setGroupLabel(event.target.value)} className="field" />
          </Field>
          <Field label="Mise en service" className="col-span-2">
            <input type="date" value={serviceDate} onChange={(event) => setServiceDate(event.target.value)} className="field num" />
          </Field>
          <Field label="Prix (terrain compris)">
            <input value={price} onChange={(event) => setPrice(event.target.value)} inputMode="decimal" placeholder="0,00" className="field num text-right" />
          </Field>
          <Field label="Frais d'acquisition" info="Notaire, agence, frais de dossier et de garantie du prêt incorporés au coût d'acquisition.">
            <input value={fees} onChange={(event) => setFees(event.target.value)} inputMode="decimal" placeholder="0,00" className="field num text-right" />
          </Field>
          <Field label="Terrain" hint={landTouched ? undefined : "15 %"}>
            <input
              value={landTouched ? land : landCents ? formatEuros(landCents, { symbol: false }).replace(/\s/g, "") : ""}
              onChange={(event) => {
                setLandTouched(true);
                setLand(event.target.value);
              }}
              inputMode="decimal"
              placeholder="0,00"
              className="field num text-right"
            />
          </Field>
          <Field label="Mobilier">
            <input value={furniture} onChange={(event) => setFurniture(event.target.value)} inputMode="decimal" placeholder="0,00" className="field num text-right" />
          </Field>
        </div>

        <table className="mt-5 w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs text-ink-3">
              <th className="py-2 font-normal">Composant</th>
              <th className="w-24 py-2 text-right font-normal">Quote-part</th>
              <th className="w-24 py-2 text-right font-normal">Durée (ans)</th>
              <th className="w-36 py-2 text-right font-normal">Montant</th>
            </tr>
          </thead>
          <tbody>
            {grid.map((item, index) => (
              <tr key={item.key} className="border-b border-line">
                <td className="py-1.5">
                  <span className="text-ink">{item.label}</span> <span className="text-xs text-ink-4">{CATEGORY_LABELS[item.category]}</span>
                </td>
                <td className="py-1.5 pl-2">
                  <input
                    aria-label={`Quote-part ${item.label}`}
                    defaultValue={percent(item.ratio)}
                    onChange={(event) => updateGrid(index, { ratio: Math.round(Number(event.target.value.replace(",", ".")) * 100) || 0 })}
                    className="field num h-8 py-1 text-right"
                  />
                </td>
                <td className="py-1.5 pl-2">
                  <input
                    aria-label={`Durée ${item.label}`}
                    defaultValue={String(item.durationMonths / 12)}
                    onChange={(event) => updateGrid(index, { durationMonths: Math.round(Number(event.target.value.replace(",", ".")) * 12) || 0 })}
                    className="field num h-8 py-1 text-right"
                  />
                </td>
                <td className="num py-1.5 text-right">{formatEuros(drafts.find((draft) => draft.key === item.key)?.gross ?? 0)}</td>
              </tr>
            ))}
            <tr className="border-b border-line">
              <td className="py-1.5 text-ink">Mobilier</td>
              <td />
              <td className="py-1.5 pl-2">
                <input aria-label="Durée mobilier" value={furnitureYears} onChange={(event) => setFurnitureYears(event.target.value)} className="field num h-8 py-1 text-right" />
              </td>
              <td className="num py-1.5 text-right">{formatEuros(furnitureCents)}</td>
            </tr>
            <tr>
              <td className="py-2 text-ink-3">Terrain</td>
              <td />
              <td className="py-2 text-right text-xs text-ink-4">non amorti</td>
              <td className="num py-2 text-right text-ink-3">{formatEuros(landCents)}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr className="border-t border-line-strong font-medium">
              <td className="py-2">Total</td>
              <td className={cx("num py-2 text-right", ratioTotal === 10_000 ? "text-ink" : "text-negative")}>{percent(ratioTotal)}&nbsp;%</td>
              <td />
              <td className="num py-2 text-right">{formatEuros(priceCents + feesCents + furnitureCents)}</td>
            </tr>
          </tfoot>
        </table>

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-4">
          {error ? <p role="alert" className="text-sm text-negative">{error}</p> : <span className="text-xs text-ink-4">{drafts.length > 0 ? `${drafts.length} éléments` : null}</span>}
          <div className="flex gap-2">
            <Button onClick={() => setOpen(false)}>Annuler</Button>
            <Button variant="primary" onClick={save} disabled={pending}>
              Créer les composants
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
