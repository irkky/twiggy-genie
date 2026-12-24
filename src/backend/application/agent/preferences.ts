import type { Profile } from "../../../shared/types/profile";
import type { Food } from "../../../shared/types/food";
import type { State } from "./agent-types";
import { search } from "../../domain/catalogue/search";
import { allowed } from "../../domain/policies/dietary-policy";
import { constraints, type Constraints } from "../nlu/constraints";

type Diet = NonNullable<Constraints["diet"]>;
const strictness: Record<Diet, number> = {
  nonveg: 0,
  eggetarian: 1,
  veg: 2,
  jain: 3,
};
export function stricterDiet(prior?: Diet, requested?: Diet) {
  return prior && requested && strictness[prior] > strictness[requested]
    ? prior
    : (requested ?? prior);
}

// The dialogue manager alone merges explicit turn constraints with saved ones.
export function applyPreferences(c: Constraints, s: State) {
  const f = s.filters ?? {};
  if (c.removeBudget) {
    s.cap = undefined;
    s.unitCap = undefined;
  } else if (c.amount != null && c.perItem)
    s.unitCap = Math.max(0, c.amount - Number(c.strict));
  else if (c.amount != null) s.cap = Math.max(0, c.amount - Number(c.strict));
  s.filters = {
    diet: stricterDiet(f.diet, c.diet),
    exclude_allergens: [
      ...new Set([...(f.exclude_allergens ?? []), ...c.exclude]),
    ],
    max_eta: c.removeTime ? undefined : (c.minutes ?? f.max_eta),
    min_spice: c.mild ? undefined : c.spicy ? 4 : f.min_spice,
    max_spice: c.spicy ? undefined : c.mild ? 2 : f.max_spice,
  };
  return { description: c.description, max: c.amount, mins: c.minutes };
}
export function preferences(t: string, s: State) {
  return applyPreferences(constraints(t), s);
}
export function included(d: Food, s: State) {
  return !s.omitted?.some((name) => d.name.toLowerCase().includes(name));
}
export function fits(d: Food, s: State, p: Profile) {
  const { diet, exclude_allergens, max_eta, min_spice, max_spice } =
    s.filters ?? {};
  return (
    included(d, s) &&
    d.price <= (s.unitCap ?? Infinity) &&
    allowed(d, p) &&
    search([d], { diet, exclude_allergens, max_eta, min_spice, max_spice }, p)
      .length === 1
  );
}
