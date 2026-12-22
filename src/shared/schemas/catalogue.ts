import { z } from "zod";
import { diets, risks } from "../constants/dietary";
export const restaurant = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  rating: z.number(),
  price_band: z.number(),
  is_open: z.boolean(),
  open_hours: z.string(),
  lat: z.number(),
  lng: z.number(),
});
export const dish = z.object({
  id: z.string(),
  restaurant_id: z.string(),
  name: z.string(),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  price: z.number(),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
  rating: z.number(),
  prep_minutes: z.number(),
});
export const food = dish.extend({
  restaurant: z.string(),
  eta: z.number(),
  cuisine: z.string(),
  open: z.boolean(),
});
export const filters = z.object({
  query: z.string().max(120).optional(),
  cuisine: z.string().max(60).optional(),
  restaurant_id: z.string().optional(),
  veg: z.boolean().optional(),
  diet: z.enum(diets).optional(),
  exclude_allergens: z.array(z.enum(risks)).optional(),
  min_price: z.number().optional(),
  max_price: z.number().optional(),
  min_rating: z.number().optional(),
  max_eta: z.number().optional(),
  min_spice: z.number().optional(),
  max_spice: z.number().optional(),
  open_only: z.boolean().optional(),
  sort: z.enum(["price", "eta", "rating", "recommended"]).optional(),
  limit: z.number().int().min(1).max(500).optional(),
});
