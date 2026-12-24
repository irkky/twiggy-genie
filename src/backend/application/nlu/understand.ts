import { canRecommend, cravingFor } from "./craving";
import type { Craving } from "../../../shared/constants/recommendations";
import { recognize } from "./recognize";
import type { Mention } from "./entity";
import { classify, type Objective } from "./classify";
import { segment } from "./segments";
import { graph, registry } from "./registry";
import {
  intent,
  batchHints,
  type Interpreter,
  ProviderFailure,
  type FailureCode,
  type SearchContext,
  type Send,
} from "./contract";
import { injection, parseTurn, type Parsed } from "./parse";

type Source = "local" | "hybrid" | "fallback";
type Single = Parsed & {
  source: Source;
  craving?: Craving;
  invitation?: string;
  failure?: FailureCode;
  validation: "valid" | "clarify" | "unsupported";
  provider:
    | "skipped"
    | "accepted"
    | "unavailable"
    | "invalid"
    | "ambiguous"
    | "ungrounded";
  inferred?: { query?: string; cuisine?: string; comparison?: string };
  resolvedReference?: Readonly<{ from: "choices" | "cart"; name: string }>;
};
export type Input = {
  text: string;
  context: Readonly<SearchContext>;
  budgetReply?: boolean;
};

function bounded(ctx: Readonly<SearchContext>): Readonly<SearchContext> {
  const trim = (v?: string) => v?.slice(0, 120);
  const list = (items: readonly string[] = []) =>
    Object.freeze(items.slice(0, 6).map((x) => x.slice(0, 120)));
  const c = ctx.constraints;
  return Object.freeze({
    goal: trim(ctx.goal),
    servings: ctx.servings,
    unitCap: ctx.unitCap,
    pending: ctx.pending,
    topic: ctx.topic,
    editing: ctx.editing,
    city: ctx.city.slice(0, 60),
    choices: list(ctx.choices),
    cart: list(ctx.cart),
    focused: trim(ctx.focused),
    previousSearch: trim(ctx.previousSearch),
    cuisine: trim(ctx.cuisine),
    cartTotal: ctx.cartTotal,
    constraints:
      c &&
      Object.freeze({
        budget: c.budget,
        maxMinutes: c.maxMinutes,
        minSpice: c.minSpice,
        maxSpice: c.maxSpice,
        diet: trim(c.diet),
        exclude: list(c.exclude),
      }),
  });
}

