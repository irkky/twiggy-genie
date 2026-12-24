import { z } from "zod";
import { profileSchema } from "./profile";
export const addressLabel = z.enum(["Home", "Work"]);
export type AddressLabel = z.infer<typeof addressLabel>;
const { city, lat, lng } = profileSchema.shape;
export const destination = z
  .object({ city, lat, lng, address: z.string().trim().min(1).max(220) })
  .refine((p) => (p.lat == null) === (p.lng == null));
export const savedSchema = z.object({
  addresses: z.partialRecord(addressLabel, destination).default({}),
  favourites: z
    .array(
      z.object({
        kind: z.enum(["dish", "restaurant"]),
        id: z.string(),
        name: z.string(),
        city: z.string(),
      }),
    )
    .max(100)
    .default([]),
});
export type Saved = z.infer<typeof savedSchema>;
export type Favourite = Saved["favourites"][number];
