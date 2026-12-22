import dishes from "../../data/original/dishes.json";
import restaurants from "../../data/original/restaurants.json";
import { it, expect } from "vitest";
import { allowed } from "../../src/backend/domain/policies/dietary-policy";
import { stage } from "../../src/backend/domain/orders/order-lifecycle";
import { travel } from "../../src/backend/domain/delivery/eta-calculator";
import { profileSchema } from "../../src/shared/schemas/profile";
import { dish } from "../../src/shared/schemas/catalogue";
it("validates all dish identifiers, menus and relationships", () => {
  expect(new Set(dishes.map((d) => d.id)).size).toBe(3000);
  expect(new Set(restaurants.map((d) => d.id)).size).toBe(120);
  for (const r of restaurants)
    expect(dishes.filter((x) => x.restaurant_id === r.id)).toHaveLength(25);
});
it("checks diet and allergen rules across catalogue", () => {
  const bad = dishes
    .map((d) => dish.parse(d))
    .filter(
      (d) =>
        allowed(d, { diet: "jain", allergens: [] }) !==
          (d.veg_type === "veg" && d.jain_friendly) ||
        allowed(d, { diet: "eggetarian", allergens: [] }) !==
          (d.veg_type !== "nonveg") ||
        allowed(d, { diet: "veg", allergens: [] }) !== (d.veg_type === "veg") ||
        d.allergens.some((a) =>
          allowed(
            d,
            profileSchema.parse({
              diet: "nonveg",
              allergens: [a],
              city: "Delhi",
            }),
          ),
        ),
    );
  expect(bad).toEqual([]);
});
it("simulates stage boundaries", () =>
  expect([0, 10, 25, 50, 90].map((x) => stage(x))).toEqual([
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
  ]));
it("uses Haversine travel minutes", () =>
  expect(
    travel(
      restaurants[84],
      profileSchema.parse({ city: "Bengaluru", diet: "veg" }),
    ),
  ).toBe(8));
