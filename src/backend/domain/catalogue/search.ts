import { allowed } from "../policies/dietary-policy";
import type { Food, Filters } from "../../../shared/types/food";
import type { Profile } from "../../../shared/types/profile";
export function search(list: Food[], f: Filters, p: Profile) {
  const terms = f.query?.toLowerCase().split(/\s+/).filter(Boolean) ?? [];
  return list
    .filter(
      (d) =>
        (!f.restaurant_id || d.restaurant_id === f.restaurant_id) &&
        (!f.veg || d.veg_type === "veg") &&
        (!f.cuisine ||
          d.cuisine.toLowerCase().includes(f.cuisine.toLowerCase())) &&
        (f.open_only === false || d.open) &&
        d.price <= (f.max_price ?? Infinity) &&
        d.price >= (f.min_price ?? 0) &&
        d.rating >= (f.min_rating ?? 0) &&
        d.eta <= (f.max_eta ?? Infinity) &&
        d.spice_level >= (f.min_spice ?? 0) &&
        d.spice_level <= (f.max_spice ?? 5) &&
        allowed(d, {
          diet: f.diet ?? p.diet,
          allergens: f.exclude_allergens ?? [],
        }) &&
        [d.name, d.restaurant, d.cuisine, d.id, d.restaurant_id].some((s) =>
          terms.every((t) => s.toLowerCase().includes(t)),
        ),
    )
    .sort((a, b) =>
      f.sort === "price"
        ? a.price - b.price
        : f.sort === "eta"
          ? a.eta - b.eta
          : f.sort === "rating"
            ? b.rating - a.rating
            : Number(b.cuisine === p.cuisine) -
                Number(a.cuisine === p.cuisine) ||
              Number(b.spice_level === p.spice) -
                Number(a.spice_level === p.spice) ||
              b.rating - a.rating ||
              a.eta - b.eta ||
              a.price - b.price,
    );
}
