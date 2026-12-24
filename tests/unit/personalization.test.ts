import { afterEach, expect, it, vi } from "vitest";
import {
  learn,
  mealAt,
  recommend,
  familyName,
} from "../../src/shared/recommendations";
import { cityWeather } from "../../src/backend/infrastructure/weather";
import { prepareTurn, runTurn } from "../../src/backend/application/agent/turn";
import { prepareWording } from "../../src/backend/application/agent/wording";
import {
  executePrepared,
  respond,
} from "../../src/backend/application/agent/agent";
import {
  loadState,
  persistable,
  lifetime,
} from "../../src/backend/application/agent/state";
import type {
  MCP,
  State,
} from "../../src/backend/application/agent/agent-types";
import { profileSchema } from "../../src/shared/schemas/profile";
import type { Order } from "../../src/shared/types/order";
import type { Food } from "../../src/shared/types/food";
import type { Cart } from "../../src/shared/types/cart";

const p = profileSchema.parse({ city: "Pune", diet: "veg", budget: 500 });
const dish = (name: string, overrides: Partial<Food> = {}): Food => ({
  id: name,
  restaurant_id: "R001",
  restaurant: "Cafe",
  name,
  cuisine: "South Indian",
  veg_type: "veg",
  jain_friendly: true,
  open: true,
  allergens: [],
  price: 135,
  rating: 4.4,
  spice_level: 2,
  eta: 20,
  prep_minutes: 10,
  ...overrides,
});
const dosa = dish("Dosa"),
  idli = dish("Idli", { price: 120 }),
  noodles = dish("Noodles", {
    cuisine: "Chinese",
    restaurant_id: "R002",
    spice_level: 5,
  });
const menu = [
  dosa,
  idli,
  noodles,
  dish("Vada Pav", { price: 180 }),
  dish("Fruit Salad", { price: 230 }),
];
const cart: Cart = {
  items: [],
  version: 0,
  host: true,
  address: "",
  total: 0,
  eta: 0,
  budget: 500,
  group: false,
  locked: false,
};
function order(d: Food, quantity = 1): Order {
  return {
    order_id: d.id,
    status: "DELIVERED",
    created: "2026-01-10T02:00:00Z",
    summary: {
      ...cart,
      items: [{ ...d, quantity, by: "Guest", mine: true, member: "self" }],
      total: d.price * quantity,
    },
  };
}
const breakfast = { meal: "breakfast" } as const;
it("learns once per personal delivery, bounds history and favours recent orders", () => {
  const group = order(noodles);
  group.summary.group = true;
  const latest = order(idli, 4);
  latest.summary.items.push({
    ...latest.summary.items[0],
    name: "Idli (Combo)",
  });
  const taste = learn([
    group,
    { ...order(noodles), status: "CANCELLED" },
    { ...order(noodles), status: "PLACED" },
    latest,
    order(dosa),
  ]);
  expect(taste.dishes.get("Idli")?.count).toBe(1);
  expect(taste.count).toBe(2);
  expect(taste.last).toBe(latest);
  expect(taste.cuisines.has("Chinese")).toBe(false);
  expect(taste.dishes.get("Idli")!.weight).toBeGreaterThan(
    taste.dishes.get("Dosa")!.weight,
  );
  expect(taste.habits.has("breakfast/Idli")).toBe(true);
  expect(
    learn([...Array(50).fill(order(dosa)), order(idli)]).dishes.has("Idli"),
  ).toBe(false);
  expect(learn([]).count).toBe(0);
});
it("uses current menu facts, offers variety and isolates histories", () => {
  const taste = learn([order(dosa), order(dosa), order(idli), order(noodles)]);
  const ranked = recommend(
    [...menu, dish("Dosa (Large)")],
    p,
    taste,
    breakfast,
  );
  expect(ranked[0].dish.id).toBe("Dosa");
  expect(new Set(ranked.map((x) => x.family)).size).toBe(3);
  expect(ranked.some((x) => !x.familiar)).toBe(true);
  expect(recommend(menu, p, learn([order(idli)]), breakfast)[0].dish).toBe(
    idli,
  );
  expect(
    recommend(menu, p, taste, {
      ...breakfast,
      style: "new",
      seen: ["Vada Pav"],
    }).map((x) => x.family),
  ).toEqual(["Fruit Salad"]);
  expect(
    recommend(menu, p, taste, { ...breakfast, style: "similar" }).map(
      (x) => x.family,
    ),
  ).not.toContain("Dosa");
  expect(
    recommend([noodles], p, taste, { ...breakfast, style: "similar" }),
  ).toEqual([]);
  expect(familyName(dish("Dosa (Special)"))).toBe("Dosa");
});
it("rechecks restrictions even for favourites and never relaxes a cap", () => {
  const taste = learn([order(dosa)]);
  for (const change of [
    { open: false },
    { price: 101 },
    { allergens: ["peanut"] },
    { jain_friendly: false },
    { veg_type: "nonveg" as const },
    { restaurant_id: "R003" },
  ]) {
    const live = { ...dosa, price: 100, ...change };
    expect(
      recommend([live], { ...p, diet: "jain", allergens: ["peanut"] }, taste, {
        ...breakfast,
        restaurant: "R001",
        budget: 100,
        style: "favourites",
      }),
    ).toEqual([]);
  }
});
it.each([
  ["23:29", "late night"],
  ["23:30", "breakfast"],
  ["05:30", "lunch"],
  ["10:30", "evening snacks"],
  ["13:30", "dinner"],
  ["17:30", "late night"],
])("uses IST at %s UTC", (time, meal) => {
  expect(mealAt(Date.parse("2026-03-01T" + time + ":00Z"))).toBe(meal);
});
it("uses weather as a soft signal and respects explicit profile preferences", () => {
  const choose = (weather: "rain" | "hot" | null) =>
    recommend(menu, p, learn([]), { meal: "lunch", weather })[0].dish.name;
  expect(choose("rain")).toBe("Vada Pav");
  expect(choose("hot")).toBe("Fruit Salad");
  expect(
    recommend(menu, { ...p, cuisine: "chinese" }, learn([]), {
      ...breakfast,
      weather: null,
    })[0].dish,
  ).toBe(noodles);
});

