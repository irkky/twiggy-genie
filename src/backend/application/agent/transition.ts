import { stricterDiet } from "./preferences";
import { missingSlot, questions } from "./slots";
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
  choiceVersion?: number;
  quantityChoice?: State["quantityChoice"];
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
  target?: string,
): Plan {
  const draft = structuredClone(previous);
  draft.awaiting = undefined;
  const old = previous.tracking;
  const goal =
    t.objectives.length > 1 && t.objectives.at(-1)?.id === "details"
      ? "compare"
      : t.primary === "details" && discovery(old?.goal)
        ? old?.goal
        : classifyGoal(t);
  const clarify = (text: string): Plan => ({
    draft,
    operation: "clarify",
    reply: { role: "assistant", text, phase: "clarify" },
  });
  if (command === "ambiguous")
    return clarify("Which dish, quantity or spending limit should I change?");
  if (command === "resume") {
    const suspended = old?.suspended ?? [];
    const index = target
      ? suspended.findLastIndex(
          (x) =>
            x.frame.filters?.query?.includes(target) ||
            x.frame.options?.some((d) => d.name.toLowerCase().includes(target)),
        )
      : suspended.length - 1;
    const g = suspended[index];
    if (!g)
      return clarify(
        "There’s no recent search to resume. Which meal should I look for?",
      );
    const restored: State = structuredClone({
      ...g.frame,
      city: previous.city,
      taste: previous.taste,
      topic: "offers",
    });
    if (previous.cap != null)
      restored.cap = Math.min(previous.cap, restored.cap ?? Infinity);
    if (previous.unitCap != null)
      restored.unitCap = Math.min(
        previous.unitCap,
        restored.unitCap ?? Infinity,
      );
    if (previous.omitted?.length) {
      const omitted = [
        ...new Set([...(restored.omitted ?? []), ...previous.omitted]),
      ];
      if (omitted.length > 12)
        return clarify(
          "Those searches have too many exclusions to combine. Please start a fresh search.",
        );
      restored.omitted = omitted;
    }
    if (restored.awaiting && restored.awaiting.until <= now)
      restored.awaiting = undefined;
    restored.filters = {
      ...restored.filters,
      exclude_allergens: [
        ...new Set([
          ...(restored.filters?.exclude_allergens ?? []),
          ...(previous.filters?.exclude_allergens ?? []),
        ]),
      ],
    };
    restored.filters.diet = stricterDiet(
      restored.filters.diet,
      previous.filters?.diet,
    );
    if (
      restored.cap !== g.frame.cap ||
      restored.unitCap !== g.frame.unitCap ||
      restored.omitted?.length !== g.frame.omitted?.length ||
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
      suspended: suspended.filter((_, i) => i !== index),
      reply: {
        role: "assistant",
        text: restored.awaiting
          ? questions[restored.awaiting.kind]
          : restored.options?.length
            ? restored.alternativeFor
              ? "These were the alternatives to " +
                restored.alternativeFor +
                ". Which would you like?"
              : "Here are your earlier choices. Which would you like?"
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
    if (!draft.qty || draft.qty === 1)
      draft.awaiting = { kind: "quantity", until: now + freshness };
    return {
      draft,
      goal: "discover",
      operation: previous.servings ? "replace" : "set",
      reply: {
        role: "assistant",
        text:
          "I’ll plan for " +
          n +
          " people. " +
          (draft.awaiting
            ? questions.quantity
            : "I’ll keep the " + draft.qty + " portions you requested."),
      },
    };
  }
  if (t.validation !== "valid") return missingSlot(t, draft, now) ?? { draft };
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
    t.limits.diet &&
    stricterDiet(previous.filters?.diet, t.limits.diet) !== t.limits.diet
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
  const newSearch =
    discovery(old?.goal) &&
    !!old &&
    discovery(goal) &&
    !!t.entities.dish &&
    !!previous.filters?.query &&
    t.entities.dish !== previous.filters.query &&
    /^(?:show|find|recommend|suggest|search)\b/.test(t.canonical) &&
    !command;
  const interruption =
    discovery(old?.goal) &&
    (["cart", "history", "track", "help", "capability"].includes(t.primary) ||
      t.objectives[0]?.id === "cart") &&
    t.objectives.length === 1;
  if ((interruption || newSearch) && old?.goal) {
    const frame = searchFrame.parse(previous);
    delete frame.choiceTask;
    const suspended = [
      ...old.suspended,
      { goal: old.goal, until: now + lifetime, frame, slots: old.slots },
    ].slice(-2);
    const { diet, exclude_allergens } = previous.filters ?? {};
    return {
      draft: {
        city: previous.city,
        taste: previous.taste,
        filters: { diet, exclude_allergens },
        omitted: previous.omitted,
        ...(previous.ref || newSearch
          ? { cap: previous.cap, unitCap: previous.unitCap }
          : {}),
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
    msg.phase === "swap-options" ||
    msg.phase === "swap-source" ||
    msg.phase === "clarify" ||
    msg.phase === "alternative" ||
    (t.validation !== "valid" && !plan.reply);
  const keep =
    failed ||
    (!plan.reply && t.validation !== "valid") ||
    plan.operation === "clarify";
  const next = structuredClone(keep ? previous : plan.draft);
  if (msg.phase !== "swap-options" && msg.phase !== "swap-source")
    delete next.replacement;
  if (reset || rejected || failed) next.awaiting = undefined;
  next.city = previous.city;
  if (!next.pending || failed || ambiguous || plan.reply || rejected || reset)
    invalidate(next);
  if (next.approval) next.approval.revision = revision;
  if (
    reset ||
    placed ||
    (events.some((e) => e.tool === "search_restaurants") &&
      msg.phase !== "alternative")
  )
    next.alternativeFor = undefined;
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
  next.quantityChoice = plan.quantityChoice;
  if (msg.phase !== "clear-confirm") delete next.removal;
  if (msg.order?.order_id && /^[a-f0-9-]{36}$/i.test(msg.order.order_id))
    next.orderRef = { id: msg.order.order_id, until: now + lifetime, revision };
  else if (!next.orderRef && !reset) next.orderRef = previous.orderRef;
  // Carry only the addressed order through a cancellation clarification.
  // Do not extend its lifetime or revive a stale reference.
  if (
    msg.phase === "cancel-clarify" &&
    next.orderRef &&
    next.orderRef.revision === old?.revision
  )
    next.orderRef.revision = revision;
  if (reset || failed || rejected || msg.phase === "removed")
    delete next.earlier;
  else if (
    previous.display &&
    previous.options?.length &&
    previous.display.until > now &&
    (msg.phase === "suggest" || msg.phase === "confirm") &&
    previous.options.map((d) => d.id).join() !==
      next.options?.map((d) => d.id).join()
  ) {
    next.earlier = {
      options: previous.options,
      until: previous.display.until,
      suggestedId: previous.suggestedId,
      focus: previous.focus,
    };
  }
  if (
    msg.foods?.length &&
    next.searchTerms &&
    (next.filters?.query || next.browse)
  )
    next.searchTerms = undefined;
  if (msg.phase === "suggest" && msg.foods?.length && next.display)
    next.suggestedId = msg.foods[0].id;
  else if (
    !next.display ||
    !next.options?.some((d) => d.id === next.suggestedId)
  )
    delete next.suggestedId;
  delete next.choiceTask;
  if (
    plan.choiceVersion != null &&
    next.display &&
    next.display.until > now &&
    msg.foods?.length &&
    msg.foods.map((d) => d.id).join() ===
      next.options?.map((d) => d.id).join() &&
    !failed &&
    !reset &&
    !rejected &&
    !next.alternativeFor &&
    (msg.phase === "suggest" || msg.phase === "clarify") &&
    (plan.reply?.foods ||
      events.some((e) => e.tool === "search_restaurants" && e.status === "ok"))
  ) {
    next.choiceTask = {
      kind: "add",
      quantity: next.qty ?? 1,
      ids: msg.foods.map((d) => d.id),
      cartVersion: plan.choiceVersion,
      until: next.display.until,
    };
  }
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
