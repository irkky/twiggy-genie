import { allowed } from "@/shared/dietary";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/frontend/services/api-client";
import { photo } from "@/frontend/utils/food-images";
import {
  familyName,
  learn,
  mealAt,
  recommend,
  remainingBudget,
  weatherTTL,
  type Meal,
  type Weather,
} from "@/shared/recommendations";
import type { Cart } from "@/shared/types/cart";
import type { Food } from "@/shared/types/food";
import type { Order } from "@/shared/types/order";
import type { Profile } from "@/shared/types/profile";

export function usePicks(
  enabled: boolean,
  profile: Profile,
  orders: Order[],
  menu: Food[],
  cart?: Cart,
) {
  const { city } = profile;
  const [meal, setMeal] = useState<Meal>(() => mealAt(Date.now()));
  useEffect(() => {
    const timer = setInterval(() => setMeal(mealAt(Date.now())), 60_000);
    return () => clearInterval(timer);
  }, []);
  const { data } = useQuery({
    queryKey: ["weather", city],
    enabled,
    staleTime: weatherTTL,
    refetchInterval: weatherTTL,
    retry: false,
    queryFn: () =>
      api<{ weather: Weather | null }>(
        "weather?city=" + encodeURIComponent(city),
      ),
  });
  const weather = data?.weather;
  const taste = useMemo(() => learn(orders), [orders]);
  const sections = useMemo(() => {
    const budget = remainingBudget(profile, cart);
    const options = enabled ? menu.filter(photo) : [];
    const context = {
      meal,
      weather,
      budget,
      restaurant: cart?.items[0]?.restaurant_id,
    } as const;
    const picks = recommend(options, profile, taste, context);
    const inCart = menu.filter(
      (d) =>
        enabled &&
        cart?.items.some((i) => i.id === d.id && i.mine) &&
        !picks.some((x) => x.dish.id === d.id),
    );
    const seen = new Set([
      ...picks.map((x) => x.family),
      ...inCart.map(familyName),
    ]);
    const eligible = (enabled ? menu : []).filter(
      (d) =>
        d.open &&
        allowed(d, profile) &&
        d.price <= budget &&
        (!context.restaurant || context.restaurant === d.restaurant_id),
    );
    function distinct(list: Food[]) {
      const items: Food[] = [];
      for (const d of list) {
        const key = familyName(d);
        if (seen.has(key)) continue;
        seen.add(key);
        items.push(d);
        if (items.length === 3) break;
      }
      return items;
    }
    const similar = taste.count
      ? distinct(
          recommend(
            eligible.filter((d) => !seen.has(familyName(d))),
            profile,
            taste,
            { ...context, style: "similar" },
          ).map((x) => x.dish),
        )
      : [];
    const seasonal =
      weather && weather !== "pleasant"
        ? distinct(
            recommend(
              eligible.filter((d) => !seen.has(familyName(d))),
              profile,
              taste,
              { ...context, forWeather: true },
            )
              .filter((x) => x.seasonal)
              .map((x) => x.dish),
          )
        : [];
    const fast = distinct(
      eligible
        .filter((d) => d.eta <= 30)
        .sort((a, b) => a.eta - b.eta || b.rating - a.rating),
    );
    const value = distinct(
      eligible.sort((a, b) => a.price - b.price || b.rating - a.rating),
    );
    const last = taste.last;
    const reorder =
      last &&
      cart &&
      !cart.group &&
      !cart?.items.length &&
      last.summary.items.every((i) => eligible.some((d) => d.id === i.id)) &&
      last.summary.items.reduce(
        (sum, i) =>
          sum + (eligible.find((d) => d.id === i.id)?.price ?? 0) * i.quantity,
        0,
      ) <= budget
        ? last
        : undefined;
    return { picks, inCart, similar, seasonal, fast, value, budget, reorder };
  }, [enabled, profile, menu, meal, weather, cart, taste]);
  return { ...sections, meal, weather, returning: !!taste.count } as const;
}
