import type { Profile } from "../../../shared/types/profile";
import type { Food } from "../../../shared/types/food";
import type { State } from "./agent-types";
import { search } from "../../domain/catalogue/search";
import { allowed } from "../../domain/policies/dietary-policy";
const intolerances: Record<string, RegExp> = {
  peanut: /peanut|moongfali/,
  tree_nut: /tree nut|cashew|almond/,
  dairy: /dairy|milk|doodh/,
  shellfish: /shellfish|prawn|shrimp|crab/,
  egg: /\beggs?\b|anda/,
  soy: /\bsoy(a)?\b/,
  gluten: /gluten|wheat/,
};

// Only carry constraints forward. A dish, restaurant or cuisine is a search term.
export function preferences(t: string, s: State) {
  const f = s.filters ?? {};
  const minutes = t.match(/\b(\d+)\s*min(?:ute)?s?\b/);
  const withoutTime = minutes ? t.replace(minutes[0], " ") : t;
  const budget = withoutTime.match(
    /(?:under|below|within|budget(?: of| is)?|less than|cheaper than|no more than|up to|max|upto)\s*(?:rs\.?\s*)?(\d+)|(\d+)\s*(?:ke andar|se kam)/,
  );
  const description = budget
    ? withoutTime.replace(budget[0], " ")
    : withoutTime;
  const diet = /jain/.test(t)
    ? "jain"
    : /vegetarian|\bveg\b/.test(t) && !/non[ -]?veg/.test(t)
      ? "veg"
      : f.diet;
  const requested = [
    ...new Set([
      ...(f.exclude_allergens ?? []),
      ...Object.keys(intolerances).filter((k) =>
        t
          .split(/[,.;]/)
          .some(
            (x) =>
              /allerg|no |without|free|avoid|mat |nahi|don.t want|do not want/.test(
                x,
              ) && intolerances[k].test(x),
          ),
      ),
    ]),
  ] as Profile["allergens"];

  const max = Number(budget?.[1] || budget?.[2]);
  if (max > 0)
    s.cap =
      max -
      (/under|below|less than|cheaper than|se kam/.test(budget![0]) ? 1 : 0);
  const mild = /\b(mild|light|kam mirch|not spicy|non[- ]spicy)\b/.test(t);
  const spicy =
    !mild && !/less spicy/.test(t) && /\b(spicy|teekha|tikha)\b/.test(t);
  s.filters = {
    diet,
    exclude_allergens: requested,
    max_eta: Number(minutes?.[1]) || f.max_eta,
    min_spice: mild ? undefined : spicy ? 4 : f.min_spice,
    max_spice: spicy ? undefined : mild ? 2 : f.max_spice,
  };
  return { description, max, mins: Number(minutes?.[1]) };
}
export function fits(d: Food, s: State, p: Profile) {
  const { diet, exclude_allergens, max_eta, min_spice, max_spice } =
    s.filters ?? {};
  return (
    allowed(d, p) &&
    search([d], { diet, exclude_allergens, max_eta, min_spice, max_spice }, p)
      .length === 1
  );
}
