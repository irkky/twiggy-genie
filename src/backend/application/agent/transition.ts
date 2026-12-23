import type { Understanding } from "../nlu/understand";
import type { Message } from "../../../shared/types/message";
import type { Outcome, State, Tracking } from "./state";
import { freshness, invalidate, lifetime, searchFrame } from "./state";

type Operation = Tracking["operation"];
type Goal = NonNullable<Tracking["goal"]>;
const discovery = (goal?: Goal) =>
  goal === "discover" || goal === "restaurants" || goal === "compare";
function classifyGoal(t: Understanding): Goal | undefined {
  const node = t.objectives.at(-1);
  if (!node) return;
  switch (node.id) {
    case "restaurants":
      return "restaurants";
    case "compare":
      return "compare";
    case "review":
    case "confirm":
      return "checkout";
    case "track":
    case "history":
    case "cancel":
      return "track";
    case "details":
    case "capability":
    case "help":
      return "information";
    case "refine":
    case "recommend":
    case "search":
      return "discover";
    case "reorder":
    case "repeat":
      return "cart";
    default:
      if (node.category === "cart") return "cart";
  }
}
export type Plan = {
  draft: State;
  operation?: Operation;
  reply?: Message;
  goal?: Goal;
  slots?: Tracking["slots"];
  suspended?: Tracking["suspended"];
};
export function planTurn(
  previous: State,
  t: Understanding,
  now: number,
  command?: string,
): Plan {
  const draft = structuredClone(previous);
  const old = previous.tracking;
  const goal = classifyGoal(t);
  const clarify = (text: string): Plan => ({
    draft,
    operation: "clarify",
    reply: { role: "assistant", text, phase: "clarify" },
  });
  if (command === "ambiguous")
    return clarify("Which dish, quantity or spending limit should I change?");
  if (command === "resume") {
    const suspended = old?.suspended ?? [];
    const g = suspended.at(-1);
    if (!g)
      return clarify(
        "There’s no recent search to resume. Which meal should I look for?",
      );
    const restored: State = structuredClone({
      ...g.frame,
      city: previous.city,
      topic: "offers",
    });
    restored.filters = {
      ...restored.filters,
      exclude_allergens: [
        ...new Set([
          ...(restored.filters?.exclude_allergens ?? []),
          ...(previous.filters?.exclude_allergens ?? []),
        ]),
      ],
    };
    if (
      previous.filters?.diet === "jain" ||
      (previous.filters?.diet === "veg" && restored.filters.diet !== "jain")
    )
      restored.filters.diet = previous.filters.diet;
    if (
      restored.filters.diet !== g.frame.filters?.diet ||
      restored.filters.exclude_allergens?.length !==
        (g.frame.filters?.exclude_allergens?.length ?? 0)
    )
      restored.display = undefined;
    if (!restored.display || restored.display.until <= now) {
      restored.options = undefined;
      restored.focus = undefined;
      restored.display = undefined;
      restored.browse = undefined;
    }
    return {
      draft: restored,
      operation: "resume",
      goal: g.goal,
      slots: g.slots,
      suspended: suspended.slice(0, -1),
      reply: {
        role: "assistant",
        text: restored.options?.length
          ? "Here are your earlier choices. Which would you like?"
          : "I’ve restored your search filters. What should I look for?",
        phase: "resume",
        foods: restored.options,
      },
    };
  }
  if (command === "spice") {
    draft.filters = {
      ...draft.filters,
      min_spice: undefined,
      max_spice: undefined,
    };
    draft.browse = undefined;
    return {
      draft,
      operation: "remove",
      slots: old?.slots.filter((x) => x.kind !== "spice"),
      reply: {
        role: "assistant",
        text: "I’ve removed the spice preference. Your other limits still apply.",
      },
    };
  }
  if (command === "servings") {
    const n = t.mentions.find((x) => x.kind === "servings")?.value;
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 1 || n > 99)
      return clarify("How many people should I plan for?");
    draft.servings = n;
    return {
      draft,
      goal: "discover",
      operation: previous.servings ? "replace" : "set",
      reply: {
        role: "assistant",
        text:
          "I’ll plan for " + n + " people. How many portions would you like?",
      },
    };
  }
  if (t.validation !== "valid") return { draft };
  const diet = t.limits.diet ?? previous.filters?.diet;
  if (
    (diet === "veg" || diet === "jain") &&
    /\b(chicken|mutton|fish|prawn|meat|egg)\b/.test(t.entities.dish ?? "") &&
    ["search", "add", "recommend"].includes(t.primary)
  )
    return clarify(
      "That dish conflicts with your vegetarian filter. Would you like a vegetarian alternative?",
    );
  if (
    previous.filters?.diet &&
    ["veg", "jain"].includes(previous.filters.diet) &&
    t.limits.diet === "nonveg"
  )
    return clarify(
      "That conflicts with your dietary filter. Please check your preferences before changing it.",
    );
  if (t.limits.servingCounts.length > 1)
    return clarify("How many people should this meal serve?");
  const servings = t.mentions.find((x) => x.kind === "servings")?.value;
  if (
    typeof servings === "number" &&
    Number.isSafeInteger(servings) &&
    servings > 0
  )
    draft.servings = servings;
  const occasion = t.mentions.find((x) => x.kind === "occasion")?.value;
  if (typeof occasion === "string") draft.occasion = occasion;
  const interruption =
    discovery(old?.goal) &&
    (["cart", "history", "track", "help", "capability"].includes(t.primary) ||
      t.objectives[0]?.id === "cart") &&
    t.objectives.length === 1;
  if (interruption && old?.goal) {
    const frame = searchFrame.parse(previous);
    const suspended = [
      ...old.suspended,
      { goal: old.goal, until: now + lifetime, frame, slots: old.slots },
    ].slice(-2);
    const { diet, exclude_allergens } = previous.filters ?? {};
    return {
      draft: {
        city: previous.city,
        filters: { diet, exclude_allergens },
        tracking: old,
      },
      operation: "suspend",
      goal: goal ?? "cart",
      suspended,
      slots: [],
    };
  }
  return {
    draft,
    goal,
    operation:
      command === "replace" || command === "quantity"
        ? "replace"
        : t.limits.removeBudget || t.limits.removeTime
          ? "remove"
          : undefined,
  };
}
const mutations = new Set([
  "add_to_cart",
  "remove_from_cart",
  "replace_cart_item",
  "update_cart_item",
  "clear_cart",
  "cancel_order",
  "reorder",
  "place_order",
]);
function mergeSlots(base: Tracking["slots"], t: Understanding) {
  const changes = t.mentions
    .filter(
      (x) =>
        ![
          "ordinal",
          "reference",
          "catalogueId",
          "orderId",
          "comparison",
        ].includes(x.kind),
    )
    .map(
      ({
        kind,
        value,
        state,
        source,
        item,
        objective,
        scope,
        excluded,
        resolution,
      }) => ({
        kind,
        value,
        state,
        source,
        item,
        objective,
        scope,
        excluded,
        status: resolution.status,
      }),
    );
  const freshDish = changes.some((c) => c.kind === "dish" && !c.excluded);
  return [
    ...base.filter(
      (old) =>
        !(freshDish && old.scope === "item") &&
        !changes.some(
          (c) =>
            c.kind === old.kind &&
            (c.kind !== "allergen" || c.value === old.value) &&
            (c.kind !== "budget" ||
              c.scope === old.scope ||
              c.state === "removed"),
        ),
    ),
    ...changes,
  ].slice(-16);
}
// Commerce returns a draft and a bounded list of observed events. No text or model field proves success.
export function transition(
  previous: State,
  t: Understanding,
  plan: Plan,
  msg: Message,
  events: Outcome[],
  now: number,
): State {
  const old = previous.tracking;
  const revision = (old?.revision ?? 0) + 1;
  const writes = events.filter(
    (e) => e.status === "ok" && mutations.has(e.tool),
  );
  const failed =
    events.some((e) => e.status === "failed") ||
    msg.phase === "blocked" ||
    msg.phase === "partial";
  const placed = writes.some((e) => e.tool === "place_order");
  const cleared = writes.some((e) => e.tool === "clear_cart");
  const rejected = t.primary === "decline" && t.validation === "valid";
  const reset =
    (t.primary === "reset" && t.validation === "valid" && !plan.reply) ||
    cleared ||
    placed;
  const ambiguous =
    msg.phase === "clarify" ||
    msg.phase === "alternative" ||
    (t.validation !== "valid" && !plan.reply);
  const keep =
    failed ||
    (!plan.reply && t.validation !== "valid") ||
    plan.operation === "clarify";
  const next = structuredClone(keep ? previous : plan.draft);
  next.city = previous.city;
  if (!next.pending || failed || ambiguous || plan.reply || rejected || reset)
    invalidate(next);
  if (next.approval) next.approval.revision = revision;
  if (failed || rejected || keep) {
    next.swap = undefined;
    next.edit = undefined;
  }
  if (failed) {
    next.options = undefined;
    next.focus = undefined;
    next.browse = undefined;
    next.ref = undefined;
  }
  if (!next.options?.length) {
    next.display = undefined;
    next.focus = undefined;
  } else if (
    msg.foods?.length &&
    plan.operation !== "resume" &&
    events.some(
      (e) =>
        [
          "get_recommendations",
          "search_restaurants",
          "get_menu",
          "get_order_history",
        ].includes(e.tool) && e.status === "ok",
    )
  )
    next.display = { revision, until: now + freshness };
  if (next.browse) next.browse.seen = next.browse.seen.slice(-60);
  const pending = !!next.pending;
  const confirmed = placed || events.some((e) => e.status === "challenge");
  const skipped =
    t.objectives.some((o) => o.execution === "write") &&
    !writes.length &&
    !pending;
  const goal =
    placed || pending
      ? "checkout"
      : reset
        ? undefined
        : keep
          ? old?.goal
          : (plan.goal ?? old?.goal);
  const operation: Operation = failed
    ? "invalidate"
    : placed
      ? "complete"
      : confirmed
        ? "confirm"
        : reset
          ? "reset"
          : rejected
            ? "reject"
            : (plan.operation ??
              (ambiguous && msg.phase !== "alternative"
                ? "clarify"
                : !old
                  ? "initialize"
                  : old.goal !== goal
                    ? "set"
                    : "update"));
  const slots = reset
    ? []
    : (plan.slots ??
      (keep || rejected
        ? (old?.slots ?? [])
        : mergeSlots(old?.slots ?? [], t)));
  next.tracking = {
    version: 1,
    revision,
    updated: now,
    goal,
    operation,
    slots,
    unresolved:
      ambiguous && t.validation !== "unsupported"
        ? mergeSlots([], t)
            .filter((x) =>
              [
                "dish",
                "variant",
                "ingredient",
                "customization",
                "quantity",
                "budget",
                "servings",
                "spice",
                "diet",
              ].includes(x.kind),
            )
            .slice(0, 12)
        : undefined,
    intents: t.objectives.map((o) => o.id).slice(0, 6),
    suspended: reset ? [] : (plan.suspended ?? old?.suspended ?? []),
    outcomes: events.slice(-10),
    progress: failed
      ? writes.length
        ? "partial"
        : "failed"
      : rejected
        ? "cancelled"
        : placed
          ? "confirmed"
          : pending
            ? "requested"
            : ambiguous || skipped
              ? "skipped"
              : "completed",
    status:
      failed || ambiguous
        ? "clarifying"
        : rejected
          ? "cancelled"
          : pending
            ? "waiting"
            : reset || goal === "track" || goal === "information"
              ? "completed"
              : "active",
    clarification: failed
      ? "recheck"
      : ambiguous
        ? (t.issues[0] ?? "target").slice(0, 100)
        : undefined,
  };
  return next;
}
