import type { QueryClient } from "@tanstack/react-query";
import type { Cart } from "@/shared/types/cart";
import { usePendingCart } from "@/frontend/hooks/cartQueue";
import { api } from "@/frontend/services/api-client";
import type { Saved } from "@/shared/schemas/saved";
import type { Profile } from "@/shared/types/profile";
export const start: Profile = {
  city: "Bengaluru",
  diet: "veg",
  budget: 500,
  allergens: [],
  address: "City centre",
};
export type User = {
  name: string;
  email?: string | null;
  saved?: Saved | null;
  profile: Profile;
};

export type Bootstrap = { user: User; cart: Cart };
export function menuKey(p: Profile, group: boolean) {
  return [
    "menu",
    p.city,
    p.lat,
    p.lng,
    p.diet,
    p.allergens,
    p.cuisine,
    p.spice,
    group,
  ];
}
export async function saveProfile(qc: QueryClient, data: object) {
  if (usePendingCart.getState().cart)
    throw new Error("Please wait for the current cart changes to finish.");
  const { user, cart } = await api<Bootstrap>(
    "profile?include=cart",
    data,
    "PATCH",
  );
  await Promise.all(
    ["user", "cart"].map((key) => qc.cancelQueries({ queryKey: [key] })),
  );
  qc.setQueryData(["user"], user);
  qc.setQueryData(["cart"], cart);
}

export const sections = [
  "Profile",
  "Food preferences",
  "Saved addresses",
  "Favourites",
  "Genie memory",
  "Language & voice",
  "Sound & notifications",
  "Account settings",
];
export function initials(name: string) {
  if (!name.trim()) return "?";
  const parts = name.trim().split(/\s+/);
  return (
    Array.from(parts[0])[0] +
    (parts.length > 1 ? Array.from(parts.at(-1)!)[0] : "")
  ).toUpperCase();
}
