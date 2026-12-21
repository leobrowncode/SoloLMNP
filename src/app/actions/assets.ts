"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { assets } from "@/lib/db/schema";
import { CATEGORY_DEFAULTS, CATEGORY_ORDER, ventilate, type AssetCategory } from "@/lib/engine/components";
import { centsField, euros, formObject, isoDate, mutate, optionalEuros, type ActionResult } from "./common";

const category = z.enum(CATEGORY_ORDER as [AssetCategory, ...AssetCategory[]]);

function slug(value: string): string {
  return (
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 24) || "immo"
  );
}

function uniqueKey(base: string, taken: Set<string>): string {
  let key = base;
  for (let index = 2; taken.has(key); index += 1) key = `${base}_${index}`;
  taken.add(key);
  return key;
}

const single = z.object({
  label: z.string().trim().min(1, "Libellé obligatoire").max(120),
  groupLabel: z.string().trim().max(120).default(""),
  category,
  gross: euros.refine((value) => value > 0, "Valeur brute positive"),
  serviceDate: isoDate,
  durationMonths: z.coerce.number().int().min(0).max(1200),
  priorDepreciation: z.string().default(""),
});

export async function addAsset(_: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return mutate(async (db, workspace) => {
    const input = single.parse(formObject(formData));
    const defaults = CATEGORY_DEFAULTS[input.category];
    const duration = input.category === "terrain" ? 0 : input.durationMonths;
    if (input.category !== "terrain" && duration === 0) return { ok: false, error: "Durée obligatoire" };
    const prior = input.priorDepreciation.trim() ? optionalEuros.parse(input.priorDepreciation) : null;
    if (prior !== null && (prior < 0 || prior > input.gross)) return { ok: false, error: "Cumul antérieur incohérent" };
    const taken = new Set(workspace.assets.map((item) => item.key));
    await db.insert(assets).values({
      propertyId: workspace.property.id,
      key: uniqueKey(slug(input.label), taken),
      label: input.label,
      groupLabel: input.groupLabel,
      category: input.category,
      account: defaults.account,
      depreciationAccount: defaults.depreciationAccount,
      gross: input.gross,
      durationMonths: duration,
      serviceDate: input.serviceDate,
      priorDepreciation: prior,
      position: workspace.assets.length,
    });
    return { ok: true, message: "Immobilisation ajoutée" };
  });
}

const ventilation = z.object({
  groupLabel: z.string().trim().min(1).max(120),
  serviceDate: isoDate,
  price: centsField.positive(),
  fees: centsField.min(0),
  land: centsField.min(0),
  furniture: centsField.min(0),
  furnitureMonths: z.number().int().min(12).max(240),
  grid: z
    .array(
      z.object({
        key: z.string().regex(/^[a-z_]+$/),
        label: z.string().trim().min(1).max(120),
        category,
        ratio: z.number().int().min(0).max(10_000),
        durationMonths: z.number().int().min(12).max(1200),
        account: z.string().regex(/^21\d{4}$/),
        depreciationAccount: z.string().regex(/^281\d{3}$/),
      }),
    )
    .min(1)
    .refine((grid) => grid.reduce((acc, item) => acc + item.ratio, 0) === 10_000, "Les quotes-parts doivent totaliser 100 %"),
  priorDepreciation: z.record(z.string(), centsField.min(0)).default({}),
});

export async function ventilateAcquisition(value: z.input<typeof ventilation>): Promise<ActionResult> {
  return mutate(async (db, workspace) => {
    const input = ventilation.parse(value);
    if (input.land > input.price) return { ok: false, error: "Le terrain dépasse le prix" };
    const drafts = ventilate(input);
    const taken = new Set(workspace.assets.map((item) => item.key));
    await db.insert(assets).values(
      drafts.map((draft, index) => {
        const prior = input.priorDepreciation[draft.key];
        return {
          ...draft,
          key: uniqueKey(draft.key, taken),
          propertyId: workspace.property.id,
          priorDepreciation: prior === undefined ? null : Math.min(prior, draft.gross),
          position: workspace.assets.length + index,
        };
      }),
    );
    return { ok: true, message: `${drafts.length} composants créés` };
  });
}

const assetPatch = z.object({
  id: z.number().int(),
  label: z.string().trim().min(1).max(120).optional(),
  durationMonths: z.number().int().min(0).max(1200).optional(),
  priorDepreciation: centsField.min(0).nullable().optional(),
});

export async function updateAsset(value: z.input<typeof assetPatch>): Promise<ActionResult> {
  return mutate(async (db, workspace) => {
    const { id, ...changes } = assetPatch.parse(value);
    await db
      .update(assets)
      .set(changes)
      .where(and(eq(assets.id, id), eq(assets.propertyId, workspace.property.id)));
  });
}

export async function deleteAsset(id: number): Promise<ActionResult> {
  return mutate(async (db, workspace) => {
    await db.delete(assets).where(and(eq(assets.id, z.number().int().parse(id)), eq(assets.propertyId, workspace.property.id)));
  });
}
