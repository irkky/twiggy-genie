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
      const r = restaurant.parse(x.r),
        d = dish.parse(x.d);
      rests.set(r.id, r);
      return {
        ...d,
        eta: d.prep_minutes + travel(r, hp),
        restaurant: r.name,
        cuisine: r.cuisine,
        open: r.is_open,
      };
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
