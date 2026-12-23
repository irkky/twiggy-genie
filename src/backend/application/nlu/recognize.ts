import { cities } from "../../../shared/constants/cities";
import { followUp, names, numbers } from "./actions";
import { constraints, allergens } from "./constraints";
import type { Objective } from "./classify";
import { mention, type Mention, type EntityKind } from "./entity";
import { prepare } from "./normalize";

const customization =
  /\b(?:less|extra|more|half|double|no|without)\s+(?:sugar|salt|cheese|sauce|butter|oil|ice|cream|mayo|toppings?|chilli)\b/g;
const location = new RegExp(
  "\\b(" + Object.keys(cities).join("|") + "|bangalore|bombay|home|office)\\b",
  "gi",
);
const size =
  /\b(small|medium|large|regular|combo|special|half|full|coastal)\b/g;
const ingredient =
  /\b(onion|garlic|tomatoes?|ginger|cilantro|coriander|mushrooms?|capsicum)\b/g;
const approx =
  /\b(?:about|around|roughly|approximately|approx|nearly|lagbhag)\b|लगभग|~/i;
const range =
  /(\d+)\s*(?:-|–|to|से|and(?=\s*\d+\s*(?:rs|rupees|min)))\s*(?:₹|rs\.?)?\s*(\d+)/i;
const count = (s: string) => (s === "do" ? 2 : (numbers[s] ?? Number(s)));

function groups(raw: string) {
  // Keep modifiers with their target. Never split a list of allergens into dishes.
  const result: string[] = [];
  let start = 0;
  for (const m of raw.matchAll(
    /\s+(?:and|or|और|aur|plus|instead of|with|from|to)\s+|,\s+/gi,
  )) {
    const left = raw.slice(start, m.index),
      right = raw.slice(m.index + m[0].length);
    const l = prepare(left),
      r = prepare(right);
    if (
      ((names.test(l.canonical) &&
        names.test(r.canonical) &&
        !/^from$/i.test(m[0].trim())) ||
        (l.restaurant && r.restaurant)) &&
      !/\b(?:no|without|avoid|exclude)\s+[^,]+$/i.test(
        left.replace(/\b(?:without|no) (?:onions?|garlic|peanuts?)$/i, ""),
      )
    ) {
      result.push(left);
      start = m.index + m[0].length;
    }
  }
  result.push(raw.slice(start));
  return result;
}

