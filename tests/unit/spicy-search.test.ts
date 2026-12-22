import { expect, it, vi } from "vitest";
import dishes from "../../data/original/dishes.json";
import restaurants from "../../data/original/restaurants.json";
import { respond } from "../../src/backend/application/agent/agent";
import type {
  MCP,
  State,
} from "../../src/backend/application/agent/agent-types";
import { search } from "../../src/backend/domain/catalogue/search";
import { travel } from "../../src/backend/domain/delivery/eta-calculator";
import { profileSchema } from "../../src/shared/schemas/profile";
import { food, filters } from "../../src/shared/schemas/catalogue";
import type { Cart } from "../../src/shared/types/cart";

const profile = profileSchema.parse({ city: "Bengaluru", diet: "veg" });
const menu = restaurants
  .filter((r) => r.city === profile.city)
  .flatMap((r) =>
    dishes
      .filter((d) => d.restaurant_id === r.id)
      .map((d) =>
        food.parse({
          ...d,
          restaurant: r.name,
          cuisine: r.cuisine,
          open: r.is_open,
          eta: d.prep_minutes + travel(r, profile),
        }),
      ),
  );
const request =
  "Order something spicy and vegetarian under ₹300 that arrives within 30 minutes. No peanuts.";

async function run(text: string, query: string, cuisine = "") {
  const state: State = {};
  const cart: Cart = {
    items: [],
    total: 0,
    eta: 0,
    budget: 500,
    host: true,
    locked: false,
    group: false,
    version: 0,
    address: "City centre",
  };
  const calls: string[] = [];
  const mcp: MCP = {
    call: async (name, args = {}) => {
      calls.push(name);
      switch (name) {
        case "view_cart":
          return { cart };
        case "search_restaurants":
        case "get_recommendations":
          return {
            restaurants: [],
            dishes: search(menu, filters.parse(args), profile),
          };
        case "add_to_cart": {
          const d = menu.find((d) => d.id === args.dish_id)!;
          const quantity = Number(args.quantity);
          cart.items.push({
            ...d,
            quantity,
            by: "Guest",
            member: "self",
            mine: true,
          });
          cart.total = d.price * quantity;
          cart.eta = d.eta;
          cart.version++;
          return { cart };
        }
        case "preview_order":
          return {
            cart,
            confirmation_id: "preview",
            expires_at: "later",
            over_budget: false,
            high_value: false,
          };
        default:
          throw Error("Unexpected tool " + name);
      }
    },
  } as MCP;
  const interpret = vi.fn(async () => ({
    query,
    cuisine,
    quantity: 1,
    max_total: 300,
    max_minutes: 30,
    spicy: true,
    ambiguous: false,
  }));
  const reply = await respond(text, profile, state, mcp, () => {}, interpret);
  return { reply, state, calls, interpret };
}
it.each([
  request,
  "Order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian",
  "Order spicy veg food within 30 minutes under Rs. 300 without peanuts",
])(
  "keeps broad constraints independent of model keywords in %s",
  async (text) => {
    const { reply, state, calls, interpret } = await run(
      text,
      "spicy vegetarian",
      "Indian",
    );
    expect(interpret).not.toHaveBeenCalled();
    expect(state.filters).toMatchObject({
      diet: "veg",
      min_spice: 4,
      max_eta: 30,
      exclude_allergens: ["peanut"],
    });
    expect(state.cap).toBe(299);
    expect(reply.phase).toBe("confirm");
    expect(reply.preview?.items[0]).toMatchObject({
      id: "D2114",
      quantity: 1,
      price: 272,
      eta: 20,
      spice_level: 4,
      allergens: [],
    });
    expect(calls).not.toContain("place_order");
  },
);
it("keeps spice, allergy, budget and time limits when a named dish is unavailable", async () => {
  const { reply, calls } = await run(
    "Order spicy vegetarian pizza under ₹300 within 30 minutes, no peanuts",
    "pizza",
  );
  expect(reply.phase).toBe("alternative");
  expect(reply.foods?.length).toBeGreaterThan(0);
  for (const d of reply.foods ?? []) {
    expect(d.spice_level).toBeGreaterThanOrEqual(4);
    expect(d.price).toBeLessThan(300);
    expect(d.eta).toBeLessThanOrEqual(30);
    expect(d.veg_type).toBe("veg");
    expect(d.allergens).not.toContain("peanut");
  }
  expect(calls).not.toContain("add_to_cart");
});
it("keeps specific search terms outside the local dish dictionary", async () => {
  const { state, interpret } = await run(
    "Order spicy vegetarian momos under ₹300",
    "momos",
  );
  expect(interpret).toHaveBeenCalledOnce();
  expect(state.filters?.query).toBe("momos");
});
it("asks before changing constraints when no spicy food fits", async () => {
  const { reply, calls } = await run(
    "Order spicy vegetarian food under ₹10 within 30 minutes, no peanuts",
    "spicy",
  );
  expect(reply.phase).toBe("alternative");
  expect(reply.foods).toEqual([]);
  expect(calls).not.toContain("add_to_cart");
});
