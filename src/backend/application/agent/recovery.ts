import type { Food, Filters } from "../../../shared/types/food";
import type { Profile } from "../../../shared/types/profile";
import { allowed } from "../../domain/policies/dietary-policy";
import { search } from "../../domain/catalogue/search";
import type { MCP, State } from "./agent-types";
import { included } from "./preferences";

export function family(x: Food) {
  return (
    x.restaurant_id +
    " " +
    x.name.replace(/ \((Combo|Special|Regular|Large)\)$/, "")
  );
}

export function distinct(list: Food[]) {
  const seen = new Set<string>();
  return list
    .filter((d) => {
      const k = family(d);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 3);
}

// Only diagnose what the profile-filtered catalogue establishes. A missing
// record doesn't prove that a restaurant is closed or that a dish is safe.
export function explain(pool: Food[], f: Filters, p: Profile) {
  if (!pool.length) return;
  const open = pool.filter((d) => d.open);
  if (!open.length) return "The matching restaurants are closed.";
  const diet = open.filter((d) =>
    allowed(d, { diet: f.diet ?? p.diet, allergens: [] }),
  );
  if (!diet.length)
    return "The available matches conflict with your dietary preference.";
  const eligible = diet.filter((d) =>
    allowed(d, {
      diet: f.diet ?? p.diet,
      allergens: f.exclude_allergens ?? [],
    }),
  );
  if (!eligible.length)
    return "I couldn’t verify a match against your allergen exclusions.";
  const affordable = eligible.filter(
    (d) => d.price <= (f.max_price ?? Infinity),
  );
  if (!affordable.length)
    return "The matching dishes exceed your remaining budget.";
  const timely = affordable.filter((d) => d.eta <= (f.max_eta ?? Infinity));
  if (!timely.length)
    return "The available matches take longer than " + f.max_eta + " minutes.";
  if (
    timely.every(
      (d) =>
        d.spice_level < (f.min_spice ?? 0) ||
        d.spice_level > (f.max_spice ?? 5),
    )
  )
    return "None of the matches fit your spice preference.";
}

export async function recovery(
  m: MCP,
  p: Profile,
  s: State,
  room: number,
  q: number,
  term?: string,
) {
  s.alternativeFor = term?.slice(0, 120);
  if (room <= 0) return;
  const f = s.filters ?? {};
  const { dishes } = await m.call("get_recommendations", {
    restaurant_id: f.restaurant_id,
    open_only: false,
    limit: 500,
  });
  const pool = dishes.filter(
    (d) =>
      d.id !== s.swap &&
      included(d, s) &&
      allowed(d, p) &&
      (!f.restaurant_id || d.restaurant_id === f.restaurant_id),
  );
  const limits = {
    ...f,
    query: undefined,
    cuisine: undefined,
    max_price: Math.min(s.unitCap ?? Infinity, Math.floor(room / q)),
  };
  const exact = search(
    pool,
    { query: term, cuisine: f.cuisine, open_only: false },
    p,
  ).filter(
    (d) =>
      !term ||
      d.name.toLowerCase().includes(term.toLowerCase()) ||
      d.restaurant.toLowerCase().includes(term.toLowerCase()),
  );
  const keywords = term?.toLowerCase().split(/\s+/) ?? [];
  const similarity = (d: Food) =>
    Number(!!f.cuisine && d.cuisine === f.cuisine) +
    keywords.filter((word) => d.name.toLowerCase().includes(word)).length;
  const choices = search(pool, limits, p).sort(
    (a, b) => similarity(b) - similarity(a),
  );
  s.options = distinct(choices);
  return (
    explain(exact, limits, p) ??
    (term && !exact.length
      ? "I couldn’t find that dish on the eligible menus in " + p.city + "."
      : undefined)
  );
}
