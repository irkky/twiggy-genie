import type { Filters } from "../../../shared/types/food";
import type { Cart } from "../../../shared/types/cart";
import type { Profile } from "../../../shared/types/profile";
import type { Message } from "../../../shared/types/message";
import type { MCP, State } from "./agent-types";
import { type browseIntent, score } from "./dialogue";
import { description, ordinal } from "./conversation";
import { names } from "./follow-ups";
import type { Constraints } from "../nlu/constraints";
import { applyPreferences, included } from "./preferences";

import { search } from "../../domain/catalogue/search";
import { distinct, explain, family } from "./recovery";

// Keep the search separate from the cart. Browsing an alternative never replaces a line.
export async function browse(
  t: string,
  plan: ReturnType<typeof browseIntent>,
  s: State,
  c: Cart,
  p: Profile,
  m: MCP,
  named: string | undefined,
  limits: Constraints,
  quantity?: number,
): Promise<Omit<Message, "role">> {
  const { source, rank, fresh, more } = plan;
  // A new browse turn must never inherit a pending replacement action.
  s.swap = undefined;
  const previous = s.filters;
  const next: State = { filters: s.filters, cap: s.cap, unitCap: s.unitCap };
  const nextPreferences = applyPreferences(limits, next);
  const f: Filters = { ...next.filters };
  if (rank?.field === "spice_level" && rank.relative) {
    if (rank.direction === 1) f.min_spice = undefined;
    else f.max_spice = undefined;
  }
  const category = t.match(
    /\b(south indian|north indian|chinese|street food|healthy|seafood|desserts?)\b/,
  )?.[0];
  const keep = !fresh && !named && !category && s.topic !== "cart";
  f.query = category?.startsWith("dessert")
    ? undefined
    : (named ?? (keep ? previous?.query : undefined));
  f.cuisine = category?.startsWith("dessert")
    ? "Desserts"
    : (category ?? (keep ? previous?.cuisine : undefined));
  if (/\b(same restaurant|this restaurant|same place)\b/.test(t)) {
    const place =
      source.find((x) => x.id === s.focus) ?? source[0] ?? c.items[0];
    if (!place)
      return { text: "Which restaurant should I look at?", phase: "clarify" };
    f.restaurant_id = place.restaurant_id;
  } else if (keep) f.restaurant_id = previous?.restaurant_id;
  const last = keep ? s.browse : undefined;
  const sort = rank ?? last?.rank;
  // Changing a different preference should not undo earlier comparisons.
  const bounds = (last?.bounds ?? []).filter(({ field }) => {
    if (rank?.field === field) return false;
    if (field === "price") return !nextPreferences.max;
    if (field === "eta") return !nextPreferences.mins;
    if (field === "spice_level")
      return !/\b(mild|spicy|light|teekha|tikha|kam mirch)\b/.test(t);
    return true;
  });
  const q = quantity ?? (keep ? (s.qty ?? 1) : 1);
  const index = ordinal(t);
  const anchor =
    index != null
      ? source[index]
      : (source.find((x) => x.id === s.focus) ?? source[0]);
  const explicitBound = t.match(/\bthan (?:rs\.? *)?(\d+)\b/);
  if (rank?.relative) {
    const limit = explicitBound
      ? rank.direction * Number(explicitBound[1])
      : anchor && score(anchor, rank);
    if (limit != null) bounds.push({ ...rank, limit });
  }
  if (rank?.relative && index != null && !anchor)
    return {
      text: "I can’t find that choice. Which dish should I compare against?",
      phase: "clarify",
    };
  const budget = next.cap ?? p.budget;
  const max_price = Math.min(next.unitCap ?? Infinity, Math.floor(budget / q));
  // MCP admits at most 500 results, the full city catalogue in this dataset.
  const { dishes } = await m.call("search_restaurants", {
    query: f.query,
    cuisine: f.cuisine,
    restaurant_id: f.restaurant_id,
    open_only: false,
    limit: 500,
  });
  const seen = more
    ? [...new Set([...(last?.seen ?? []), ...(s.options ?? []).map(family)])]
    : [];
  const skipped = new Set(seen);
  const dishTerm = f.query?.match(names)?.[1];
  const valid = search(dishes, { ...f, max_price }, p).filter(
    (x) =>
      included(x, s) &&
      !skipped.has(family(x)) &&
      (!dishTerm ||
        dishTerm !== f.query ||
        x.name.toLowerCase().includes(dishTerm)) &&
      bounds.every((b) => score(x, b) < b.limit),
  );
  if (sort) valid.sort((a, b) => score(a, sort) - score(b, sort));
  const options = distinct(valid);
  if (!options.length) {
    if (
      !more &&
      (!rank?.relative ||
        explicitBound ||
        limits.exclude.length ||
        limits.diet ||
        limits.amount ||
        limits.minutes)
    ) {
      s.options = [];
      s.focus = undefined;
      s.filters = f;
      s.cap = next.cap;
      s.unitCap = next.unitCap;
      s.browse = { rank: sort, bounds, seen };
      s.topic = "offers";
    }
    const cause = explain(dishes, { ...f, max_price }, p);
    const reason = more
      ? "I’ve run out of different matches"
      : rank?.relative && anchor && !explicitBound
        ? rank.field === "price" && rank.direction === 1
          ? "I couldn’t find anything cheaper than ₹" +
            anchor.price +
            " per portion"
          : "I couldn’t improve on " + description(anchor, q)
        : "I couldn’t find a match";
    return {
      text: cause
        ? cause + " Would you like to try another dish?"
        : reason +
          " within your preferences and ₹" +
          budget +
          " budget. " +
          (f.query || f.cuisine || f.restaurant_id
            ? "I can check the whole menu."
            : "You can change the budget or delivery time.") +
          (c.items.length ? " Your cart is unchanged." : ""),
      phase: "alternative",
    };
  }
  s.browse = { rank: sort, bounds, seen };
  s.options = options;
  s.focus = options[0].id;
  s.topic = "offers";
  s.filters = f;
  s.cap = next.cap;
  s.unitCap = next.unitCap;
  s.qty = q;
  const top = options[0];
  const intro = limits.minutes
    ? "Within " + limits.minutes + " minutes, I’d suggest "
    : limits.amount
      ? "For your budget, I’d pick "
      : limits.diet
        ? "For your " + limits.diet + " preference, try "
        : sort
          ? "For the " + sort.label + " in this search, I’d pick "
          : more
            ? "Another option is "
            : "I found ";
  const detail =
    sort?.field === "spice_level"
      ? " Spice level " + top.spice_level + "/5."
      : " Rated " + top.rating.toFixed(1) + "/5.";
  const cart = c.items.length ? " Your cart is unchanged." : "";
  const context =
    rank && !more
      ? " I checked matches in " + p.city + " up to ₹" + budget + "."
      : "";
  return {
    text: intro + description(top, q) + "." + detail + context + cart,
    foods: options,
    phase: "suggest",
  };
}
