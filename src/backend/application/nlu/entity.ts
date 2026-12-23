import { z } from "zod";
import { intentId } from "./registry";

export const entityKinds = {
  dish: "named",
  restaurant: "named",
  cuisine: "attribute",
  category: "attribute",
  variant: "attribute",
  quantity: "attribute",
  servings: "attribute",
  budget: "constraint",
  diet: "constraint",
  allergen: "constraint",
  ingredient: "constraint",
  customization: "constraint",
  spice: "constraint",
  duration: "constraint",
  location: "constraint",
  comparison: "attribute",
  ordinal: "reference",
  reference: "reference",
  orderId: "reference",
  catalogueId: "reference",
  time: "constraint",
  occasion: "attribute",
} as const;
export type EntityKind = keyof typeof entityKinds;
export const resolution = z.strictObject({
  status: z.enum([
    "unresolved",
    "resolved",
    "ambiguous",
    "unavailable",
    "not_found",
    "unverified",
    "not_applicable",
  ]),
  candidates: z.array(z.string()).max(5),
});
export type Resolution = z.infer<typeof resolution>;
export const mention = z.strictObject({
  kind: z.enum(Object.keys(entityKinds) as [EntityKind, ...EntityKind[]]),
  raw: z.string(),
  span: z
    .tuple([z.number().int().nonnegative(), z.number().int().nonnegative()])
    .optional(),
  value: z.union([
    z.string(),
    z.number(),
    z.tuple([z.number(), z.number()]),
    z.null(),
  ]),
  state: z.enum(["explicit", "inferred", "unknown", "removed"]),
  intent: intentId,
  objective: z.number().int().nonnegative(),
  item: z.number().int().nonnegative().optional(),
  scope: z.enum([
    "item",
    "intent",
    "restaurant",
    "request",
    "per_item",
    "uncertain",
  ]),
  negated: z.boolean(),
  excluded: z.boolean(),
  source: z.enum(["rule", "model", "context"]),
  precision: z.enum(["exact", "approximate", "range"]),
  resolution,
  issues: z.array(z.string()),
});
export type Mention = z.infer<typeof mention>;
