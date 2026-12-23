import { it, expect, vi } from "vitest";
import { understand } from "../../src/backend/application/nlu/understand";
import { resolveCatalogue } from "../../src/backend/application/catalogue-resolution";
import { presented } from "../../src/backend/application/agent/link";
import { allowed } from "../../src/backend/domain/policies/dietary-policy";
import { food } from "../../src/shared/schemas/catalogue";
import dishes from "../../data/original/dishes.json";
const context = { city: "Bengaluru", cart: [], choices: ["Dosa", "Pizza"] };
const read = (text: string) => understand({ text, context });
const menu = dishes
  .slice(0, 25)
  .map((d) =>
    food.parse({
      ...d,
      open: true,
      eta: 25,
      cuisine: "South Indian",
      restaurant: "Chaat Hub 1",
    }),
  );

it.each(["do dosa", "2 dosas", "दो डोसा", "२ डोसा", "two dosai"])(
  "normalizes quantities in %s",
  async (text) => {
    const t = await read(text);
    expect(t.mentions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "dish", value: "dosa" }),
        expect.objectContaining({ kind: "quantity", value: 2, item: 0 }),
      ]),
    );
  },
);
it.each(["do sau rupaye", "दो सौ रुपये", "₹200", "INR 200", "200 bucks"])(
  "normalizes INR without creating quantities in %s",
  async (text) => {
    const t = await read(text);
    expect(t.mentions.find((m) => m.kind === "budget")?.value).toBe(200);
    expect(t.mentions.some((m) => m.kind === "quantity")).toBe(false);
  },
);
it.each(["the second one", "option 2", "choice two", "दूसरा वाला"])(
  "keeps ordinal position separate for %s",
  async (text) => {
    const t = await read(text);
    expect(t.mentions.find((m) => m.kind === "ordinal")?.value).toBe(2);
    expect(t.mentions.some((m) => m.kind === "quantity")).toBe(false);
    expect(presented(t, { options: [menu[4], menu[0]] })?.id).toBe(menu[0].id);
    expect(
      t.mentions.find((m) => m.kind === "ordinal")?.resolution.candidates,
    ).toEqual([menu[0].id]);
  },
);
it("keeps item-level constraints separate and source slices authentic", async () => {
  const text =
    "Add two large pizzas without onions and one cold coffee with less sugar.";
  const t = await read(text);
  expect(t.validation).toBe("clarify");
  expect(
    t.mentions
      .filter((m) => m.kind === "quantity")
      .map((m) => [m.item, m.value]),
  ).toEqual([
    [0, 2],
    [1, 1],
  ]);
  expect(t.mentions.find((m) => m.kind === "ingredient")).toMatchObject({
    item: 0,
    value: "onion",
    excluded: true,
  });
  expect(t.mentions.find((m) => m.kind === "customization")).toMatchObject({
    item: 1,
    value: "less sugar",
  });
  for (const m of t.mentions)
    if (m.span) expect(text.slice(...m.span)).toBe(m.raw);
});
it("separates people from quantity and total from per-item cost", async () => {
  const party = await read("find food for three people under 600 rupees");
  expect(party.mentions.find((m) => m.kind === "servings")?.value).toBe(3);
  expect(party.entities.quantity.status).toBe("missing");
  expect(party.mentions.find((m) => m.kind === "budget")?.scope).toBe(
    "request",
  );
  expect(
    (await read("find two burgers under 150 each")).mentions.find(
      (m) => m.kind === "budget",
    ),
  ).toMatchObject({ scope: "per_item", item: 0, value: 150 });
});
it("retains zero, removed, unknown and missing separately", async () => {
  for (const [text, status] of [
    ["zero dosa", "explicit"],
    ["no budget", "removed"],
    ["budget unknown", "unknown"],
  ]) {
    const t = await read(text);
    expect(
      t.mentions.find(
        (m) => m.kind === (text === "zero dosa" ? "quantity" : "budget"),
      )?.state,
    ).toBe(status);
  }
  expect((await read("dosa")).mentions.some((m) => m.kind === "budget")).toBe(
    false,
  );
});
it.each([
  "add smoked dragonfruit masala dosa",
  "add idli with chutney",
  "order about 3 rolls",
  "add 2-4 pizzas",
  "add pizza without onion",
  "order paneer pyaaz nahi",
  "order D5555",
  "Order in Pune",
  "order pizza tomorrow",
  "order pizza with less sugar",
  "order dosa from Chaat Hub 1 and idli from Green Cafe 103",
])("requests clarification before acting on %s", async (text) => {
  expect((await read(text)).validation).not.toBe("valid");
});
it("keeps ranges instead of using a quantity endpoint", async () => {
  const t = await read("add 2–4 pizzas");
  expect(t.mentions.find((m) => m.kind === "quantity")).toMatchObject({
    precision: "range",
    value: [2, 4],
  });
});
it("links only within the authorized snapshot and treats ties as ambiguous", () => {
  expect(resolveCatalogue("idli", menu).selected?.id).toBe("D0005");
  expect(
    resolveCatalogue("masala dosa", menu, { variant: "combo" }).status,
  ).toBe("ambiguous");
  expect(resolveCatalogue("rava upma", menu).status).toBe("ambiguous");
  expect(
    resolveCatalogue("lemon rice", menu, { restaurantId: "R013" }).status,
  ).toBe("not_found");
  expect(
    resolveCatalogue("idli", menu, { truncated: true }).selected,
  ).toBeUndefined();
  expect(
    resolveCatalogue("", menu, { trustedId: "D9999" }).selected,
  ).toBeUndefined();
  expect(
    resolveCatalogue(
      "Idli Sambar",
      menu.map((d) => ({ ...d, open: false })),
    ).status,
  ).toBe("unavailable");
});
it("never promotes a unique fuzzy suggestion", () => {
  const r = resolveCatalogue("mysore masla dosa", menu);
  expect(r.candidates).toContain("D0001");
  expect(r.selected).toBeUndefined();
});
it("blocks missing or unknown allergen data for strict exclusions", () => {
  for (const allergens of [["unknown"], ["peanut"], undefined]) {
    expect(
      allowed({ ...menu[0], allergens } as (typeof menu)[number], {
        diet: "veg",
        allergens: ["peanut"],
      }),
    ).toBe(false);
  }
});
it.each(["timeout", "429", "invalid", "id"])(
  "refuses provider faults %s",
  async (reason) => {
    const provider = vi.fn(async () => {
      if (reason === "timeout" || reason === "429") throw Error(reason);
      return reason === "id"
        ? { ambiguous: false, query: "D9999", cuisine: "", dish_id: "D9999" }
        : { query: [] };
    });
    const t = await understand(
      { text: "steamed momos please", context },
      provider,
    );
    expect(provider).toHaveBeenCalledOnce();
    expect(t.validation).toBe("clarify");
    expect(t.mentions.some((m) => m.resolution.candidates.length)).toBe(false);
  },
);