function thread(orders: Order[] = [], basket = cart, state: State = {}) {
  const calls: string[] = [];
  const provider = vi.fn(async () => {
    throw Error("Unexpected provider call");
  });
  const m = {
    call: async (name: string) => {
      calls.push(name);
      if (name === "get_order_history") return { orders };
      if (name === "view_cart") return { cart: basket };
      if (name === "get_recommendations") return { dishes: menu };
      if (name === "search_restaurants")
        return { dishes: [dosa], restaurants: [] };
      throw Error("Unexpected tool " + name);
    },
  } as MCP;
  return {
    state,
    m,
    calls,
    provider,
    send: (text: string) => respond(text, p, state, m, () => {}, provider),
  };
}
it("remembers explicit taste only in the active chat and allows corrections and removal", async () => {
  const a = thread();
  await a.send("Remember that I like Chinese food");
  await a.send("I prefer mild food");
  await a.send("I like spicy food");
  expect(a.state.taste).toEqual({ cuisine: "chinese", spice: 5 });
  const saved = persistable(a.state);
  expect(
    loadState(saved, p.city, Date.now() + lifetime + 1).taste,
  ).toBeUndefined();
  expect(loadState(saved, "Delhi", Date.now()).taste).toBeUndefined();
  const b = thread([], cart, loadState(saved, p.city, Date.now()));
  expect((await b.send("What are my preferences?")).text).toContain("chinese");
  expect((await b.send("Suggest something for me")).foods?.[0]).toEqual(
    noodles,
  );
  await b.send("Forget my chat preferences");
  expect(b.state.taste).toBeUndefined();
  expect(p.cuisine).toBeUndefined();
  expect(a.calls).toEqual([]);
  expect(b.provider).not.toHaveBeenCalled();
});
it("answers memory questions without changing active search restrictions or cart", async () => {
  const a = thread([order(dosa), order(idli), order(dosa)]);
  const msg = await a.send("Suggest something under ₹150 no peanuts");
  expect(msg.foods?.map((x) => x.name).sort()).toEqual([
    "Dosa",
    "Idli",
    "Noodles",
  ]);
  expect((await a.send("What do I usually order?")).text).toContain("2 of 3");
  expect((await a.send("What did I order last time?")).text).toContain(
    "1 × Dosa",
  );
  expect(a.state.cap).toBe(149);
  expect(a.state.filters?.exclude_allergens).toContain("peanut");
  expect((await a.send("Similar to my last order")).foods).toEqual([idli]);
  expect(a.calls.filter((x) => x === "get_order_history")).toHaveLength(4);
  expect(a.provider).not.toHaveBeenCalled();
});
it("uses remaining cart budget, active restaurant and current prices", async () => {
  const a = thread([order({ ...dosa, price: 89 })], {
    ...order(idli).summary,
    budget: 256,
  });
  const msg = await a.send("Show my favourites");
  expect(msg.foods).toEqual([dosa]);
  expect(msg.text).toContain("₹135");
  expect((await a.send("Show my favourites under 255")).foods).toBeUndefined();
  expect(a.calls).toEqual([
    "get_order_history",
    "view_cart",
    "get_recommendations",
    "get_order_history",
    "view_cart",
    "get_recommendations",
  ]);
});
it.each([
  ["मेरी पसंद का कुछ दिखाओ", "बार"],
  ["Meri pasand ka kuch dikhao", "baar"],
  ["Suggest something based on my taste", "recent"],
])("handles %s locally", async (text, phrase) => {
  const a = thread([order(dosa), order(dosa)]);
  const msg = await a.send(text);
  expect(msg.text).toContain(phrase);
  expect(msg.phase).toBe("suggest");
  expect(a.provider).not.toHaveBeenCalled();
});
it("clears approval before offering alternatives and has an honest cold start", async () => {
  const a = thread();
  await a.send("What did I order last time?");
  a.state.pending = "old";
  a.state.approval = {
    version: 0,
    until: Date.now() + 30000,
    revision: a.state.tracking!.revision,
  };
  expect((await a.send("Show my favorites")).text).toContain(
    "No personal deliveries",
  );
  expect(a.state.pending).toBeUndefined();
  expect(a.state.approval).toBeUndefined();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});
