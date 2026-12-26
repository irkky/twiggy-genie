import { it, expect, vi } from "vitest";
import type {
  MCP,
  State,
} from "../../src/backend/application/agent/agent-types";
import {
  prepareControl,
  searchContext,
} from "../../src/backend/application/agent/search-controls";
import { controlText } from "../../src/shared/search-control";
import {
  searchControl,
  type SearchControl,
} from "../../src/shared/schemas/chat";
import { featuredChoice } from "../../src/frontend/features/chat/choice";
import {
  executePrepared,
  respond,
} from "../../src/backend/application/agent/agent";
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
      if (name === "search_restaurants" || name === "get_recommendations")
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

it("fills a strict budget after an interruption without repeating the dish", async () => {
  const { send, state, calls } = thread(false, []);
  expect((await send("find dosa under")).text).toMatch(/rupees/);
  expect(calls).toHaveLength(0);
  await send("show my cart");
  expect((await send("go back")).text).toMatch(/rupees/);
  expect((await send("200")).foods?.[0].name).toBe("Dosa");
  expect(state.cap).toBe(199);
  expect(state.awaiting).toBeUndefined();
});
it("keeps a dish and budget while resolving a conflicting spice preference", async () => {
  const { send, state } = thread(false, []);
  expect((await send("find spicy and mild dosa under 300")).text).toMatch(
    /mild or spicy/,
  );
  expect((await send("mild")).foods?.[0].name).toBe("Dosa");
  expect(state.filters).toMatchObject({ query: "dosa", max_spice: 2 });
  expect(state.cap).toBe(299);
});
it("distinguishes people from portions and never interprets a slot answer as permission", async () => {
  const { send, state, calls } = thread(true, []);
  expect((await send("order dosa for two people")).phase).toBe("clarify");
  expect((await send("two")).foods?.[0].name).toBe("Dosa");
  expect(state.servings).toBe(2);
  expect(state.qty).toBe(2);
  expect(calls).toEqual(["view_cart", "search_restaurants"]);
});
it("resolves a bare demonstrative and a comparison without cart writes", async () => {
  const { send, state, calls, provider } = thread();
  await send("show vegetarian food under 300");
  const top = state.options![0];
  calls.length = 0;
  expect((await send("Which one is better?")).text).toContain(top.name);
  expect((await send("that one")).text).toContain(top.name);
  await send("what's in my cart?");
  expect((await send("go back")).foods).toHaveLength(3);
  expect(state.focus).toBe(top.id);
  expect(provider).not.toHaveBeenCalled();
  expect(calls.every((x) => x === "view_cart")).toBe(true);
});
it("can search and rank in a single read without retaining an old checkout", async () => {
  const { send, calls, state } = thread(true, []);
  await send("review cart");
  expect(state.pending).toBeDefined();
  const reply = await send(
    "show vegetarian food under 300 and tell me the cheapest",
  );
  expect(reply.foods?.[0].price).toBe(110);
  expect(state.pending).toBeUndefined();
  expect(calls.filter((x) => x === "search_restaurants")).toHaveLength(1);
});
it("preserves a named exclusion through relative and time refinements", async () => {
  const { send, state } = thread(false, []);
  await send("I want dinner for two under 500");
  expect(state.servings).toBe(2);
  await send("No paneer");
  await send("Something less spicy");
  const final = await send("Can it arrive within 30 minutes?");
  expect(state.omitted).toEqual(["paneer"]);
  expect(state.filters?.max_eta).toBe(30);
  expect(state.cap).toBe(499);
  expect(final.foods?.length).toBeGreaterThan(0);
  expect(final.foods?.every((d) => d.eta <= 30 && d.spice_level < 4)).toBe(
    true,
  );
});

it.each([
  ["find dosa under 100", "budget"],
  ["find dosa within 15 minutes", "longer than 15"],
  ["find bhel puri without peanuts", "allergen"],
  ["find spicy dosa", "spice preference"],
])(
  "diagnoses %s and only offers eligible alternatives",
  async (text, reason) => {
    const { send } = thread(false, []);
    const result = await send(text);
    expect(result.text).toContain(reason);
    expect(result.phase).toBe("alternative");
    for (const d of result.foods ?? []) {
      if (reason === "budget") expect(d.price).toBeLessThan(100);
      if (reason === "allergen") expect(d.allergens).not.toContain("peanut");
      if (reason === "longer than 15") expect(d.eta).toBeLessThanOrEqual(15);
      if (reason === "spice preference")
        expect(d.spice_level).toBeGreaterThanOrEqual(4);
    }
  },
);
it("uses only the missing information for allergy and dish clarifications", async () => {
  const { send, state, provider } = thread(false, []);
  await send("find dosa without");
  await send("peanuts");
  expect(state.filters).toMatchObject({
    query: "dosa",
    exclude_allergens: ["peanut"],
  });
  await send("add two");
  expect((await send("idli")).text).toContain("budget");
  await send("add two");
  expect((await send("upma")).foods?.[0].name).toBe("Upma");
  expect(state.qty).toBe(2);
  expect(provider).not.toHaveBeenCalled();
});
it("keeps the most restrictive diet through a correction and a topic switch", async () => {
  const { send, state } = thread(false, []);
  await send("show jain dosa under 350");
  await send("vegetarian");
  expect(state.filters?.diet).toBe("jain");
  await send("show idli");
  expect(state.filters?.query).toBe("idli");
  await send("go back to those dosas");
  expect(state.filters).toMatchObject({ diet: "jain", query: "dosa" });
  expect(state.cap).toBe(349);
});

