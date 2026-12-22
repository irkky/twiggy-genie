import type { z } from "zod";
import type { cart } from "../schemas/cart";
export type Cart = z.infer<typeof cart>;
