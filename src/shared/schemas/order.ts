import { z } from "zod";
import { stages } from "../constants/order";
import { cart } from "./cart";
export const feedback = z
  .object({
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().max(300).default(""),
  })
  .strict();
export const order = z.object({
  order_id: z.string(),
  status: z.enum(stages),
  created: z.string(),
  summary: cart,
  feedback: feedback.optional(),
});
