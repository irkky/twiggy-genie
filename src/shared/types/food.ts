import type { z } from "zod";
import type { restaurant, food, filters } from "../schemas/catalogue";
export type Food = z.infer<typeof food>;
export type Restaurant = z.infer<typeof restaurant>;
export type Filters = z.infer<typeof filters>;
