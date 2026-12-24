import { it, expect, vi } from "vitest";
import { parseTurn } from "../../src/backend/application/nlu/parse";
import { prepareTurn } from "../../src/backend/application/agent/turn";
import { executePrepared } from "../../src/backend/application/agent/agent";
import { prepareWording } from "../../src/backend/application/agent/wording";
import type {
  State,
  MCP,
} from "../../src/backend/application/agent/agent-types";
import { search } from "../../src/backend/domain/catalogue/search";
import { profileSchema } from "../../src/shared/schemas/profile";
import type { Food } from "../../src/shared/types/food";
const p = profileSchema.parse({
  city: "Pune",
  diet: "veg",
  budget: 400,
  allergens: ["peanut"],
});
function dish(name: string, extra: Partial<Food> = {}): Food {
  return {
    name,
    id: name,
    restaurant: "Cafe",
    restaurant_id: "R001",
    cuisine: "Street Food",
    price: 140,
    eta: 22,
    rating: 4.3,
    veg_type: "veg",
    jain_friendly: false,
    open: true,
    spice_level: 2,
    allergens: [],
    prep_minutes: 10,
    ...extra,
  };
}
const menu = [
  dish("Pani Puri"),
  dish("Bhel Puri", { price: 120 }),
  dish("Dabeli"),
  dish("Pani Puri (Large)", { allergens: ["peanut"] }),
  dish("Pani Puri (Special)", { open: false }),
  dish("Fish Fry", { veg_type: "nonveg" }),
  dish("Masala Dosa", { price: 450 }),
  dish("Chocolate Brownie"),
];
function thread() {
  const state: State = {};
  const calls: string[] = [];
  const m = {
    call: async (name: string, args = {}) => {
      calls.push(name);
      if (name === "search_restaurants")
        return { restaurants: [], dishes: search(menu, args, p) };
      if (name === "view_cart") return { cart: { items: [], total: 0 } };
      if (name === "get_order_history") return { orders: [] };
      if (name === "get_recommendations") return { dishes: menu };
      throw Error(name);
    },
  } as MCP;
  const provider = vi.fn();
  async function send(text: string) {
    const prepared = await prepareTurn(text, p, state, m, () => {}, provider);
    return executePrepared(prepared, text, p, state, m);
  }
  return { send, m, state, calls, provider };
}
it.each(["gol gappe", "puchka", "gupchup", "गोलगप्पे", "panipuri"])(
  "maps %s without bypassing profile or open checks",
  async (text) => {
    const { send, provider } = thread();
    expect((await send(text)).foods).toEqual([menu[0]]);
    expect(search(menu, { query: text }, p)).toEqual([menu[0]]);
    expect(provider).not.toHaveBeenCalled();
  },
);
it("retains combined attributes across a price refinement and drops them on a fresh occasion", async () => {
  const a = thread();
  const m = await a.send("something crispy and tangy");
  expect(m.foods?.map((x) => x.name).sort()).toEqual([
    "Bhel Puri",
    "Pani Puri",
  ]);
  expect((await a.send("under 140")).foods).toEqual([menu[1]]);
  expect((await a.send("birthday treat under 300")).foods).toEqual([menu[7]]);
});
it("sends only filtered results to the writer, after retrieval", async () => {
  const { m, state, calls } = thread();
  const text = "something crunchy under 200";
  const prepared = await prepareTurn(text, p, state, m, () => {});
  const write = vi.fn(async () => "How about {pick} today?");
  prepared.compose = async (foods) => {
    expect(calls.at(-1)).toBe("get_recommendations");
    await prepareWording(prepared, text, "en", write, () => {}, foods);
    return prepared.turn.invitation;
  };
  const result = await executePrepared(prepared, text, p, state, m);
  expect(write).toHaveBeenCalledWith(
    expect.objectContaining({
      candidates: result.foods!.map(({ name, price, rating, eta }) => ({
        name,
        price,
        rating,
        eta,
      })),
    }),
    expect.any(Function),
  );
  expect(result.foods).toHaveLength(2);
  expect(result.text).toContain("How about " + result.foods![0].name);
});
it("declines unrelated matches when restrictions exclude every candidate", async () => {
  const a = thread();
  expect((await a.send("golgappe under 100")).phase).toBe("alternative");
  expect(search(menu, { query: "creamy paneer" }, p)).toEqual([]);
});
it.each([
  "add golgappe",
  "order crispy dosa",
  "remove puchka",
  "not crunchy",
  "crispy sushi",
  "birthday cake",
  "change my cart to idly",
])("doesn't expand %s into a recommendation", (text) => {
  expect(parseTurn(text).retrieval).toBeUndefined();
});

