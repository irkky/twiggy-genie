import { z } from "zod";
import { stages } from "../constants/order";
import { cart } from "./cart";
export const order = z.object({
  order_id: z.string(),
  status: z.enum(stages),
  created: z.string(),
  summary: cart,
});
