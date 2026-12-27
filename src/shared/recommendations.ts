import {
  matchesAttribute,
  relevance,
  type Retrieval,
} from "./constants/food-search";
import type { Craving, RecommendationStyle } from "./constants/recommendations";
import { allowed } from "./dietary";
import type { Cart } from "./types/cart";
import type { Food } from "./types/food";
import type { Order } from "./types/order";
import type { Profile } from "./types/profile";

export type Weather = "rain" | "hot" | "cold" | "pleasant";
export const weatherTTL = 30 * 60_000;
const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  hourCycle: "h23",
});
export function mealAt(now: number) {
  const h = Number(clock.format(now));
  return h < 5 || h >= 23
    ? "late night"
    : h < 11
      ? "breakfast"
      : h < 16
        ? "lunch"
        : h < 19
          ? "evening snacks"
          : "dinner";
}
export type Meal = ReturnType<typeof mealAt>;
export const meals: Readonly<Record<Meal, RegExp>> = {
  breakfast: /dosa|idli|upma|paratha|medu vada/i,
  lunch: /thali|rice|bowl|biryani|salad|khichdi/i,
  "evening snacks": /chaat|puri|pav|bhaji|dabeli|roll|vada/i,
  dinner: /dal|curry|thali|biryani|masala|kadai|khichdi/i,
  "late night": /roll|noodles|dosa|khichdi|brownie/i,
};
const weatherMatch = {
  rain: /vada|pav|bhaji|roll|paratha|chilli/i,
  hot: /salad|chaat|fruit|rasmalai|lemon/i,
  cold: /curry|dal|khichdi|masala|biryani|paratha/i,
};
export function familyName(d: Pick<Food, "name">) {
  return d.name.replace(/ \((Combo|Special|Large|Regular)\)$/, "");
}
type Affinity = Map<string, { count: number; weight: number }>;
function record(map: Affinity, keys: string[], weight: number) {
  for (const k of new Set(keys)) {
    const prev = map.get(k);
    map.set(k, {
      count: (prev?.count ?? 0) + 1,
      weight: (prev?.weight ?? 0) + weight,
    });
  }
}
// History arrives newest first. Count a family once per order, regardless of quantity.
export function personalDelivery(o: Order) {
  return (
    o.status === "DELIVERED" && !o.summary.group && o.summary.items.length > 0
  );
}
export function learn(orders: Order[]) {
  const delivered = orders.slice(0, 50).filter(personalDelivery);
  const dishes: Affinity = new Map(),
    cuisines: Affinity = new Map(),
    restaurants: Affinity = new Map(),
    habits: Affinity = new Map();
  let spice = 0,
    weight = 0,
    spend = 0;
  delivered.forEach(({ summary, created }, i) => {
    const w = 1 / (1 + i / 5);
    const items = summary.items;
    record(dishes, items.map(familyName), w);
    record(
      cuisines,
      items.map((d) => d.cuisine),
      w,
    );
    record(
      restaurants,
      items.map((d) => d.restaurant_id),
      w,
    );
    const at = Date.parse(created);
    if (Number.isFinite(at))
      record(
        habits,
        items.map((d) => mealAt(at) + "/" + familyName(d)),
        w,
      );
    spice += (w * items.reduce((n, d) => n + d.spice_level, 0)) / items.length;
    weight += w;
    spend += summary.total;
  });
  return {
    dishes,
    cuisines,
    restaurants,
    habits,
    count: delivered.length,
    last: delivered[0],
    spice: weight ? spice / weight : undefined,
    average: delivered.length
      ? Math.round(spend / delivered.length)
      : undefined,
  };
}
export function remainingBudget(profile: Profile, cart?: Cart, cap?: number) {
  return (
    Math.min(profile.budget, cart?.budget ?? Infinity, cap ?? Infinity) -
    (cart?.total ?? 0)
  );
}
export type Taste = ReturnType<typeof learn>;
export type Context = {
  meal: Meal;
  weather?: Weather | null;
  style?: RecommendationStyle;
  craving?: Craving;
  retrieval?: Retrieval;
  budget?: number;
  restaurant?: string;
  seen?: string[];
  more?: boolean;
  forWeather?: boolean;
};
// Soft boosts only. The catalogue does not verify flavour, satiety or nutrition.
function cravingScore(
  craving: Craving | undefined,
  name: string,
  d: Food,
  budget: number,
) {
  switch (craving) {
    case "tangy":
    case "hearty":
    case "comfort":
      return matchesAttribute(name, craving)
        ? craving === "tangy"
          ? 6
          : 5
        : 0;
    case "treat":
      return d.cuisine === "Desserts" ? 6 : 0;
    case "value":
      return (-10 * d.price) / Math.max(1, budget);
    case "quick":
      return -d.eta / 4;
    default:
      return 0;
  }
}
const affinity = (map: Affinity, key: string) =>
  Math.log2(1 + (map.get(key)?.weight ?? 0));