function interactiveSearch() {
  const chat = thread(false, []);
  async function apply(action: SearchControl, hi = false) {
    const dish =
      action.kind === "dish"
        ? chat.state.options?.find((d) => d.id === action.id)
        : undefined;
    const text = controlText(action, hi, dish?.name);
    const prepared = await prepareControl(
      action,
      text,
      hi,
      p,
      chat.state,
      chat.mcp,
      () => {},
    );
    expect(prepared.readOnly).toBe(true);
    return executePrepared(prepared, text, p, chat.state, chat.mcp);
  }
  return { ...chat, apply };
}

it("filters verified suggestions across languages without losing the original constraints", async () => {
  const { send, state, calls, apply } = interactiveSearch();
  await send("Show me spicy vegetarian food under 500, no peanuts");
  expect(searchContext(state, p, Date.now())).toMatchObject({
    budget: 499,
    diet: "veg",
    spice: "spicy",
    excluded: ["peanut"],
  });
  expect((await apply({ kind: "budget", value: 300 }, true)).text).toMatch(
    /[अ-ह]/,
  );
  expect(state.cap).toBe(300);
  expect(state.filters?.min_spice).toBe(4);
  await apply({ kind: "eta", value: 24 });
  expect(state.options).toEqual([]);
  expect(state.filters?.max_eta).toBe(24);
  const result = await apply({ kind: "spice", value: "any" });
  expect(result.foods?.map((d) => d.name)).toEqual(["Vada Pav"]);
  expect(state.filters?.min_spice).toBeUndefined();
  expect(state.filters?.exclude_allergens).toEqual(["peanut"]);
  await apply({ kind: "eta", value: null });
  expect(state.filters?.max_eta).toBeUndefined();
  await apply({ kind: "each", value: 155 });
  expect(state.unitCap).toBe(155);
  expect(state.cap).toBe(300);
  await apply({ kind: "spice", value: "mild" });
  expect(state.options?.length).toBeGreaterThan(0);
  expect(
    state.options?.every(
      (d) =>
        d.spice_level <= 2 && d.price <= 155 && !d.allergens.includes("peanut"),
    ),
  ).toBe(true);
  expect(
    calls.every((c) =>
      [
        "search_restaurants",
        "get_recommendations",
        "get_order_history",
        "view_cart",
      ].includes(c),
    ),
  ).toBe(true);
});

it("keeps the search subject when a chip replaces an amount", async () => {
  const { send, state, apply } = interactiveSearch();
  await send("Show me dosa under 250");
  await apply({ kind: "budget", value: 210 });
  expect(state.filters?.query).toContain("dosa");
  expect(state.options?.map((d) => d.name)).toEqual(["Dosa"]);
});

it("validates the selected ID, handles stale and checkout state, and keeps dish questions read-only", async () => {
  const { send, state, apply, calls, mcp } = interactiveSearch();
  const reply = await send("Show me vegetarian food under 500");
  const food = reply.foods![1];
  const action = { kind: "dish", id: food.id, question: "spice" } as const;
  const msg = await apply(action);
  expect(msg.text).toContain(food.name);
  expect(msg.text).toContain(food.spice_level + "/5");
  expect(searchContext(state, p, Date.now())?.focus).toEqual({
    id: food.id,
    restaurant: food.restaurant,
    name: food.name,
  });
  const details = await apply({ ...action, question: "allergens" });
  expect(details.text).toContain("cross-contact");
  expect(details.text).toContain(food.restaurant);
  await expect(apply({ ...action, id: "invalid" })).rejects.toThrow(/refresh/);
  await expect(
    prepareControl(action, "place order", false, p, state, mcp, () => {}),
  ).rejects.toThrow(/refresh/);
  expect(searchContext(state, p, state.display!.until)).toBeUndefined();
  state.pending = "checkout";
  await expect(apply(action)).rejects.toThrow(/refresh/);
  expect(state.pending).toBe("checkout");
  expect(calls).not.toContain("place_order");
  expect(searchControl.safeParse({ kind: "add", id: food.id }).success).toBe(
    false,
  );
  expect(searchControl.safeParse({ kind: "budget", value: -1 }).success).toBe(
    false,
  );
});

it("distinguishes an explicit recommendation from tied results or ordinary alternatives", () => {
  const only = menu[0];
  const message = {
    role: "assistant",
    text: "",
    phase: "suggest",
    foods: [only, menu[1]],
    choiceId: only.id,
  } as const;
  expect(
    featuredChoice({ ...message, foods: [only, menu[1]] }, false)?.reason,
  ).toContain("₹80");
  expect(
    featuredChoice({ ...message, foods: [only, { ...only, id: "tie" }] }, false)
      ?.reason,
  ).not.toMatch(/less|faster|highest/i);
  expect(
    featuredChoice({ ...message, foods: [only], phase: "alternative" }, false),
  ).toBeUndefined();
  expect(
    featuredChoice({ ...message, foods: [only], choiceId: "missing" }, false),
  ).toBeUndefined();
});
