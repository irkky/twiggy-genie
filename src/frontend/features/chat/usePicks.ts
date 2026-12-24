import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/frontend/services/api-client";
import { photo } from "@/frontend/utils/food-images";
import {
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
  const picks = useMemo(
    () =>
      enabled
        ? recommend(menu.filter(photo), profile, taste, {
            meal,
            weather,
            budget: remainingBudget(profile, cart),
            restaurant: cart?.items[0]?.restaurant_id,
          })
        : [],
    [enabled, menu, profile, taste, meal, weather, cart],
  );
  return { picks, meal, weather, returning: !!taste.count } as const;
}
