import type { Cart } from "../../../shared/types/cart";
import type { Profile } from "../../../shared/types/profile";
import type { Message } from "../../../shared/types/message";
import type { Food, Filters } from "../../../shared/types/food";
import type { Understanding } from "../nlu/understand";
import type { Resolution } from "../nlu/entity";
import { included, applyPreferences } from "./preferences";
import { resolveCatalogue } from "../catalogue-resolution";
import type { MCP, State } from "./agent-types";

function attach(
  turn: Understanding,
  kind: "restaurant" | "dish" | "ordinal" | "reference",
  result: Resolution,
) {
  const target = [...turn.mentions].reverse().find((m) => m.kind === kind);
  if (target)
    target.resolution = {
      status: result.status,
      candidates: result.candidates,
    };
}

// Snapshot positions are resolved before any new catalogue sort. Only the agent
// holds actual IDs. Provider output is never accepted as a trusted ID.
export function presented(turn: Understanding, s: State) {
  const choices = s.options ?? [];
  const focused = choices.find((x) => x.id === s.focus);
  const index = turn.index;
  const dish = turn.entities.dish;
  const matches = dish
    ? choices.filter((d) => d.name.toLowerCase().includes(dish))
    : choices;
  const selected =
    index != null
      ? choices[index]
      : focused && matches.includes(focused)
        ? focused
        : matches.length === 1
          ? matches[0]
          : undefined;
  if (selected) {
    const result = resolveCatalogue("", choices, { trustedId: selected.id });
    attach(turn, index == null ? "reference" : "ordinal", result);
    if (dish && matches.includes(selected)) attach(turn, "dish", result);
  }
  return selected;
}

export async function lookup(
  m: MCP,
  turn: Understanding,
  filters: Filters,
  term: string | undefined,
  s: State,
  preferred?: string,
) {
  let restaurantId = filters.restaurant_id;
  const restaurant = turn.entities.restaurant;
  if (restaurant) {
    const directory = await m.call("search_restaurants", {
      open_only: false,
      limit: 1,
    });
    const list = directory.restaurants.map((r) => ({ ...r, open: r.is_open }));
    const place = resolveCatalogue(restaurant, list);
    attach(turn, "restaurant", place);
    if (!place.selected) {
      return {
        foods: [],
        places: place.records.slice(0, 3).map((r) => r.name),
        status: place.status,
      };
    }
    if (restaurantId && restaurantId !== place.selected.id)
      return { foods: [], status: "unavailable" as const };
    restaurantId = place.selected.id;
    s.filters = { ...s.filters, restaurant_id: restaurantId, query: term };
  }
  const query =
    turn.fuzzy?.query ?? term ?? (restaurant ? undefined : filters.query);
  const { dishes } = await m.call("search_restaurants", {
    ...filters,
    restaurant_id: restaurantId,
    query,
    limit: 120,
  });
  const pool = dishes.filter(
    (x) =>
      included(x, s) &&
      x.id !== s.swap &&
      x.open &&
      (!restaurantId || x.restaurant_id === restaurantId),
  );
  if (!term) return { foods: pool, status: "unresolved" as const };
  const criteria = {
    variant: turn.entities.serving,
    truncated: dishes.length >= 120,
  };
  const linked = resolveCatalogue(query ?? term, pool, criteria);
  const preferredMatch =
    preferred && linked.status === "ambiguous"
      ? resolveCatalogue(query ?? term, pool, {
          ...criteria,
          restaurantId: preferred,
        })
      : undefined;
  const result = preferredMatch?.selected ? preferredMatch : linked;
  // Corrected spellings and model suggestions must be confirmed by picking a card.
  const suggestion =
    !!turn.fuzzy || (!turn.entities.dish && !!turn.inferred?.query);
  const status =
    suggestion && result.records.length ? "ambiguous" : result.status;
  attach(turn, "dish", { status, candidates: result.candidates });
  const selected: Food | undefined = suggestion ? undefined : result.selected;
  return { foods: result.records, selected, status };
}

export async function relatedOptions(
  turn: Understanding,
  contextual: Food | undefined,
  s: State,
  c: Cart,
  m: MCP,
  p: Profile,
): Promise<Omit<Message, "role"> | undefined> {
  const t = turn.canonical;
  const say = (text: string, extra: Omit<Message, "role" | "text">) => ({
    text,
    ...extra,
  });
  if (
    turn.restaurantReference ||
    /^make (?:it|that|this) (?:large|regular|special|combo)[.! ]*$/.test(t)
  ) {
    const choice =
      contextual ??
      (c.items.length === 1 && !s.options?.length ? c.items[0] : undefined);
    const places = new Set(s.options?.map((x) => x.restaurant_id));
    const anchor =
      choice ??
      (turn.restaurantReference && places.size === 1
        ? s.options?.[0]
        : undefined);
    if (!anchor)
      return say("Which displayed dish or restaurant do you mean?", {
        phase: "clarify",
      });
    const base = anchor.name.replace(
      / \((?:Regular|Large|Combo|Special)\)$/i,
      "",
    );
    applyPreferences(turn.limits, s);
    const { dishes } = await m.call("search_restaurants", {
      ...s.filters,
      restaurant_id: anchor.restaurant_id,
      query: turn.restaurantReference ? undefined : base,
      max_price: Math.min(s.unitCap ?? Infinity, s.cap ?? p.budget),
      limit: 60,
    });
    const options = dishes
      .filter(
        (x) =>
          included(x, s) &&
          x.open &&
          x.restaurant_id === anchor.restaurant_id &&
          (turn.restaurantReference ||
            x.name.toLowerCase() ===
              base.toLowerCase() + " (" + turn.entities.serving + ")"),
      )
      .slice(0, 3);
    if (!options.length) {
      s.options = [];
      s.focus = undefined;
      s.browse = undefined;
      s.swap = undefined;
      return say(
        "That option isn’t available at " +
          anchor.restaurant +
          ". Your cart is unchanged.",
        { phase: "clarify" },
      );
    }
    s.options = options;
    s.filters = { ...s.filters, restaurant_id: anchor.restaurant_id };
    s.browse = undefined;
    s.swap = undefined;
    s.focus = undefined;
    s.topic = "offers";
    s.qty = 1;
    return say(
      "Here are matching choices at " +
        anchor.restaurant +
        ". Which would you like?",
      { foods: options, phase: "suggest" },
    );
  }
}
