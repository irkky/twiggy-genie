import dishes from "../../data/original/dishes.json";
import restaurants from "../../data/original/restaurants.json";
import { food, filters } from "../../src/shared/schemas/catalogue";
import { profileSchema } from "../../src/shared/schemas/profile";
import { search } from "../../src/backend/domain/catalogue/search";
import { prepareTurn } from "../../src/backend/application/agent/turn";
import { executePrepared } from "../../src/backend/application/agent/agent";
import {
  loadState,
  persistable,
} from "../../src/backend/application/agent/state";
import type {
  MCP,
  State,
} from "../../src/backend/application/agent/agent-types";
import { ProviderFailure } from "../../src/backend/application/nlu/contract";

const profile = profileSchema.parse({
  city: "Bengaluru",
  diet: "veg",
  budget: 500,
  allergens: [],
});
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
          eta: d.prep_minutes,
        }),
      ),
  );
let unexpectedTools = 0;
const tools = {
  async call(name: string, args = {}) {
    if (name === "view_cart")
      return { cart: { items: [], total: 0, version: 1 } };
    if (name === "get_order_history") return { orders: [] };
    if (name === "get_recommendations" || name === "search_restaurants")
      return {
        restaurants: [],
        dishes: search(menu, filters.parse(args), profile),
      };
    unexpectedTools++;
    throw Error(name);
  },
} as MCP;
type Step = [
  text: string,
  intent: string,
  phase: string | undefined,
  reply: RegExp,
  top?: RegExp,
];
const conversations: Step[][] = [
  [
    ["crispylicious", "unknown", "clarify", /\?/],
    ["crispylicious", "unknown", "clarify", /I meant/i],
    ["I meant dosa", "search", "suggest", /understood.*dosa/i, /dosa/i],
    ["show me crispylicious", "search", "suggest", /dosa/i, /dosa/i],
    ["under 200", "search", "alternative", /₹199/],
    ["start over", "reset", undefined, /reset/i],
    ["crispylicious", "unknown", "clarify", /\?/],
  ],
  [
    [
      "Mujhe golgappe dikhao under ₹300",
      "search",
      "suggest",
      /kaisa|mein/i,
      /pani puri/i,
    ],
    ["under 200", "search", "suggest", /pani puri/i, /pani puri/i],
    ["Veg only", "search", "suggest", /pani puri/i, /pani puri/i],
    ["What's in my cart?", "cart", undefined, /empty/i],
    ["go back", "search", "resume", /earlier|previous/i, /pani puri/i],
  ],
  [
    ["मुझे डोसा दिखाओ", "search", "suggest", /मिनट/, /dosa/i],
    ["Which one is cheapest?", "compare", undefined, /lowest|cheapest/i],
    ["no peanuts", "refine", "suggest", /dosa/i, /dosa/i],
    ["something cheaper", "compare", "alternative", /cheaper/i],
  ],
  [
    [
      "something crispy and tangy",
      "search",
      "suggest",
      /puri/i,
      /bhel puri|pani puri/i,
    ],
    ["no peanuts", "refine", "suggest", /puri/i, /pani puri/i],
    ["within 30 minutes", "search", "suggest", /puri/i, /pani puri/i],
    ["show me biryani", "search", "alternative", /biryani.*30 minutes/i],
  ],
];
async function evaluate() {
  let turns = 0,
    semantic = 0,
    quality = 0;
  for (const [index, steps] of conversations.entries()) {
    let state: State = {},
      limit = 500,
      noPeanuts = false,
      maxEta = Infinity;
    for (const [text, intent, phase, reply, top] of steps) {
      turns++;
      const cap = text.match(/under ₹?(\d+)/i);
      if (cap) limit = Number(cap[1]) - 1;
      if (text === "no peanuts") noPeanuts = true;
      if (text === "within 30 minutes") maxEta = 30;
      const prepared = await prepareTurn(
        text,
        profile,
        state,
        tools,
        () => {},
        turns === 1
          ? async () => {
              throw new ProviderFailure("timeout");
            }
          : undefined,
      );
      const msg = await executePrepared(prepared, text, profile, state, tools);
      state = loadState(persistable(state), profile.city, Date.now());
      const first = msg.foods?.[0];
      const understood =
        prepared.turn.primary === intent &&
        msg.phase === phase &&
        (!top || (!!first && top.test(first.name))) &&
        (turns !== 1 || prepared.turn.failure === "timeout") &&
        (msg.foods ?? []).every(
          (d) =>
            d.open &&
            d.veg_type === "veg" &&
            d.price <= limit &&
            d.eta <= maxEta &&
            (!noPeanuts || !d.allergens.includes("peanut")),
        );
      const good =
        reply.test(msg.text) &&
        msg.text.length <= 400 &&
        !/undefined|\{pick\}|NaN/.test(msg.text) &&
        !msg.order &&
        !msg.preview &&
        (phase !== "suggest" ||
          (!!first &&
            msg.text.includes(first.name) &&
            msg.text.includes("₹" + first.price) &&
            msg.text.includes(first.eta + " ")));
      if (understood) semantic++;
      if (good) quality++;
      if (!understood || !good)
        console.error({
          scenario: index + 1,
          text,
          understood,
          good,
          actual: prepared.turn.primary,
          phase: msg.phase,
          reply: msg.text,
        });
    }
  }
  console.log({
    conversations: conversations.length,
    turns,
    semantic,
    quality,
    unexpectedTools,
  });
  if (semantic !== turns || quality !== turns || unexpectedTools)
    process.exitCode = 1;
}
void evaluate();
