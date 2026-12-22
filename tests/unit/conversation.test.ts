import { it, expect, vi } from "vitest";
import { respond } from "../../src/backend/application/agent/agent";
import type {
  State,
  MCP,
} from "../../src/backend/application/agent/agent-types";
import { profileSchema } from "../../src/shared/schemas/profile";
import { food } from "../../src/shared/schemas/catalogue";
import dishes from "../../data/original/dishes.json";
const profile = profileSchema.parse({ diet: "veg", city: "Bengaluru" });
const dosa = food.parse({
  ...dishes[0],
  name: "Masala Dosa",
  restaurant: "Cafe A",
  open: true,
  veg_type: "veg",
  allergens: [],
  price: 210,
  rating: 4.9,
  eta: 25,
  spice_level: 4,
  cuisine: "South Indian",
});
const idli = {
  ...dosa,
  id: "second",
  name: "Idli Sambar",
  restaurant: "Cafe B",
  price: 150,
  eta: 18,
  rating: 4.5,
  allergens: ["peanut"],
  spice_level: 1,
};
function conversation(state: State = { options: [dosa, idli] }) {
  const calls: string[] = [];
  const mcp = {
    call: async (name: string) => {
      calls.push(name);
      if (name === "view_cart") return { cart: { items: [], total: 0 } };
      throw Error("Unexpected write or search " + name);
    },
  } as MCP;
  const interpret = vi.fn(async () => {
    throw Error("Unexpected AI call");
  });
  return {
    state,
    calls,
    interpret,
    send: (text: string) =>
      respond(text, profile, state, mcp, () => {}, interpret),
  };
}
it.each([
  "hello",
  "thank you!",
  "help",
  "namaste",
  "Can I cancel my order?",
  "don't clear my cart",
  "do not cancel my order",
])("answers %s without a tool or provider call", async (text) => {
  const { calls, interpret, send, state } = conversation({
    pending: "old",
    second: true,
  });
  const msg = await send(text);
  expect(msg.text).toBeTruthy();
  expect(state.pending).toBeUndefined();
  expect(calls).toEqual([]);
  expect(interpret).not.toHaveBeenCalled();
});
it.each([
  ["cheapest", "Cafe B"],
  ["fastest", "Cafe B"],
  ["highest rated", "Cafe A"],
  ["mildest", "Cafe B"],
  ["spiciest", "Cafe A"],
])("compares the %s choice without selecting it", async (metric, cafe) => {
  const { send, calls, interpret, state } = conversation();
  const msg = await send("Which is " + metric + "?");
  expect(msg.text).toContain(cafe);
  expect(state.options).toEqual([dosa, idli]);
  expect(calls).toEqual(["view_cart"]);
  expect(interpret).not.toHaveBeenCalled();
});
it("answers ordinal questions without changing constraints or authorizing an order", async () => {
  const filters = { max_eta: 30, min_spice: 2 };
  const { send, state, calls } = conversation({
    options: [dosa, idli],
    filters,
    qty: 2,
    pending: "stale",
  });
  expect((await send("How spicy is the first one?")).text).toContain("4/5");
  expect((await send("How much is that?")).text).toContain("₹420");
  expect(state.filters).toEqual(filters);
  expect(state.pending).toBeUndefined();
  expect(calls).toEqual(["view_cart", "view_cart"]);
});
it("reports a tie instead of guessing what to add", async () => {
  const { send, state } = conversation({
    options: [dosa, { ...idli, price: dosa.price }],
    focus: idli.id,
  });
  const msg = await send("Which is cheapest?");
  expect(msg.text).toContain("tie");
  expect(state.focus).toBeUndefined();
  expect((await send("add that")).phase).toBe("clarify");
});
it("reports only listed allergens and keeps dietary preferences unchanged", async () => {
  const { send, state } = conversation();
  expect((await send("Does the second one contain peanuts?")).text).toContain(
    "lists peanut",
  );
  const result = await send("Is the first one safe?");
  expect(result.text).toContain("no listed allergens");
  expect(result.text).toContain("cross-contact");
  expect(state.filters).toBeUndefined();
});
