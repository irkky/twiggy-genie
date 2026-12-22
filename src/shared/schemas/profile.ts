import { z } from "zod";
import { cities } from "../constants/cities";
import { diets, risks, aliases } from "../constants/dietary";
export const risk = z
  .string()
  .transform((v) => v.toLowerCase().trim().replace(/[- ]+/g, "_"))
  .transform((s) => aliases[s] || s)
  .pipe(z.enum(risks));
export const profileSchema = z
  .object({
    diet: z.enum(diets),
    allergens: z.array(risk).max(20).default([]),
    city: z.enum(Object.keys(cities) as (keyof typeof cities)[]),
    budget: z.number().int().positive().max(100000).default(500),
    address: z.string().trim().max(220).default("City centre"),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    spice: z.number().int().min(0).max(5).optional(),
    cuisine: z.string().max(50).optional(),
  })
  .refine((p) => (p.lat == null) === (p.lng == null));