// Only a bounded read-only search suggestion may cross this boundary. Neither
// numeric defaults nor model guesses can set a spending limit or a quantity.
export async function understand(
  input: Input,
  provider?: Interpreter,
  send: Send = () => {},
): Promise<Understanding> {
  return resolveTurn(
    parseTurn(input.text, input.budgetReply),
    input.context,
    provider,
    send,
  );
}
async function resolveSingle(
  parsed: Parsed,
  ctx: Readonly<SearchContext>,
  provider?: Interpreter,
  send: Send = () => {},
): Promise<Single> {
  const issues = [...parsed.issues];
  if (
    parsed.index != null &&
    !ctx.choices?.[parsed.index] &&
    !ctx.cart[parsed.index]
  )
    issues.push("missing choice");
  if (
    parsed.reference === "focus" &&
    !parsed.limits.diet &&
    !parsed.limits.spicy &&
    !parsed.limits.mild &&
    parsed.primary === "add" &&
    !ctx.focused &&
    ctx.choices?.length !== 1 &&
    !parsed.entities.dish
  )
    issues.push("missing selection");
  const choice =
    parsed.index != null
      ? ctx.choices?.[parsed.index]
      : parsed.reference === "focus"
        ? ctx.focused
        : undefined;
  const cartItem = parsed.index != null ? ctx.cart[parsed.index] : undefined;
  const local: Single = {
    resolvedReference: choice
      ? { from: "choices", name: choice }
      : cartItem
        ? { from: "cart", name: cartItem }
        : undefined,
    ...parsed,
    issues,
    source: "local",
    validation:
      parsed.primary === "unsupported"
        ? "unsupported"
        : issues.length
          ? "clarify"
          : "valid",
    provider: "skipped",
  };
  if (issues.length) return local;
  const craving = cravingFor(parsed);
  if (craving || parsed.retrieval) {
    local.craving = craving;
    local.primary = "search";
  }
  if (!parsed.needsProvider) return local;
  function fallback(reason: Single["provider"]): Single {
    if (craving) return { ...local, source: "fallback", provider: reason };
    const uncertain =
      parsed.primary === "unknown" ||
      (!parsed.entities.dish &&
        !parsed.entities.cuisine &&
        !parsed.restaurant &&
        !/\b(?:dinner|lunch|breakfast|snack|recommend|suggest|menu|food|options)\b/.test(
          parsed.canonical,
        ) &&
        !parsed.limits.diet &&
        !parsed.limits.spicy &&
        !parsed.limits.mild &&
        parsed.limits.amount == null &&
        !parsed.limits.minutes);
    const clarify =
      uncertain ||
      reason === "ambiguous" ||
      (!parsed.entities.dish && parsed.primary === "add" && !parsed.restaurant);
    return {
      ...local,
      source: "fallback",
      provider: reason,
      validation: clarify ? "clarify" : "valid",
      issues: clarify ? ["uncertain request"] : [],
    };
  }
  if (!provider) return fallback("unavailable");
  let raw: unknown;
  try {
    raw = await provider(parsed.original, send, ctx);
  } catch (error) {
    return {
      ...fallback("unavailable"),
      failure:
        error instanceof ProviderFailure ? error.code : "provider unavailable",
    };
  }
  const output = intent.safeParse(raw);
  if (!output.success) return fallback("invalid");
  const ai = output.data;
  if (ai.ambiguous) return fallback("ambiguous");
  const evidence = ai.evidence?.trim().toLowerCase();
  const quotedMood =
    evidence &&
    evidence.length >= 3 &&
    parsed.normalized.toLowerCase().includes(evidence);
  const specific = ai.query.trim() || ai.cuisine.trim();
  // The model can only suggest how to rank a read. Only the parser sets hard limits.
  if (
    canRecommend(parsed) &&
    !specific &&
    (craving || (ai.craving && quotedMood))
  ) {
    return {
      ...local,
      primary: "search",
      source: "hybrid",
      provider: "accepted",
      craving: craving ?? ai.craving,
      invitation: ai.invitation,
    };
  }
  if (
    ai.comparison &&
    parsed.primary === "unknown" &&
    !parsed.negated &&
    !/\b(order|add|replace|remove|cancel|confirm|clear|buy|allerg\w*)\b/.test(
      parsed.canonical,
    )
  ) {
    return {
      ...local,
      primary: "compare",
      source: "hybrid",
      provider: "accepted",
      inferred: { comparison: ai.comparison },
    };
  }
  const grounded = (value: string) => {
    const key = value.trim().toLowerCase();
    return key &&
      /^[\p{L}\p{M}\d' &-]+$/u.test(key) &&
      [parsed.normalized.toLowerCase(), parsed.canonical].some((t) =>
        (" " + t.replace(/[^\p{L}\p{M}\d\x27 &-]+/gu, " ") + " ").includes(
          " " + key + " ",
        ),
      )
      ? key
      : undefined;
  };
  const query = grounded(ai.query),
    cuisine = grounded(ai.cuisine);
  if (!query && !cuisine) return fallback("ungrounded");
  if (parsed.entities.dish && query && !query.includes(parsed.entities.dish))
    return fallback("ungrounded");
  return {
    ...local,
    primary: parsed.primary === "unknown" ? "search" : parsed.primary,
    source: "hybrid",
    provider: "accepted",
    craving: undefined,
    inferred: { query, cuisine },
    invitation: ai.invitation,
  };
}

export type Understanding = Single & {
  mentions: Mention[];
  objectives: Objective[];
};
export async function resolveTurn(
  parsed: Parsed,
  context: Readonly<SearchContext>,
  provider?: Interpreter,
  send: Send = () => {},
): Promise<Understanding> {
  const ctx = bounded(context);
  const parts = segment(parsed.original, parsed);
  const objectives = classify(parts, ctx);
  const first = objectives[0];
  const mentions = objectives.flatMap((node, i) => {
    const start = parsed.original.indexOf(node.segment);
    const found = recognize(
      node,
      i,
      start >= 0 && parsed.original.lastIndexOf(node.segment) === start
        ? start
        : undefined,
    );
    for (const m of found) {
      if (m.issues.length) node.issues.unshift(...m.issues);
      if (
        m.kind === "location" &&
        m.value !== ctx.city.toLowerCase() &&
        m.value !== "office" &&
        m.value !== "home"
      )
        node.issues.push("location");
      if (
        m.kind === "time" &&
        !["today", "आज"].includes(String(m.value)) &&
        node.execution === "write"
      )
        node.issues.push("schedule");
    }
    if (found.filter((m) => m.kind === "restaurant").length > 1)
      node.issues.push("restaurant");
    return found;
  });
  const issues = objectives.flatMap((o) => o.issues);
  if (!graph.safeParse(objectives).success) issues.push("invalid sequence");
  if (injection.test(parsed.normalized) && !issues.includes("unsupported"))
    issues.push("unsupported");
  if (parts.length === 1) {
    const primary =
      first.id === "capability"
        ? "capability"
        : first.id === "policy" || !first.supported
          ? "unsupported"
          : parsed.primary;
    const single = await resolveSingle(
      {
        ...parsed,
        primary,
        issues,
        needsProvider: parsed.needsProvider && primary !== "capability",
      },
      ctx,
      provider,
      send,
    );
    if (
      (single.source === "hybrid" || single.craving || single.retrieval) &&
      first.id === "unknown"
    ) {
      first.id = single.primary;
      Object.assign(first, registry[first.id]);
    }
    if (single.inferred?.query && !first.targets.length)
      first.targets = [single.inferred.query];
    first.issues = single.issues;
    return {
      ...single,
      objectives,
      mentions: single.inferred
        ? recognize(
            first,
            0,
            parsed.original.indexOf(first.segment),
            single.inferred,
          )
        : mentions,
    };
  }
  let failure: FailureCode | undefined;
  let source: Source = "local",
    outcome: Single["provider"] = "skipped";
  const unresolved = objectives.filter(
    (n) => n.id === "unknown" || (n.parsed.needsProvider && !n.entities.dish),
  );
  if (!issues.length && unresolved.length) {
    source = "fallback";
    outcome = "unavailable";
    if (provider) {
      try {
        const result = batchHints.safeParse(
          await provider(
            parsed.original,
            send,
            ctx,
            parts.map((p) => p.text),
          ),
        );
        outcome = "invalid";
        if (result.success && result.data.segments.length === parts.length) {
          const hints = result.data.segments;
          const suggestions = await Promise.all(
            objectives.map(async (n, i) => {
              if (!unresolved.includes(n)) return;
              const { hint, id } = hints[i];
              const resolved = await resolveSingle(
                { ...n.parsed, needsProvider: true },
                ctx,
                async () => hint,
                send,
              );
              return !resolved.craving &&
                resolved.provider === "accepted" &&
                resolved.primary === id
                ? resolved
                : undefined;
            }),
          );
          if (unresolved.every((n) => suggestions[objectives.indexOf(n)])) {
            for (const [index, s] of suggestions.entries())
              if (s) {
                const n = objectives[index];
                Object.assign(n, registry[s.primary], {
                  id: s.primary,
                  parsed: s,
                });
                if (s.inferred?.query) n.targets = [s.inferred.query];
              }
            source = "hybrid";
            outcome = "accepted";
          }
        }
      } catch (error) {
        failure =
          error instanceof ProviderFailure
            ? error.code
            : "provider unavailable";
        outcome = "unavailable";
      }
    }
    if (outcome !== "accepted") issues.push("partial request");
  }
  if (objectives.some((o) => o.execution === "write") && source === "hybrid")
    issues.push("partial request");
  const unsupported =
    objectives.some((o) => !o.supported) || issues.includes("unsupported");
  return {
    ...first.parsed,
    original: parsed.original,
    normalized: parsed.normalized,
    language: parsed.language,
    objectives,
    mentions:
      source === "hybrid"
        ? objectives.flatMap((n, i) =>
            recognize(n, i, undefined, (n.parsed as Single).inferred),
          )
        : mentions,
    primary: first.id,
    secondary: objectives.slice(1).map((o) => o.id),
    issues,
    source,
    provider: outcome,
    failure,
    validation: unsupported
      ? "unsupported"
      : issues.length
        ? "clarify"
        : "valid",
  };
}