// Callers supply a city-scoped, policy-filtered menu. Apply the current profile
// again so a stale welcome card can never override a changed restriction.
export function recommend(
  menu: Food[],
  p: Profile,
  taste: Taste,
  context: Context,
) {
  const { meal, weather, style = "personal", restaurant, seen = [] } = context;
  const budget = Math.min(p.budget, context.budget ?? p.budget);
  const last = taste.last?.summary.items ?? [];
  const spice = p.spice ?? taste.spice;
  const cuisine = p.cuisine?.trim().toLowerCase();
  const scored = menu
    .flatMap((d) => {
      if (
        !d.open ||
        !allowed(d, p) ||
        d.price > budget ||
        (restaurant && restaurant !== d.restaurant_id)
      )
        return [];
      const family = familyName(d);
      const familiar = taste.dishes.has(family);
      if (
        (style === "new" && familiar) ||
        ((style === "new" || context.more) && seen.includes(family)) ||
        (style === "favourites" && !familiar)
      )
        return [];
      const seasonal =
        !!weather &&
        weather !== "pleasant" &&
        weatherMatch[weather].test(family);
      const timely = meals[meal].test(family);
      const similar = last.some(
        (x) => x.cuisine === d.cuisine || x.restaurant_id === d.restaurant_id,
      );
      if (
        style === "similar" &&
        (!similar || last.some((x) => familyName(x) === family))
      )
        return [];
      const match = context.retrieval ? relevance(d, context.retrieval) : 0;
      if (context.retrieval && !match) return [];
      const score =
        cravingScore(context.craving, family, d, budget) +
        (cuisine && d.cuisine.toLowerCase() === cuisine ? 5 : 0) +
        (spice == null
          ? 0
          : (p.spice != null ? 3 : 1.2) *
            (1 - Math.abs(d.spice_level - spice) / 5)) +
        2 * affinity(taste.dishes, family) +
        affinity(taste.cuisines, d.cuisine) +
        0.6 * affinity(taste.restaurants, d.restaurant_id) +
        affinity(taste.habits, meal + "/" + family) +
        (timely ? 1.6 : 0) +
        (seasonal ? (context.forWeather ? 8 : 2) : 0) +
        d.rating -
        d.eta / 60 -
        d.price / Math.max(1, budget) -
        (taste.average
          ? Math.abs(d.price - taste.average) / Math.max(taste.average, budget)
          : 0) -
        (style === "personal" && seen.includes(family) ? 2 : 0);
      return [
        { dish: d, family, match, score, seasonal, timely, similar, familiar },
      ];
    })
    .sort(
      (a, b) =>
        b.match - a.match ||
        b.score - a.score ||
        a.dish.id.localeCompare(b.dish.id),
    );
  const unique = new Map<string, (typeof scored)[number]>();
  for (const x of scored) if (!unique.has(x.family)) unique.set(x.family, x);
  const choices = [...unique.values()];
  // Leave room for discovery alongside repeat favourites.
  if (
    !context.retrieval &&
    style === "personal" &&
    choices.slice(0, 3).every((x) => x.familiar)
  ) {
    const novel = choices.findIndex((x) => !x.familiar);
    if (novel >= 3) choices.splice(2, 0, choices.splice(novel, 1)[0]);
  }
  return choices.slice(0, 3);
}
