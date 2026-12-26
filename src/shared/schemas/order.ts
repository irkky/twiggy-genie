import { z } from "zod";
import { stages } from "../constants/order";
import { cart } from "./cart";
export const feedbackTags = [
  "Tasty",
  "Well packed",
  "On time",
  "Too cold",
  "Missing items",
  "Late",
] as const;
export const feedback = z
  .object({
    rating: z.number().int().min(1).max(5),
    tags: z
      .array(z.enum(feedbackTags))
      .max(feedbackTags.length)
      .refine((tags) => new Set(tags).size === tags.length)
      .optional(),
    comment: z.string().trim().max(300).default(""),
  })
  .strict();
export const demoCheckout = z.strictObject({
  method: z.enum(["cod", "upi", "card"]),
  kitchen: z.string().trim().max(160).optional(),
  delivery: z.string().trim().max(160).optional(),
});
export type DemoCheckout = z.infer<typeof demoCheckout>;
export const methodLabels: Record<DemoCheckout["method"], string> = {
  cod: "Cash on delivery",
  upi: "UPI",
  card: "Card",
};
export const order = z.object({
  order_id: z.string(),
  status: z.enum(stages),
  created: z.string(),
  summary: cart,
  feedback: feedback.optional(),
  checkout: demoCheckout.optional(),
});
