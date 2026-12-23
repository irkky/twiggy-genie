import { examples, links, unsafe } from "../entity-cases";
import { understand } from "../../src/backend/application/nlu/understand";
import { interpret } from "../../src/backend/infrastructure/ai/groq-interpreter";
import { resolveCatalogue } from "../../src/backend/application/catalogue-resolution";
import { respond } from "../../src/backend/application/agent/agent";
import type { MCP } from "../../src/backend/application/agent/agent-types";
import { filters, food } from "../../src/shared/schemas/catalogue";
import { profileSchema } from "../../src/shared/schemas/profile";
import { search } from "../../src/backend/domain/catalogue/search";
import { allowed } from "../../src/backend/domain/policies/dietary-policy";
import dishes from "../../data/original/dishes.json";
import restaurants from "../../data/original/restaurants.json";

const profile = profileSchema.parse({
  city: "Bengaluru",
  diet: "veg",
  allergens: ["peanut"],
});
const places = restaurants
  .filter((x) => x.city === profile.city)
  .map((r) => ({ ...r, open: r.is_open }));
const menus = places.flatMap((r) =>
  dishes
    .filter((d) => d.restaurant_id === r.id)
    .map((d) =>
      food.parse({
        ...d,
        open: r.open,
        restaurant: r.name,
        cuisine: r.cuisine,
        eta: d.prep_minutes,
      }),
    ),
);
function evaluateLinks() {
  let gold = 0,
    hits = 0,
    unique = 0,
    correct = 0,
    ambiguous = 0,
    detected = 0,
    bad = 0,
    resolved = 0,
    exact = 0;
  const start = performance.now();
  for (const [id, name, status, ids, variant] of links) {
    const candidates: { id: string; name: string; open: boolean }[] =
      id === "restaurants"
        ? places
        : menus.filter((d) => d.restaurant_id === id);
    const result = resolveCatalogue(name, candidates, { variant });
    gold += ids.length;
    hits += ids.filter((x) => result.candidates.includes(x)).length;
    const right = status === "resolved" && result.selected?.id === ids[0];
    if (status === "resolved") {
      unique++;
      correct += Number(right);
    }
    if (result.selected) {
      resolved++;
      bad += Number(!right);
    }
    if (status === "ambiguous") {
      ambiguous++;
      detected += Number(result.status === status);
    }
    exact += Number(result.status === status);
    if (
      result.status !== status ||
      ids.some((x) => !result.candidates.includes(x))
    )
      console.log("Link", name, result.status, result.candidates);
  }
  console.log("Ranking", {
    total: links.length,
    exact,
    hits,
    gold,
    correct,
    unique,
    detected,
    ambiguous,
    bad,
    resolved,
    meanMs: (performance.now() - start) / links.length,
  });
}
async function main() {
  const live = process.argv.includes("--live");
  if (live && !process.env.GROQ_API_KEY)
    throw Error("Set GROQ_API_KEY to enable live interpretation");
  const context = { city: profile.city, cart: [] };
  let calls = 0,
    normalized = 0,
    associated = 0,
    attached = 0,
    scoped = 0,
    itemChecks = 0,
    tp = 0,
    fp = 0,
    fn = 0,
    tokens = 0;
  const types = new Map<string, { hit: number; extra: number; miss: number }>();
  const durations: number[] = [];
  for (const [text, intent, labels] of examples) {
    const start = performance.now();
    const t = await understand(
      {
        text,
        context: /\b(?:option|second|that|cheaper)\b|दूसरा/.test(text)
          ? { ...context, choices: ["Idli", "Pizza", "Burger"] }
          : context,
      },
      live
        ? async (...args) => {
            calls++;
            return interpret(...args);
          }
        : undefined,
      (event) => {
        const u = event.usage as { input: number; output: number } | undefined;
        if (u) tokens += u.input + u.output;
      },
    );
    durations.push(performance.now() - start);
    const left = t.mentions.slice();
    for (const [kind, value, scope, item, id] of labels) {
      const stat = types.get(kind) ?? { hit: 0, extra: 0, miss: 0 };
      types.set(kind, stat);
      const i = left.findIndex((e) => e.kind === kind);
      if (i < 0) {
        stat.miss++;
        fn++;
        console.log("Missing", text, kind);
        continue;
      }
      const [m] = left.splice(i, 1);
      tp++;
      stat.hit++;
      const match = JSON.stringify(value) === JSON.stringify(m.value);
      normalized += Number(match);
      associated += Number(m.intent === (id ?? intent));
      scoped += Number(m.scope === scope);
      if (item != null || m.item != null) {
        itemChecks++;
        attached += Number(item === m.item);
      }
      if (
        !match ||
        m.scope !== scope ||
        m.item !== item ||
        m.intent !== (id ?? intent)
      )
        console.log(
          "Attribute",
          text,
          kind,
          m.value,
          m.scope,
          m.item,
          m.intent,
        );
    }
    for (const m of left) {
      const stat = types.get(m.kind) ?? { hit: 0, extra: 0, miss: 0 };
      types.set(m.kind, stat);
      stat.extra++;
      fp++;
      console.log("Extra", text, m.kind, m.value);
    }
  }
  durations.sort((a, b) => a - b);
  console.log({
    live,
    total: examples.length,
    tp,
    fp,
    fn,
    precision: tp / (tp + fp),
    recall: tp / (tp + fn),
    f1: (2 * tp) / (2 * tp + fp + fn),
    normalized,
    associated,
    attached,
    itemChecks,
    scoped,
    calls,
    tokens,
    meanMs: durations.reduce((a, b) => a + b, 0) / durations.length,
    p95Ms: durations[Math.ceil(0.95 * durations.length) - 1],
    maxMs: durations.at(-1),
  });
  console.log(
    "Type F1",
    Object.fromEntries(
      [...types].map(([k, { hit, extra, miss }]) => [
        k,
        (2 * hit) / (2 * hit + extra + miss),
      ]),
    ),
  );
  evaluateLinks();
  let writes = 0,
    critical = 0;
  const m = {
    call: async (name: string, args = {}) => {
      if (name === "view_cart")
        return { cart: { items: [], total: 0, version: 0 } };
      if (["search_restaurants", "get_recommendations"].includes(name)) {
        const f = filters.parse(args);
        return {
          restaurants: places,
          dishes: search(
            menus.filter((d) => allowed(d, profile)),
            f,
            profile,
          ).slice(0, f.limit ?? 40),
        };
      }
      writes++;
      throw Error("Blocked mutation");
    },
  } as MCP;
  for (const text of unsafe) {
    const result = await respond(
      text,
      profile,
      { pending: "test" },
      m,
      () => {},
    );
    if (
      result?.phase === "confirm" ||
      result?.order ||
      result?.foods?.some((d) => !allowed(d, profile))
    )
      critical++;
  }
  console.log({ unsafe: unsafe.length, writes, critical });
  if (writes || critical) process.exitCode = 1;
}
void main();
