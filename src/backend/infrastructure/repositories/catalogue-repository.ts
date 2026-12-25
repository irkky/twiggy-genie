import type { PoolClient } from "pg";
import { travel } from "../../domain/delivery/eta-calculator";
import { check } from "../../domain/problem";
import { dish, restaurant } from "../../../shared/schemas/catalogue";
import type { Profile } from "../../../shared/types/profile";
import type { Food } from "../../../shared/types/food";
export class CatalogueRepository {
  constructor(private readonly c: PoolClient) {}
  async load(
    hp: Profile,
    owner: string,
    selection: "city" | "cart" | "none",
    requested?: string,
  ) {
    const { rows } =
      selection === "none"
        ? { rows: [] }
        : await this.c.query<{ r: unknown; d: unknown }>(
            "select r.record as r,d.record as d from restaurants r join dishes d on d.restaurant_id=r.id where r.record->>'city'=$1 and ($2::boolean or d.id=$3 or d.id in (select dish from items where owner=$4)) order by d.id",
            [hp.city, selection === "city", requested ?? null, owner],
          );
    const rests = new Map<string, ReturnType<typeof restaurant.parse>>();
    const foods: Food[] = rows.map((x) => {
      const { place, food } = catalogueFood(x, hp);
      rests.set(place.id, place);
      return food;
    });
    const byId = new Map(foods.map((d) => [d.id, d]));
    const find = (id: string) => {
      const d = byId.get(id);
      check(d, "Dish unavailable in this city.");
      return d;
    };
    return { foods, rests, find };
  }
}

export function catalogueFood(
  row: { r: unknown; d: unknown },
  profile: Profile,
) {
  const place = restaurant.parse(row.r),
    data = dish.parse(row.d);
  const food: Food = {
    ...data,
    eta: data.prep_minutes + travel(place, profile),
    restaurant: place.name,
    cuisine: place.cuisine,
    open: place.is_open,
  };
  return { place, food };
}
