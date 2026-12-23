import type { Food, Filters } from "../../../shared/types/food";
import type { Cart } from "../../../shared/types/cart";
import type { Profile } from "../../../shared/types/profile";
import type { Message } from "../../../shared/types/message";
import type { MCP, State } from "./agent-types";
import { type browseIntent, score } from "./dialogue";
import { description, ordinal } from "./conversation";
import { names } from "./follow-ups";
import type { Constraints } from "../nlu/constraints";
import { applyPreferences } from "./preferences";

function family(x: Food) {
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
  const q = keep && s.options?.length ? (s.qty ?? 1) : 1;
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
    ...f,
    max_price,
    limit: 500,
  });
  const seen = more
    ? [...new Set([...(last?.seen ?? []), ...(s.options ?? []).map(family)])]
    : [];
  const skipped = new Set(seen);
  const dishTerm = f.query?.match(names)?.[1];
  const valid = dishes.filter(
    (x) =>
      !skipped.has(family(x)) &&
      (!dishTerm ||
        dishTerm !== f.query ||
        x.name.toLowerCase().includes(dishTerm)) &&
      bounds.every((b) => score(x, b) < b.limit),
  );
  if (sort) valid.sort((a, b) => score(a, sort) - score(b, sort));
  const options = distinct(valid);
  if (!options.length) {
    if (!more && (!rank?.relative || explicitBound)) {
      s.options = [];
      s.focus = undefined;
      s.filters = f;
      s.cap = next.cap;
      s.unitCap = next.unitCap;
      s.browse = { rank: sort, bounds, seen };
      s.topic = "offers";
    }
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
      text:
        reason +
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
  const intro = sort
    ? "For the " + sort.label + " in this search, I’d pick "
    : more
      ? "Another option is "
      : "I found ";
  const detail =
    sort?.field === "rating"
      ? " Rated " + top.rating.toFixed(1) + "/5."
      : sort?.field === "spice_level"
        ? " Spice level " + top.spice_level + "/5."
        : "";
  const cart = c.items.length ? " Your cart is unchanged." : "";
  const context =
    sort && !more
      ? " I checked matches in " + p.city + " up to ₹" + budget + "."
      : "";
  return {
    text: intro + description(top, q) + "." + detail + context + cart,
    foods: options,
    phase: "suggest",
  };
}
