import type { z } from "zod";
import type { order } from "../schemas/order";
export type Order = z.infer<typeof order>;
