import { cravingFor } from "../nlu/craving";
import { names, numbers } from "../nlu/actions";
import { allergens } from "../nlu/constraints";
import { prepare } from "../nlu/normalize";
import type { Understanding } from "../nlu/understand";
import { applyPreferences } from "./preferences";
import { freshness, type State } from "./state";

type Kind = NonNullable<State["awaiting"]>["kind"];
export const questions: Record<Kind, string> = {
  budget: "What’s your spending limit in rupees?",
  delivery: "How many minutes can delivery take?",
  spice: "Would you prefer mild or spicy food?",
  diet: "Which dietary preference should I use?",
  quantity: "How many portions should I look for?",
  dish: "Which dish would you like?",
  allergen: "Which allergen should I exclude?",
};

// Store validated search fields, never an unfinished command to replay later.
export function missingSlot(t: Understanding, draft: State, now: number) {
  if (
    !t.issues.length ||
    t.validation !== "clarify" ||
    t.objectives.length !== 1 ||
    t.restaurant ||
    t.fuzzy
  )
    return;
  const text = t.canonical.replace(/[.?! ]+$/, "");
  const only = (...issues: string[]) =>
    t.issues.every((i) => issues.includes(i));
  const { limits, entities } = t;
  let kind: Kind | undefined;
  if (
    only("incomplete constraint", "unverified restriction") &&
    /\b(without|avoid|allergic to)$/.test(text)
  )
    kind = "allergen";
  else if (
    only("incomplete constraint") &&
    /\b(under|below|up to|budget of)$/.test(text)
  )
    kind = "budget";
  else if (
    only("servings") &&
    limits.servingCounts.length === 1 &&
    entities.dish &&
    t.primary === "add"
  )
    kind = "quantity";
  else if (
    only("missing target", "uncertain request") &&
    /^(?:please )?(?:add|order|buy)(?: \w+)?$/.test(text) &&
    (t.action.quantity || t.issues.includes("missing target"))
  )
    kind = "dish";
  else
    for (const field of ["budget", "spice", "diet", "delivery"] as const)
      if (only(field)) kind = field;
  if (!kind || !["unknown", "search", "refine", "add"].includes(t.primary))
    return;
  const prev = draft.filters;
  applyPreferences(
    {
      ...limits,
      diet: kind === "diet" ? undefined : limits.diet,
      amount: kind === "budget" ? undefined : limits.amount,
      minutes: kind === "delivery" ? undefined : limits.minutes,
      spicy: kind !== "spice" && limits.spicy,
      mild: kind !== "spice" && limits.mild,
      removeTime: false,
      removeBudget: false,
    },
    draft,
  );
  draft.filters = {
    ...draft.filters,
    query: entities.dish ?? (kind === "dish" ? undefined : prev?.query),
    cuisine: entities.cuisine ?? (!entities.dish ? prev?.cuisine : undefined),
  };
  const guests = t.mentions.find((x) => x.kind === "servings")?.value;
  if (typeof guests === "number") draft.servings = guests;
  draft.awaiting = {
    kind,
    until: now + freshness,
    strict: /\b(under|below)\b/.test(text),
  };
  draft.qty =
    t.action.quantity ?? (entities.dish || kind === "dish" ? 1 : draft.qty);
  draft.options = undefined;
  const craving = cravingFor(t);
  draft.browse =
    craving || t.retrieval
      ? {
          style: "personal",
          craving,
          retrieval: t.retrieval,
          seen: [],
          bounds: [],
        }
      : undefined;
  draft.swap = undefined;
  draft.edit = undefined;
  draft.topic = "offers";
  return {
    draft,
    goal: "discover",
    reply: { role: "assistant", phase: "clarify", text: questions[kind] },
  } as const;
}

export function slotReply(text: string, s: State) {
  if (!s.awaiting || /[-–]/.test(text)) return;
  const t = prepare(text).canonical.replace(/[.!? ]+$/, "");
  const waiting = s.awaiting;
  const count = t.match(
    /^(\d+|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|chaar|paanch)(?: (?:portions?|plates?|please))?$/,
  )?.[1];
  if (count && waiting?.kind === "quantity") {
    const qty = count === "do" ? 2 : (numbers[count] ?? Number(count));
    if (qty > 0 && qty <= 99) return { query: "find food", qty };
  }
  if (waiting?.kind === "budget" && /^\d{1,5}(?: rupees)?$/.test(t))
    return { query: (waiting.strict ? "under " : "up to ") + t.split(" ")[0] };
  if (waiting?.kind === "delivery" && /^\d{1,4}$/.test(t))
    return { query: "within " + t + " minutes" };
  if (
    waiting?.kind === "allergen" &&
    Object.values(allergens).some((re) => re.exec(t)?.[0] === t)
  )
    return { query: "without " + t };
  if (waiting?.kind === "dish" && t.match(names)?.[0] === t)
    return { query: "find " + t, qty: s.qty };
  if (
    (waiting?.kind === "spice" && /^(mild|spicy|light)$/.test(t)) ||
    (waiting?.kind === "diet" &&
      /^(veg|vegetarian|non ?veg|jain|eggetarian)$/.test(t))
  )
    return { query: t };
}