it("keeps a named dish when adding an attribute and respects a subsequent time limit", async () => {
  const a = thread();
  const result = await a.send("crispy golgappe under 300");
  expect(result.foods).toEqual([menu[0]]);
  expect((await a.send("within 15 minutes")).phase).toBe("alternative");
});
it("skips wording when no candidate survived filtering", async () => {
  const { state, m } = thread();
  const text = "birthday treat under 100";
  const prepared = await prepareTurn(text, p, state, m, () => {});
  const compose = vi.fn();
  prepared.compose = compose;
  expect((await executePrepared(prepared, text, p, state, m)).phase).toBe(
    "alternative",
  );
  expect(compose).not.toHaveBeenCalled();
});
it("respects explicit sorting after combining lexical and semantic matches", () => {
  const rows = [
    dish("Sprouts Chaat", { price: 200 }),
    dish("Bhel Puri", { price: 90 }),
  ];
  expect(search(rows, { query: "chaat" }, p)[0].name).toBe("Sprouts Chaat");
  expect(search(rows, { query: "chaat", sort: "price" }, p)[0].name).toBe(
    "Bhel Puri",
  );
});

it.each([
  ["biryni", "Veg Dum Biryani"],
  ["panir", "Kadai Paneer"],
  ["pnaeer", "Kadai Paneer"],
  ["dossaa", "Masala Dosa"],
  ["paani poori", "Pani Puri"],
  ["kadhai panir", "Kadai Paneer"],
  ["gulab jamoon", "Gulab Jamun"],
  ["chilly panir", "Chilli Paneer"],
  ["paneer buttr masla", "Paneer Butter Masala"],
])("matches %s without dropping meaningful terms", (query, name) => {
  const candidate = dish(name);
  expect(search([candidate, dish("Fruit Custard")], { query }, p)).toEqual([
    candidate,
  ]);
  expect(parseTurn("show me " + query).fuzzy?.query).toBeDefined();
});
it("recognises spoken Hinglish and leaves commerce read-only", async () => {
  expect(parseTurn("mujhe panir dikhao").fuzzy?.query).toBe("paneer");
  const state: State = {};
  const call = vi.fn(async (name: string) => {
    if (name === "view_cart") return { cart: { items: [], total: 0 } };
    if (name === "search_restaurants")
      return { dishes: [dish("Kadai Paneer")], restaurants: [] };
    throw Error(name);
  });
  const m = { call } as unknown as MCP;
  const text = "order kadhai panir";
  const turn = await prepareTurn(text, p, state, m, () => {});
  const result = await executePrepared(turn, text, p, state, m);
  expect(result.phase).toBe("clarify");
  expect(result.foods?.[0].name).toBe("Kadai Paneer");
  expect(
    call.mock.calls.every(([name]) =>
      ["view_cart", "search_restaurants"].includes(name),
    ),
  ).toBe(true);
});
it("keeps similar words, unknown modifiers and identifiers out of typo matches", () => {
  const rows = [
    "Medu Vada",
    "Sprouts Chaat",
    "Kadai Paneer",
    "Fish Fry",
    "Lemon Rice",
    "Masala Dosa",
  ].map((name) => dish(name));
  for (const query of [
    "menu",
    "chat",
    "dish",
    "nice",
    "panir sushi",
    "D0099",
    "nonveg sushi",
  ]) {
    expect(search(rows, { query }, p)).toEqual([]);
    expect(parseTurn(query).fuzzy).toBeUndefined();
  }
});
it("ranks shorter name matches above restaurant text while respecting explicit sort and hard limits", () => {
  const rows = [
    dish("Veg Thali", { restaurant: "Paneer Cafe", rating: 5, price: 100 }),
    dish("Paneer Butter Masala", { rating: 4.8, price: 120 }),
    dish("Kadai Paneer", { rating: 4.1, price: 150 }),
  ];
  expect(search(rows, { query: "paneer" }, p)).toEqual([
    rows[2],
    rows[1],
    rows[0],
  ]);
  expect(search(rows, { query: "paneer", sort: "price" }, p)).toEqual(rows);
  expect(search(rows, { query: "panir", max_price: 130 }, p)).toEqual([
    rows[1],
  ]);
  expect(search(rows, { query: "panir", max_eta: 12 }, p)).toEqual([]);
  expect(
    search(
      [
        dish("Kadai Paneer", { allergens: ["peanut"] }),
        dish("Kadai Paneer", { open: false }),
      ],
      { query: "panir" },
      p,
    ),
  ).toEqual([]);
});
it("rechecks allergy, diet and budget before reusing a correction", async () => {
  const { send, state, calls, provider } = thread();
  await send("crispylicious");
  expect((await send("I meant pani puri")).foods).toEqual([menu[0]]);
  provider.mockClear();
  expect((await send("crispylicious")).foods).toEqual([menu[0]]);
  expect(provider).not.toHaveBeenCalled();
  await send("under 100");
  expect((await send("crispylicious")).foods ?? []).toEqual([]);
  expect(state.learning?.aliases).toHaveLength(1);
  expect(
    calls.every((name) =>
      [
        "view_cart",
        "search_restaurants",
        "get_recommendations",
        "get_order_history",
      ].includes(name),
    ),
  ).toBe(true);
});
