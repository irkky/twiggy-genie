import { z } from "zod";
import { food } from "./catalogue";
export const line = food.extend({
  quantity: z.number(),
  by: z.string(),
  mine: z.boolean(),
  member: z.string(),
});
export const cart = z.object({
  items: z.array(line),
  offer: z
    .object({ code: z.string(), subtotal: z.number(), discount: z.number() })
    .optional(),
  total: z.number(),
  eta: z.number(),
  budget: z.number(),
  address: z.string(),
  version: z.number(),
  host: z.boolean(),
  group: z.boolean(),
  locked: z.boolean(),
});
