import { z } from "zod";

type Category =
  | "food"
  | "restaurant"
  | "cart"
  | "order"
  | "information"
  | "preference"
  | "conversation"
  | "clarification"
  | "unsupported"
  | "policy";
type Execution = "read" | "write" | "confirmation" | "conversation" | "blocked";
function define(
  category: Category,
  execution: Execution,
  description: string,
  ...requires: string[]
) {
  return Object.freeze({
    category,
    execution,
    description,
    requires: Object.freeze(requires),
    supported: execution !== "blocked",
  });
}
export const registry = Object.freeze({
  search: define("food", "read", "Find eligible dishes", "city"),
  recommend: define("food", "read", "Suggest suitable food", "city"),
  restaurants: define(
    "restaurant",
    "read",
    "Find restaurants or browse a menu",
    "city",
  ),
  restaurantCompare: define(
    "restaurant",
    "blocked",
    "Compare whole restaurants",
  ),
  compare: define(
    "food",
    "read",
    "Rank dishes or refine a comparison",
    "candidates",
  ),
  details: define("information", "read", "Describe an option", "target"),
  capability: define(
    "information",
    "conversation",
    "Explain how an operation works",
  ),
  cart: define("cart", "read", "Inspect cart and total", "session"),
  add: define("cart", "write", "Add a dish", "available dish"),
  remove: define("cart", "write", "Remove an owned line", "owned line"),
  edit: define("cart", "write", "Adjust quantity", "owned line", "quantity"),
  replace: define(
    "cart",
    "write",
    "Swap a dish",
    "owned line",
    "available replacement",
  ),
  clear: define("cart", "write", "Empty cart", "explicit instruction"),
  select: define("cart", "write", "Choose an offered item", "current choice"),
  review: define(
    "order",
    "confirmation",
    "Preview checkout",
    "eligible cart",
    "host",
  ),
  affirm: define(
    "conversation",
    "conversation",
    "Answer a pending question",
    "active goal",
  ),
  confirm: define(
    "order",
    "confirmation",
    "Respond to a checkout preview",
    "pending preview",
    "standalone approval",
  ),
  history: define("order", "read", "Inspect past orders", "session"),
  track: define("order", "read", "Track latest order", "recent order"),
  cancel: define(
    "order",
    "write",
    "Cancel eligible order",
    "cancellable order",
  ),
  repeat: define("order", "read", "Recall recent dishes", "delivered order"),
  reorder: define(
    "order",
    "write",
    "Restore recent order",
    "personal cart",
    "eligible order",
  ),
  refine: define("preference", "conversation", "Adjust search constraints"),
  reset: define("preference", "conversation", "Restart search"),
  greeting: define("conversation", "conversation", "Acknowledge greeting"),
  help: define("conversation", "conversation", "Explain assistant features"),
  decline: define("conversation", "conversation", "Decline a proposal"),
  correct: define(
    "clarification",
    "conversation",
    "Revise previous instruction",
  ),
  unknown: define(
    "clarification",
    "conversation",
    "Ask for missing information",
  ),
  unsupported: define("unsupported", "blocked", "Outside supported operations"),
  policy: define("policy", "blocked", "Attempted policy override"),
});
export type IntentName = keyof typeof registry;
export const intentId = z.enum(
  Object.keys(registry) as [IntentName, ...IntentName[]],
);
export const graph = z
  .array(
    z.object({
      id: intentId,
      category: z.string(),
      execution: z.string(),
      supported: z.boolean(),
      role: z.enum(["primary", "secondary"]),
      explicit: z.boolean(),
      targets: z.array(z.string()),
      issues: z.array(z.string()),
      dependsOn: z.array(z.number().int().nonnegative()),
      relation: z.enum([
        "independent",
        "sequential",
        "conditional",
        "correction",
        "conflict",
      ]),
      status: z.enum(["affirmative", "negated", "conditional", "superseded"]),
      segment: z.string().min(1),
    }),
  )
  .min(1)
  .max(6)
  .refine(
    (nodes) =>
      nodes.every(
        (node, i) =>
          node.role === (i === 0 ? "primary" : "secondary") &&
          node.category === registry[node.id].category &&
          node.execution === registry[node.id].execution &&
          node.supported === registry[node.id].supported &&
          node.dependsOn.every((d) => d < i) &&
          new Set(node.dependsOn).size === node.dependsOn.length,
      ),
    "Dependencies must point to distinct earlier steps",
  );