it("coalesces weather calls, uses city centres only and expires the cache", async () => {
  vi.useFakeTimers();
  vi.stubEnv("WEATHER_DISABLED", "false");
  const get = vi.fn(async () =>
    Response.json({ current: { temperature_2m: 34, weather_code: 61 } }),
  );
  vi.stubGlobal("fetch", get);
  expect(await Promise.all([cityWeather("Pune"), cityWeather("Pune")])).toEqual(
    ["rain", "rain"],
  );
  expect(get).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledWith(
    new URL(
      "https://api.open-meteo.com/v1/forecast?latitude=18.5204&longitude=73.8567&current=temperature_2m%2Cweather_code",
    ),
    expect.objectContaining({ signal: expect.any(AbortSignal) }),
  );
  vi.advanceTimersByTime(31 * 60_000);
  await cityWeather("Pune");
  expect(get).toHaveBeenCalledTimes(2);
});
it("skips unsupported cities and degrades on disabled, malformed or unavailable weather", async () => {
  const get = vi
    .fn()
    .mockRejectedValueOnce(new Error("timeout"))
    .mockResolvedValueOnce(Response.json({ current: {} }));
  vi.stubGlobal("fetch", get);
  vi.stubEnv("WEATHER_DISABLED", "true");
  expect(await cityWeather("Delhi")).toBeNull();
  vi.stubEnv("WEATHER_DISABLED", "false");
  expect(await cityWeather("__proto__")).toBeNull();
  expect(await cityWeather("Delhi")).toBeNull();
  expect(await cityWeather("Mumbai")).toBeNull();
  expect(get).toHaveBeenCalledTimes(2);
});

it("preserves favourite scope through refinements and does not repeat suggestions", async () => {
  const a = thread([order(dosa), order(idli)]);
  await a.send("Show my favourites");
  expect((await a.send("Under 130")).foods).toEqual([idli]);
  expect((await a.send("More options")).foods).toBeUndefined();
  const b = thread();
  const first = await b.send("Try something new");
  const second = await b.send("Kuch naya dikhao");
  const items = [...first.foods!, ...second.foods!];
  expect(new Set(items.map(familyName)).size).toBe(menu.length);
  expect((await b.send("Try something new")).foods).toBeUndefined();
  expect(b.provider).not.toHaveBeenCalled();
});
it("handles taste corrections in Hindi and Hinglish and missing weather honestly", async () => {
  const a = thread();
  await a.send("मुझे तीखा खाना पसंद है");
  expect(a.state.taste?.spice).toBe(5);
  await a.send("Mujhe halka khana pasand hai");
  expect(a.state.taste?.spice).toBe(1);
  expect((await a.send("Suggest something for this weather")).text).toContain(
    "can’t check the weather",
  );
  expect(a.provider).not.toHaveBeenCalled();
});

