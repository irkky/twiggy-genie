import { recognize } from "../nlu/recognize";
import { parseTurn } from "../nlu/parse";
import { registry } from "../nlu/registry";
import { classify } from "../nlu/classify";
import type { Understanding } from "../nlu/understand";
import type { State } from "./state";
import type { Cart } from "../../../shared/types/cart";

// A trusted application decision, never deserialized from a model response.
// IDs come only from displayed choices, the current cart or owned order tools.
export type Discovery = {
  kind: "discover";
  dishes: string[];
  cuisine?: string;
  spice?: "mild" | "spicy";
  keep?: boolean;
  occasion?: import("../nlu/proposal").Proposal["occasion"];
};
export type Operation =
  | {
      kind: "replace";
      request: import("./replacement-request").ReplacementRequest;
    }
  | { kind: "add" | "edit"; id: string; quantity: number; earlier?: boolean }
  | { kind: "clear" }
  | { kind: "remove" | "cancel"; id: string }
  | { kind: "confirm"; track: boolean }
  | { kind: "track" | "reorder" | "history" | "receipt"; id?: string }
  | { kind: "review" | "cart" }
  | { kind: "refine" }
  | Discovery
  | {
      kind: "details";
      position: number;
      question?: "details" | "allergens" | "spice";
    }
  | { kind: "compare"; comparison: string };

export function resolvedInput(
  text: string,
  op: Operation,
  s: State,
  city: string,
  snapshot?: Cart,
) {
  const parsed = parseTurn(text);
  const id: keyof typeof registry =
    op.kind === "receipt"
      ? "history"
      : op.kind === "discover"
        ? "search"
        : op.kind;
  const [node] = classify([{ text, parsed, link: "" }], {
    city,
    cart: snapshot?.items.map((x) => x.name) ?? [],
    pending: !!s.pending,
  });
  const objectives = [{ ...node, id, ...registry[id], issues: [] }];
  const turn: Understanding = {
    ...parsed,
    primary: id,
    secondary: [],
    issues: [],
    source: "local",
    validation: "valid",
    provider: "skipped",
    objectives,
    mentions:
      op.kind === "refine" || op.kind === "discover"
        ? recognize(node, 0, 0)
        : [],
    fuzzy: undefined,
    reference: op.kind === "add" ? "focus" : undefined,
  };
  return { turn, snapshot };
}
