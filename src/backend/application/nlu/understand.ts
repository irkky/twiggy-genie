import {
  intent,
  type Interpreter,
  type SearchContext,
  type Send,
} from "./contract";
import { parseTurn, type Parsed } from "./parse";

type Source = "local" | "hybrid" | "fallback";
export type Understanding = Parsed & {
  source: Source;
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
export async function resolveTurn(
  parsed: Parsed,
  context: Readonly<SearchContext>,
  provider?: Interpreter,
  send: Send = () => {},
): Promise<Understanding> {
  const ctx = bounded(context);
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
  const local: Understanding = {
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
  if (issues.length || !parsed.needsProvider) return local;
  function fallback(reason: Understanding["provider"]): Understanding {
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
  } catch {
    return fallback("unavailable");
  }
  const output = intent.safeParse(raw);
  if (!output.success) return fallback("invalid");
  const ai = output.data;
  if (ai.ambiguous) return fallback("ambiguous");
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
    inferred: { query, cuisine },
  };
}
