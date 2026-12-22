import { it, expect, vi } from "vitest";
import type {
  MCP,
  State,
} from "../../src/backend/application/agent/agent-types";
import { respond } from "../../src/backend/application/agent/agent";
import { search } from "../../src/backend/domain/catalogue/search";
import { filters, food } from "../../src/shared/schemas/catalogue";
import { profileSchema } from "../../src/shared/schemas/profile";
import type { Cart } from "../../src/shared/types/cart";
import dishes from "../../data/original/dishes.json";

const p = profileSchema.parse({ city: "Bengaluru", diet: "veg", budget: 500 });
const menu = [185, 265, 125, 155, 120, 110, 330, 420].map((price, i) =>
  food.parse({
    ...dishes[0],
    price,
    name: [
      "Dosa",
      "Idli",
      "Upma",
      "Thali",
      "Bhel Puri",
      "Vada Pav",
      "Pav Bhaji",
      "Lemon Rice",
    ][i],
    id: "D000" + (i + 1),
    restaurant: "Cafe " + i,
    open: true,
    veg_type: "veg",
    eta: [30, 25, 35, 40, 16, 22, 15, 13][i],
    spice_level: i === 2 ? 4 : 1,
    rating: 4 + i / 10,
    allergens: i === 4 ? ["peanut"] : [],
    cuisine: "Indian",
  }),
);
function thread(inCart = false, options = menu.slice(0, 2)) {
  const state: State = { options, qty: 1 };
  const cart: Cart = {
    group: false,
    locked: false,
    host: true,
    version: 3,
    budget: 500,
    address: "Centre",
    total: inCart ? 185 : 0,
    eta: 30,
    items: inCart
      ? [{ ...menu[0], quantity: 1, mine: true, by: "Guest", member: "self" }]
      : [],
  };
  const calls: string[] = [];
  const mcp = {
    call: async (name: string, args: Record<string, unknown> = {}) => {
      calls.push(name);
      if (name === "view_cart") return { cart };
      if (name === "preview_order")
        return { cart, confirmation_id: "new-preview", over_budget: false };
      if (name === "search_restaurants")
        return {
          restaurants: [],
          dishes: search(menu, filters.parse(args), p),
        };
      if (name === "get_order_history") return { orders: [] };
      throw Error("Unexpected tool " + name);
    },
  } as MCP;
  const provider = vi.fn(async () => {
    throw Error("No provider quota");
  });
  return {
    calls,
    mcp,
    state,
    provider,
    send: (t: string) => respond(t, p, state, mcp, () => {}, provider),
  };
}
it.each([
  "find the costliest one",
  "which costs the most?",
  "Show me the priciest",
  "highest price please",
  "most expensive one",
])("ranks the displayed choices for %s", async (t) => {
  const { send, provider, state, calls } = thread(true);
  const msg = await send(t);
  expect(msg.text).toContain("Idli");
  expect(state.focus).toBe(menu[1].id);
  expect(calls).toEqual(["view_cart"]);
  expect(provider).not.toHaveBeenCalled();
});
it("distinguishes explicit cart, menu, strict follow-up and displayed set", async () => {
  const { send, provider, calls } = thread(true, []);
  expect((await send("what is cheapest in my cart?")).text).toContain("Dosa");
  const options = (await send("what is the cheapest here?")).foods!;
  expect(options[0].price).toBe(110);
  const high = await send("find the most expensive of these");
  expect(high.text).toContain("Upma");
  const next = await send("anything more affordable?");
  expect(next.foods?.map((x) => x.price)).toEqual([110, 120]);
  expect((await send("any cheaper?")).phase).toBe("alternative");
  expect(provider).not.toHaveBeenCalled();
  expect(
    calls.every((x) => ["view_cart", "search_restaurants"].includes(x)),
  ).toBe(true);
});
it("applies new constraints before ranking and carries them through pagination", async () => {
  const { send, state } = thread(false, []);
  const first = await send(
    "fastest vegetarian meal under 300 within 40 minutes, no peanuts",
  );
  expect(first.foods?.map((x) => x.price)).toEqual([110, 265, 185]);
  const more = await send("what else?");
  expect(more.foods?.map((x) => x.price)).toEqual([125, 155]);
  expect(state.filters?.exclude_allergens).toContain("peanut");
  const mild = await send("mild");
  expect(
    mild.foods?.every(
      (x) =>
        x.spice_level <= 2 && x.price < 300 && !x.allergens.includes("peanut"),
    ),
  ).toBe(true);
});
it("never treats a cart reference as an approval", async () => {
  const { state, send, calls } = thread(true);
  state.pending = "old";
  const result = await send("please confirm my earlier shopping basket");
  expect(result.phase).toBe("confirm");
  expect(state.pending).toBe("new-preview");
  expect(calls).not.toContain("place_order");
});
it("distinguishes abandoned carts and historical orders", async () => {
  const { send, calls } = thread(false);
  expect((await send("checkout my previous cart")).text).toContain("empty");
  expect((await send("show my last order")).text).toContain("past orders");
  expect(calls).toEqual(["view_cart", "view_cart", "get_order_history"]);
});
it("retains the last focus after an unrecognized message without acting on it", async () => {
  const { send, state } = thread();
  await send("how fast is the second one?");
  await send("xyz");
  expect(state.focus).toBe(menu[1].id);
  expect(
    (await send("something cheaper")).foods?.every((d) => d.price < 265),
  ).toBe(true);
});

it("resolves a paraphrase with provider context but ranks actual catalogue data locally", async () => {
  const { state, mcp, calls, send } = thread(true);
  await send("tell me about the second one");
  const result = await respond(
    "Which would hurt my wallet the least?",
    p,
    state,
    mcp,
    () => {},
    async (_, __, context) => {
      expect(context).toMatchObject({
        focused: "Idli",
        choices: ["Dosa", "Idli"],
        cart: ["Dosa"],
      });
      return {
        comparison: "cheapest",
        query: "",
        cuisine: "",
        max_minutes: 0,
        max_total: 0,
        spicy: false,
        quantity: 1,
        ambiguous: false,
      };
    },
  );
  expect(result.text).toContain("Dosa");
  expect(state.focus).toBe(menu[0].id);
  expect(calls).toEqual(["view_cart", "view_cart"]);
});
it("revises a conflicting spice constraint while keeping exclusions and price limits", async () => {
  const { send } = thread(false, []);
  const first = await send("cheapest spicy food under 200, no peanuts");
  expect(first.foods?.[0].name).toBe("Upma");
  const mild = await send("something milder");
  expect(mild.foods?.map((x) => x.price)).toEqual([110, 155, 185]);
  const lower = await send("cheaper than 155");
  expect(lower.foods?.map((x) => x.price)).toEqual([110]);
});

it("does not add a stale suggestion when affirming a cart review", async () => {
  const { send, calls, state } = thread(true, [menu[1]]);
  state.swap = menu[0].id;
  await send("show me more options");
  expect(state.swap).toBeUndefined();
  state.options = [menu[1]];
  await send("my cart");
  expect((await send("yes")).phase).toBe("confirm");
  expect(calls).not.toContain("add_to_cart");
  expect(calls).not.toContain("place_order");
});
