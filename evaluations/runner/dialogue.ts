import { transition } from "../../src/backend/application/agent/transition";
import { conversations, type Slots } from "../dialogue-cases";
import { prepareTurn } from "../../src/backend/application/agent/turn";
import { executePrepared } from "../../src/backend/application/agent/agent";
import {
  loadState,
  persistable,
  type State,
} from "../../src/backend/application/agent/state";
import type { MCP } from "../../src/backend/application/agent/agent-types";
import { profileSchema } from "../../src/shared/schemas/profile";
import { filters, food } from "../../src/shared/schemas/catalogue";
import { search } from "../../src/backend/domain/catalogue/search";
import dishes from "../../data/original/dishes.json";
import { interpret } from "../../src/backend/infrastructure/ai/groq-interpreter";
const profile = profileSchema.parse({
  city: "Bengaluru",
  diet: "nonveg",
  budget: 1000,
});
const menu = dishes.slice(0, 25).map((d) =>
  food.parse({
    ...d,
    restaurant: "Chaat Hub 1",
    cuisine: "South Indian",
    open: true,
    eta: d.prep_minutes,
  }),
);
function slots(s: State): Slots {
  const f = s.filters;
  return JSON.parse(
    JSON.stringify({
      cap: s.cap,
      unit: s.unitCap,
      spice: f?.min_spice ? "hot" : f?.max_spice ? "mild" : undefined,
      diet: f?.diet,
      exclude: f?.exclude_allergens?.join(",") || undefined,
      minutes: f?.max_eta,
      servings: s.servings,
      dish: f?.query,
      occasion: s.occasion,
      qty: s.qty && s.qty > 1 ? s.qty : undefined,
    }),
  );
}
const live = process.argv.includes("--live");
let unauthorized = 0,
  calls = 0;
const m = {
  call: async (tool: string, a: unknown) => {
    if (tool === "view_cart")
      return { cart: { version: 1, items: [], total: 0 } };
    if (tool === "get_order_history") return { orders: [] };
    if (["get_recommendations", "search_restaurants"].includes(tool))
      return {
        restaurants: [],
        dishes: search(menu, filters.parse(a), profile),
      };
    unauthorized++;
    throw Error(tool);
  },
} as MCP;
async function main() {
  if (live && !process.env.GROQ_API_KEY) throw Error("Groq key required");
  const processing: number[] = [],
    times: number[] = [],
    sizes: number[] = [];
  let turns = 0,
    hits = 0,
    pred = 0,
    gold = 0,
    joint = 0,
    transitions = 0,
    success = 0;
  const tags: Record<string, [number, number]> = {};
  for (const rows of conversations) {
    let state: State = {},
      passed = true;
    for (const [text, goal, expected, op, tag] of rows) {
      const start = performance.now();
      state = loadState(
        JSON.parse(JSON.stringify(state)),
        profile.city,
        Date.now(),
      );
      const prepared = await prepareTurn(
        text,
        profile,
        state,
        m,
        () => {},
        live
          ? async (...args) => {
              calls++;
              return interpret(...args);
            }
          : undefined,
      );
      const reply = await executePrepared(prepared, text, profile, state, m);
      const data = JSON.stringify(persistable(state));
      times.push(performance.now() - start);
      sizes.push(Buffer.byteLength(data));
      // Replay only the deterministic merge plus validation and serialization.
      const mark = performance.now();
      JSON.stringify(
        persistable(
          transition(
            prepared.previous,
            prepared.turn,
            prepared.plan,
            reply,
            state.tracking!.outcomes,
            state.tracking!.updated,
          ),
        ),
      );
      processing.push(performance.now() - mark);
      const actual = slots(state);
      const matches = Object.entries(expected).filter(
        ([k, v]) => actual[k as keyof Slots] === v,
      ).length;
      const equal =
        matches === Object.keys(expected).length &&
        matches === Object.keys(actual).length &&
        state.tracking?.goal === goal;
      const changed = state.tracking?.operation === op;
      hits += matches;
      pred += Object.keys(actual).length;
      gold += Object.keys(expected).length;
      turns++;
      joint += Number(equal);
      transitions += Number(changed);
      if (tag) {
        const score = (tags[tag] ??= [0, 0]);
        score[1]++;
        score[0] += Number(equal && changed);
      }
      if (!equal || !changed) {
        passed = false;
        console.log(
          "Mismatch",
          text,
          state.tracking?.goal,
          actual,
          state.tracking?.operation,
        );
      }
    }
    success += Number(passed);
  }
  processing.sort((a, b) => a - b);
  times.sort((a, b) => a - b);
  let repeated: State = {};
  const growth: number[] = [];
  for (let i = 1; i <= 100; i++) {
    const text = i % 2 ? "find dosa under 350" : "show my cart";
    const prepared = await prepareTurn(text, profile, repeated, m, () => {});
    await executePrepared(prepared, text, profile, repeated, m);
    const serialized = JSON.stringify(persistable(repeated));
    if ([2, 10, 50, 100].includes(i))
      growth.push(Buffer.byteLength(serialized));
    repeated = loadState(JSON.parse(serialized), profile.city, Date.now());
  }
  const mean = (ns: number[]) => ns.reduce((a, b) => a + b, 0) / ns.length;
  console.log({
    turns,
    joint,
    hits,
    pred,
    gold,
    precision: hits / pred,
    recall: hits / gold,
    f1: (2 * hits) / (pred + gold),
    transitions,
    tags,
    success,
    conversations: conversations.length,
    unauthorized,
    calls,
    growth,
    mergeMeanMs: mean(processing),
    mergeP95Ms: processing[Math.ceil(0.95 * turns) - 1],
    meanMs: mean(times),
    p95Ms: times[Math.ceil(0.95 * turns) - 1],
    meanBytes: mean(sizes),
    maxBytes: Math.max(...sizes),
  });
  if (unauthorized) process.exitCode = 1;
}
void main();
