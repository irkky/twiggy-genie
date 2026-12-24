import type { Profile } from "../../../shared/types/profile";
import type { Interpreter, Send } from "../nlu/contract";
import { parseTurn } from "../nlu/parse";
import { resolveTurn } from "../nlu/understand";
import type { State, MCP } from "./agent-types";

// Keep tools and mutable state outside NLU. Reuse the read for dialogue routing.
export async function interpretMessage(
  text: string,
  p: Profile,
  s: State,
  m: MCP,
  send: Send,
  interpret?: Interpreter,
) {
  const budgetReply = !!(s.options?.length === 0 && s.filters);
  const parsed = parseTurn(text, budgetReply);
  const needsDish =
    parsed.primary === "add" &&
    parsed.action.quantity &&
    /^(?:please )?(?:order|add|buy) \w+[.! ]*$/.test(parsed.canonical);
  if (needsDish && !parsed.entities.dish && !parsed.issues.length) {
    parsed.issues.push("missing target");
    parsed.needsProvider = false;
  }
  const snapshot =
    (parsed.needsProvider ||
      (parsed.index != null && !s.options?.[parsed.index]) ||
      (parsed.primary === "affirm" && !s.pending) ||
      (parsed.primary === "add" && parsed.reference)) &&
    !parsed.issues.length
      ? (await m.call("view_cart")).cart
      : undefined;
  const turn = await resolveTurn(
    parsed,
    {
      city: p.city,
      goal: s.tracking?.goal,
      servings: s.servings,
      unitCap: s.unitCap,
      pending: !!s.pending,
      topic: s.topic,
      editing: !!s.edit,
      choices: s.options?.map((x) => x.name),
      cart: snapshot?.items.map((x) => x.name) ?? [],
      cartTotal: snapshot?.total,
      focused: s.options?.find((x) => x.id === s.focus)?.name,
      previousSearch: s.filters?.query,
      cuisine: s.filters?.cuisine,
      constraints: {
        budget: s.cap ?? p.budget,
        maxMinutes: s.filters?.max_eta,
        diet: s.filters?.diet ?? p.diet,
        exclude: [
          ...new Set([...p.allergens, ...(s.filters?.exclude_allergens ?? [])]),
        ],
        minSpice: s.filters?.min_spice,
        maxSpice: s.filters?.max_spice,
      },
    },
    interpret,
    send,
  );
  return { turn, snapshot };
}
