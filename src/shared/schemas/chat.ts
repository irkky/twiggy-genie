import { z } from "zod";

// Controls describe a question or one search constraint, never a cart operation.
export const searchControl = z.discriminatedUnion("kind", [
  z.object({
    kind: z.enum(["budget", "each"]),
    value: z.number().int().positive().max(100000),
  }),
  z.object({
    kind: z.literal("eta"),
    value: z.number().int().positive().max(240).nullable(),
  }),
  z.object({
    kind: z.literal("spice"),
    value: z.enum(["mild", "spicy", "any"]),
  }),
  z.object({
    kind: z.literal("dish"),
    id: z.string().min(1).max(128),
    question: z.enum(["details", "allergens", "spice"]),
  }),
]);
export type SearchControl = z.infer<typeof searchControl>;