export function recognize(
  node: Objective,
  objective: number,
  offset: number | undefined,
  inferred?: { query?: string; cuisine?: string; comparison?: string },
) {
  const out: Mention[] = [];
  const pieces = groups(node.segment);
  let cursor = 0,
    item = 0;
  for (const raw of pieces) {
    const from = node.segment.indexOf(raw, cursor);
    cursor = from + raw.length;
    const p = node.parsed;
    const local = pieces.length === 1 ? p : prepare(raw);
    const t = local.canonical;
    const limits = pieces.length === 1 ? p.limits : constraints(t);
    const matches = p.fuzzy
      ? []
      : [...t.matchAll(new RegExp(names.source, "g"))];
    const label = matches[0]?.[0] ?? p.fuzzy?.text ?? inferred?.query;
    const target =
      label && !/^(desserts?|sweet)$/.test(label) ? item : undefined;
    const emit = (
      kind: EntityKind,
      value: Mention["value"],
      scope: Mention["scope"] = "intent",
      opts: Partial<Mention> = {},
      evidence?: string,
    ) => {
      if (
        (typeof value === "number" && !Number.isFinite(value)) ||
        (Array.isArray(value) && !value.every(Number.isFinite))
      ) {
        value = null;
        opts = { ...opts, state: "unknown", issues: ["invalid amount"] };
      }
      const literal = evidence ?? (typeof value === "string" ? value : "");
      const index = literal
        ? raw.toLowerCase().indexOf(literal.toLowerCase())
        : -1;
      const exact =
        index >= 0 &&
        raw.toLowerCase().lastIndexOf(literal.toLowerCase()) === index &&
        !/[\p{L}\p{M}\d]/u.test(raw[index - 1] ?? "") &&
        !/[\p{L}\p{M}\d]/u.test(raw[index + literal.length] ?? "");
      const span =
        exact && offset != null && offset >= 0
          ? offset + from + index
          : undefined;
      const named =
        kind === "dish" ||
        kind === "restaurant" ||
        kind === "catalogueId" ||
        kind === "orderId" ||
        kind === "reference" ||
        kind === "ordinal";
      out.push(
        mention.parse({
          kind,
          value,
          scope,
          raw: exact ? raw.slice(index, index + literal.length) : raw,
          span: span == null ? undefined : [span, span + literal.length],
          intent: node.id,
          objective,
          item: scope === "item" || scope === "per_item" ? target : undefined,
          state: "explicit",
          source: "rule",
          negated: node.status === "negated",
          excluded: false,
          precision: "exact",
          issues: [],
          resolution: {
            status: named ? "unresolved" : "not_applicable",
            candidates: [],
          },
          ...opts,
        }),
      );
    };
    const scope = target == null ? "intent" : "item";
    for (const m of matches) {
      if (/^(desserts?|sweet)$/.test(m[0])) {
        emit("category", "dessert", "intent", {}, m[0]);
        continue;
      }
      const excluded = /\b(?:without|not|except|avoid|no)\s+(?:the )?$/.test(
        t.slice(0, m.index),
      );
      emit("dish", m[0], "item", {
        item: item++,
        excluded,
        negated: excluded || node.status === "negated",
      });
    }
    if (!matches.length && label)
      emit("dish", label, "item", {
        item: item++,
        source: inferred?.query ? "model" : "rule",
      });
    if (local.restaurant)
      emit("restaurant", local.restaurant.toLowerCase(), "restaurant", {
        item: target,
      });
    if (
      p.entities.cuisine &&
      !/^(desserts?|sweet)$/.test(p.entities.cuisine) &&
      t.includes(p.entities.cuisine)
    )
      emit("cuisine", p.entities.cuisine);
    else if (inferred?.cuisine)
      emit("cuisine", inferred.cuisine, "intent", { source: "model" });
    const action =
      pieces.length === 1 ? p.action : followUp(limits.description);
    const originalDigits = raw.replace(/[०-९]/g, (x) =>
      String(x.charCodeAt(0) - 2406),
    );
    const between = originalDigits.match(range);
    const estimated =
      approx.test(raw) &&
      /(?:\d|one|two|three|four|five|six|seven|eight|nine|ten|hundred|sau|दो|तीन|चार|सौ)/i.test(
        originalDigits,
      ) &&
      !/tell me about|what about|how about/i.test(raw);
    const nonExact = between || estimated;
    const uncertain = originalDigits.match(
      /(?:about|around|roughly|approx(?:imately)?|nearly|lagbhag|लगभग|~)\s*(?:₹|rs\.?)?\s*\d+\s*(?:minutes?|min|मिनट|rupees?|rs)?/i,
    );
    const window = between
      ? originalDigits.slice(
          Math.max(0, between.index! - 4),
          between.index! + between[0].length + 9,
        )
      : (uncertain?.[0] ?? raw);
    const rangeKind = /\bmin|मिनट/i.test(window)
      ? "duration"
      : /₹|\brs\b|rupee|rupay|रुप|budget/i.test(window)
        ? "budget"
        : "quantity";
    const numeric = (
      kind: "quantity" | "budget" | "duration",
      val: number | undefined,
      where: Mention["scope"],
    ) => {
      if (nonExact && rangeKind === kind) {
        const v = between
          ? ([Number(between[1]), Number(between[2])] as [number, number])
          : (val ?? Number(originalDigits.match(/\d+/)?.[0]));
        emit(
          kind,
          typeof v === "number" && !Number.isFinite(v) ? null : v,
          where,
          {
            precision: between ? "range" : "approximate",
            issues: ["inexact constraint"],
          },
        );
        return;
      }
      if (val != null)
        emit(
          kind,
          val,
          where,
          {
            issues:
              val <= 0 || (kind === "quantity" && val > 99)
                ? ["invalid amount"]
                : [],
            state:
              kind === "budget" && p.entities.budget.status === "inferred"
                ? "inferred"
                : "explicit",
          },
          String(val),
        );
    };
    if (
      !p.orderId &&
      !p.catalogueId &&
      !p.numericChoice &&
      !(
        nonExact &&
        rangeKind !== "quantity" &&
        action.quantity ===
          Number((between ?? uncertain)?.[0].match(/\d+/)?.[0])
      )
    )
      numeric("quantity", action.quantity, scope);
    for (const n of limits.servingCounts)
      emit("servings", count(n), "request", {}, n);
    const budgetScope = limits.perItem
      ? "per_item"
      : pieces.length > 1 && target != null
        ? "item"
        : "request";
    numeric("budget", limits.amount, budgetScope);
    if (!nonExact)
      for (const amount of limits.amounts.slice(1))
        numeric("budget", amount, budgetScope);
    if (limits.removeBudget || limits.unknownBudget)
      emit("budget", null, "request", {
        state: limits.removeBudget ? "removed" : "unknown",
      });
    numeric("duration", limits.minutes, "intent");
    if (!nonExact)
      for (const minutes of limits.durations.slice(1))
        numeric("duration", minutes, "intent");
    if (limits.removeTime)
      emit("duration", null, "intent", { state: "removed" });
    for (const m of t.matchAll(size)) emit("variant", m[0], scope);
    if (limits.diet) emit("diet", limits.diet, scope);
    for (const risk of [...limits.exclude].sort(
      (a, b) => t.search(allergens[a]) - t.search(allergens[b]),
    ))
      emit("allergen", risk, scope, {
        excluded: true,
        negated: true,
        resolution: { status: "unverified", candidates: [] },
      });
    for (const m of t.matchAll(ingredient)) {
      const excluded =
        /\b(?:no|not|without|avoid|exclude|except|bina)\b/.test(t) ||
        /nahi|नहीं/.test(raw);
      emit("ingredient", m[0], scope, {
        excluded,
        negated: excluded,
        resolution: { status: "unverified", candidates: [] },
        issues: ["unverified ingredient"],
      });
    }
    for (const m of t.matchAll(customization))
      emit("customization", m[0], scope, {
        issues: ["unsupported customization"],
        excluded: /^(no|without)/.test(m[0]),
      });
    if (limits.spicy) emit("spice", "spicy", scope);
    if (limits.mild) emit("spice", "mild", scope);
    for (const m of raw.matchAll(location))
      emit(
        "location",
        m[0]
          .toLowerCase()
          .replace("bangalore", "bengaluru")
          .replace("bombay", "mumbai"),
        "request",
        {},
        m[0],
      );
    for (const m of t.matchAll(/\b(breakfast|dinner|lunch|snack|brunch)\b/g))
      emit("occasion", m[0]);
    for (const m of raw.matchAll(
      /\b(tomorrow|today|tonight|next week|(?:at|by) \d{1,2}(?::\d\d)?\s*(?:am|pm))\b|कल|आज/gi,
    ))
      emit("time", m[0].toLowerCase(), "request");
    if (pieces.length === 1) {
      if (p.index != null || p.numericChoice)
        emit("ordinal", p.index != null ? p.index + 1 : p.numericChoice!);
      else if (p.reference || p.primary === "repeat" || p.restaurantReference)
        emit(
          "reference",
          p.restaurantReference
            ? "restaurant"
            : p.primary === "repeat"
              ? "previous"
              : p.reference!,
        );
      if (p.rank || inferred?.comparison)
        emit("comparison", p.rank?.label ?? inferred!.comparison!, "intent", {
          source: p.rank ? "rule" : "model",
        });
      if (p.orderId) emit("orderId", p.orderId);
      if (p.catalogueId) emit("catalogueId", p.catalogueId);
    }
  }
  return out;
}
