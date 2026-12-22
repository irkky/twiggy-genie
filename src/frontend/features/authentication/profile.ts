import type { Profile } from "@/shared/types/profile";
export const start: Profile = {
  city: "Bengaluru",
  diet: "veg",
  budget: 500,
  allergens: [],
  address: "City centre",
};
export type User = { name: string; profile: Profile };
