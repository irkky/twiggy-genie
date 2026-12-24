import { cravings } from "../../../shared/constants/recommendations";
import { intentId } from "./registry";
import { z } from "zod";
export type Send = (data: Record<string, unknown>) => void;
export const intent = z.strictObject({
  query: z
    .string()
    .max(120)
    .describe("Short dish or restaurant keywords. Empty if no specific dish."),
  cuisine: z.string().max(60).describe("Cuisine name or empty"),
  quantity: z.number().int().min(1).max(99).optional(),
  max_total: z
    .number()
    .int()
    .nonnegative()
    .max(100000)
    .optional()
    .describe("Omit unless user states a price limit"),
  max_minutes: z
    .number()
    .int()
    .nonnegative()
    .max(100000)
    .optional()
    .describe("Omit unless a delivery time was specified"),
  spicy: z.boolean().optional(),
  ambiguous: z.boolean(),
  craving: z
    .enum(cravings)
    .optional()
    .describe(
      "For implicit food preferences only. Omit for a named dish, cuisine or action.",
    ),
  evidence: z
    .string()
    .max(100)
    .optional()
    .describe(
      "Exact short phrase supporting the craving, copied from the request.",
    ),
  invitation: z
    .string()
    .max(160)
    .optional()
    .describe(
      "Optional friendly question with the literal {pick} for a read-only recommendation.",
    ),
  comparison: z
    .enum([
      "cheapest",
      "most expensive",
      "fastest",
      "highest rated",
      "mildest",
      "spiciest",
      "cheaper",
      "faster",
      "more expensive",
      "milder",
      "spicier",
      "more options",
    ])
    .optional()
    .describe(
      "Only for a clear request to rank options or browse alternatives without other constraints. Omit otherwise.",
    ),
});
export const batchHints = z.strictObject({
  segments: z
    .array(
      z.strictObject({
        id: intentId.extract(["search", "compare", "unknown", "unsupported"]),
        hint: intent,
      }),
    )
    .min(2)
    .max(6),
});
export type SearchContext = {
  pending?: boolean;
  topic?: "cart" | "offers";
  editing?: boolean;
  city: string;
  choices?: readonly string[];
  cart: readonly string[];
  constraints?: Readonly<{
    budget?: number;
    maxMinutes?: number;
    diet?: string;
    exclude?: readonly string[];
    minSpice?: number;
    maxSpice?: number;
  }>;
  cartTotal?: number;
  focused?: string;
  goal?: string;
  servings?: number;
  unitCap?: number;
  previousSearch?: string;
  cuisine?: string;
};
export type Intent = z.infer<typeof intent>;
export type Interpreter = (
  text: string,
  send: Send,
  context?: Readonly<SearchContext>,
  segments?: readonly string[],
) => Promise<unknown>;

export type { IntentName } from "./registry";
export type Slot<T> =
  | { status: "missing" | "unknown" | "removed" }
  | { status: "explicit" | "inferred"; value: T };

export type FailureCode =
  | "timeout"
  | "rate limited"
  | "authentication"
  | "model unavailable"
  | "invalid response"
  | "service unavailable"
  | "request rejected"
  | "network"
  | "provider unavailable";
export class ProviderFailure extends Error {
  constructor(readonly code: FailureCode) {
    super(code);
  }
}
