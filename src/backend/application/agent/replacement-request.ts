import type { State } from "./state";
import { injection, affirm } from "../nlu/parse";
import { numbers } from "../nlu/actions";
import { hindiRequest } from "../nlu/hindi";
import { normalize } from "../nlu/dialogue";
export type ReplacementRequest =
  | {
      kind: "search";
      source: string;
      milder: boolean;
      cheaper: boolean;
      quantity?: number;
    }
  | { kind: "pick"; index: number }
  | { kind: "cancel" | "repeat" | "expired" };

export const clean = (text: string) =>
  normalize(text)
    .replace(/[.!?।]+$/, "")
    .trim();
const normalized = (s: string) =>
  clean(s).replace(/[()]/g, "").replace(/\s+/g, " ");
export const matches = (name: string, source: string) =>
  (" " + normalized(name) + " ").includes(" " + normalized(source) + " ");

// Comparative requests only. Named replacements and ordinary ranking questions
// keep their existing handlers. Never accept a model-generated selection.
export function replacementRequest(
  text: string,
  state: State,
): ReplacementRequest | undefined {
  const t = clean(text);
  if (injection.test(t)) return;
  const pending = state.replacement;
  if (
    pending &&
    /^(?:no|cancel(?: the)?(?: swap| replacement)?|keep (?:the )?original(?: item)?|never mind|रहने दो|नहीं|rehne do|nahi)$/.test(
      t,
    )
  )
    return { kind: "cancel" };
  const ordinal = t.match(
    /^(?:(?:go with|choose|pick|select|replace with|swap with) )?(?:the )?(?:option )?([1-9]\d?|first|second|third|one|two|three|पहला|दूसरा|तीसरा|pehla|dusra|teesra)(?: one| option| वाला| वाला चुनो| please)?$/,
  );
  if (pending && ordinal) {
    const index = [
      ["1", "one", "first", "पहला", "pehla"],
      ["2", "two", "second", "दूसरा", "dusra"],
      ["3", "three", "third", "तीसरा", "teesra"],
    ].findIndex((a) => a.includes(ordinal[1]));
    return { kind: "pick", index: index < 0 ? Number(ordinal[1]) - 1 : index };
  }
  if (/^replace with option \d+$/.test(t))
    return { kind: pending ? "repeat" : "expired" };
  if (
    pending &&
    (affirm.test(t) ||
      /^(?:it|that|add it|go ahead|checkout|place order|option \d+)$/.test(t))
  )
    return { kind: "repeat" };
  if (pending?.choices.length) {
    const name = t.replace(
      /^(?:(?:replace|swap) (?:it )?with |choose |pick |go with |the )/,
      "",
    );
    const exact = pending.choices.filter(
      (d) => normalized(d.name) === normalized(name),
    );
    const found = exact.length
      ? exact
      : pending.choices.filter((d) => matches(d.name, name));
    if (found.length === 1)
      return { kind: "pick", index: pending.choices.indexOf(found[0]) };
    if (found.length > 1) return { kind: "repeat" };
  }
  const milder =
    /\b(?:less spicy|milder|kam (?:teekha|tikha|spicy))\b|कम तीख/.test(t);
  const cheaper =
    /\b(?:cheaper|less expensive|more affordable|sast[ai])\b|सस्त/.test(t);
  if (
    !(milder || cheaper) ||
    /\b(?:not|never|don.t|mat|nahi|instead of)\b|नहीं|मत /.test(t)
  )
    return;
  const en = t.match(
    /^(?:please |can you |could you )?(?:swap|replace|switch|change) (.+?) (?:for|with|to) (.+)$/,
  );
  const hi = t.match(
    /^(.+?) (?:ko|को|ki jagah|की जगह) .*(?:badal do|badlo|कर दो|बदल दो|बदलो|replace karo|kar do)$/,
  );
  if (!en && !hi) return;
  const source = hindiRequest((en ?? hi)![1])
    .replace(/^(?:my |the )/, "")
    .trim();
  const count = en?.[2].match(
    /^(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:milder|cheaper|less spicy|servings|portions)/,
  )?.[1];
  return {
    kind: "search",
    source: /^(?:it|this|that|this item|this dish)$/.test(source) ? "" : source,
    milder,
    cheaper,
    quantity: count ? (numbers[count] ?? Number(count)) : undefined,
  };
}