it("retains a soft preference across a budget question and subsequent refinements", async () => {
  const a = thread();
  expect((await a.send("Kuch chatpata under")).phase).toBe("clarify");
  const picks = await a.send("180");
  expect(picks.foods?.length).toBeGreaterThan(0);
  expect(picks.foods!.every((d) => d.price < 180)).toBe(true);
  expect(a.state.browse?.craving).toBe("tangy");
  const next = await a.send("under 130");
  expect(next.foods).toEqual([idli]);
  expect(a.state.browse?.craving).toBe("tangy");
  await a.send("Show me dosa");
  expect(a.state.browse?.craving).toBeUndefined();
});

it("uses a single interpreted suggestion without accepting new quantities, budgets or writes", async () => {
  const { state, m, calls } = thread();
  const text = "I need something soothing for dinner under 150";
  const interpret = vi.fn(async () => ({
    query: "",
    cuisine: "",
    ambiguous: false,
    craving: "comfort",
    evidence: "soothing",
    quantity: 5,
    max_total: 800,
    invitation: "Fancy trying {pick} today?",
  }));
  const prepared = await prepareTurn(text, p, state, m, () => {}, interpret);
  const writer = vi.fn();
  await prepareWording(prepared, text, "en", writer, () => {});
  const result = await executePrepared(prepared, text, p, state, m, "en", true);
  expect(result.mode).toBe("Groq · interpretation + reply");
  expect(result.text).toContain("Fancy trying Idli today?");
  expect(result.foods?.every((d) => d.price < 150)).toBe(true);
  expect(state.qty).toBe(1);
  expect(interpret).toHaveBeenCalledTimes(1);
  expect(writer).not.toHaveBeenCalled();
  expect(calls).toEqual([
    "view_cart",
    "get_order_history",
    "get_recommendations",
  ]);
  const barred = await runTurn({}, prepared, m, async (_, tools) => {
    await tools.call("add_to_cart", { dish_id: "D0001" });
    throw Error("unexpected write");
  });
  expect(barred.phase).toBe("blocked");
  expect(calls).not.toContain("add_to_cart");
});

it("uses a minimal writing brief and substitutes only verified menu facts", async () => {
  const { state, m } = thread();
  const text = "Hey Genie, show me dosa";
  const prepared = await prepareTurn(text, p, state, m, () => {});
  const write = vi.fn(async () => "How about {pick} today?");
  await prepareWording(prepared, text, "en", write, () => {});
  expect(write).toHaveBeenCalledWith(
    {
      language: "en",
      goal: "search",
      followUp: false,
      tone: "casual",
      preference: undefined,
    },
    expect.any(Function),
  );
  const r = await executePrepared(prepared, text, p, state, m, "en", true);
  expect(r.mode).toBe("Groq · reply");
  for (const part of [
    "How about Dosa today?",
    "Cafe",
    "₹135",
    "4.4/5",
    "20 minutes",
  ])
    expect(r.text).toContain(part);
});

it.each([
  "Hi",
  "Show my cart",
  "Checkout",
  "Add dosa",
  "Confirm",
  "What are my preferences?",
  "Show dosa and review my cart",
])("skips generated wording for %s", async (text) => {
  const { m, state } = thread();
  const prepared = await prepareTurn(text, p, state, m, () => {});
  const writer = vi.fn();
  await prepareWording(prepared, text, "en", writer, () => {});
  expect(writer).not.toHaveBeenCalled();
});

it("keeps the local response when generated wording includes false facts", async () => {
  const { m, state } = thread();
  const text = "Show me dosa";
  const prepared = await prepareTurn(text, p, state, m, () => {});
  await prepareWording(
    prepared,
    text,
    "en",
    async () => "How about {pick} for ₹25?",
    () => {},
  );
  const r = await executePrepared(prepared, text, p, state, m, "en", true);
  expect(r.mode).toBe("Local · invalid response");
  expect(r.text).toContain("₹135");
  expect(r.text).not.toContain("₹25");
});

it("keeps ranking hints subordinate to dietary and spending limits", () => {
  const menu = [
    dish("Bhel", { price: 151 }),
    dish("Dabeli", { open: false }),
    dish("Pani Puri", { allergens: ["peanut"] }),
    dish("Chicken Chaat", { veg_type: "nonveg" }),
    dosa,
  ];
  const result = recommend(menu, { ...p, allergens: ["peanut"] }, learn([]), {
    ...breakfast,
    budget: 150,
    craving: "tangy",
  });
  expect(result.map((x) => x.dish)).toEqual([dosa]);
});
