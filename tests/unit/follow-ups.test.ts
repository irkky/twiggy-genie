import { respond } from "../../src/backend/application/agent/agent";
import type { MCP } from "../../src/backend/application/agent/agent-types";
import type { Cart } from "../../src/shared/types/cart";
import { profileSchema } from "../../src/shared/schemas/profile";
import { food } from "../../src/shared/schemas/catalogue";
import dishes from "../../data/original/dishes.json";
import { expect, it } from "vitest";
import {
  followUp,
  resolveEdit,
} from "../../src/backend/application/agent/follow-ups";
import { preferences } from "../../src/backend/application/agent/preferences";
import type { State } from "../../src/backend/application/agent/agent-types";
it.each([
  ["make it two", 2],
  ["make that one", 1],
  ["double it", 6],
  ["one more", 4],
  ["add two more", 5],
  ["increase by 2", 5],
  ["decrease to 2", 2],
  ["one fewer", 2],
  ["isko do kar do", 2],
] as const)("interprets %s relative to three servings", (text, count) => {
  const action = followUp(text);
  expect(action.edit).toBe(true);
  expect(action.count(3)).toBe(count);
});
it("separates dish names from quantities", () => {
  expect(followUp("the second one").quantity).toBeUndefined();
  expect(followUp("order from spice house 7").quantity).toBeUndefined();
  expect(followUp("idli instead of dosa")).toMatchObject({
    source: "dosa",
    target: "idli",
    swap: true,
  });
});
it("retains constraints across follow-ups until explicitly changed", () => {
  const state: State = {};
  preferences(
    "spicy vegetarian under 500 within 30 minutes, no peanuts",
    state,
  );
  preferences("replace it with dosa, without dairy", state);
  expect(state.cap).toBe(499);
  expect(state.filters).toMatchObject({
    diet: "veg",
    max_eta: 30,
    min_spice: 4,
    exclude_allergens: ["peanut", "dairy"],
  });
  preferences("mild instead, up to 600", state);
  expect(state.filters?.min_spice).toBeUndefined();
  expect(state.filters?.max_spice).toBe(2);
  expect(state.cap).toBe(600);
});

const profile = profileSchema.parse({
  city: "Bengaluru",
  diet: "veg",
  budget: 2000,
});
const items = dishes
  .filter((d) => d.restaurant_id === "R001" && d.veg_type === "veg")
  .slice(0, 2)
  .map((d, index) => ({
    ...food.parse({
      ...d,
      restaurant: "Chaat Hub 1",
      open: true,
      cuisine: "South Indian",
      eta: 25,
    }),
    quantity: index + 1,
    mine: true,
    by: "Guest",
    member: "self",
  }));
const recent: Cart = {
  items,
  total: items.reduce((sum, x) => sum + x.quantity * x.price, 0),
  eta: 25,
  budget: 2000,
  version: 1,
  address: "City centre",
  group: false,
  locked: false,
  host: true,
};
it("only resumes a clarification on the same cart revision", () => {
  const clarification = {
    request: "make it two",
    ids: items.map((x) => x.id),
    version: recent.version,
  };
  expect(
    resolveEdit(clarification, recent, "the second one", undefined, 1),
  ).toBe(items[1].id);
  expect(
    resolveEdit(
      clarification,
      { ...recent, version: 2 },
      "the second one",
      undefined,
      1,
    ),
  ).toBeUndefined();
});
async function usual(text: string, menu = items) {
  const calls: string[] = [];
  let cart = { ...recent, items: [], total: 0 } as Cart;
  const state: State = {};
  const mcp = {
    call: async (name: string) => {
      calls.push(name);
      switch (name) {
        case "view_cart":
          return { cart };
        case "get_order_history":
          return {
            orders: [
              { order_id: "previous", status: "DELIVERED", summary: recent },
            ],
          };
        case "get_menu":
          return { dishes: menu };
        case "reorder":
          cart = recent;
          return { cart };
        case "preview_order":
          return { cart, confirmation_id: "fresh", over_budget: false };
        default:
          throw Error("Unexpected tool " + name);
      }
    },
  } as MCP;
  const reply = await respond(text, profile, state, mcp, () => {});
  return { reply, calls, state };
}
it("restores a whole personal order atomically and waits for confirmation", async () => {
  const { reply, calls, state } = await usual("Order my usual");
  expect(reply.phase).toBe("confirm");
  expect(state.pending).toBe("fresh");
  expect(calls).toContain("reorder");
  expect(reply.preview?.items.map((x) => x.quantity)).toEqual([1, 2]);
});
it("never partially restores an unavailable order", async () => {
  const { reply, calls } = await usual("Order my usual", items.slice(0, 1));
  expect(reply.phase).toBe("clarify");
  expect(calls).not.toContain("reorder");
});
it("checks the current price against a new spending limit", async () => {
  const { calls } = await usual("Order my usual under 10");
  expect(calls).not.toContain("reorder");
});
