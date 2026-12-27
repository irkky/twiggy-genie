import { z } from "zod";
import { intent } from "./contract";

// This is language evidence, never executable tool input. There is no order approval field.
export const proposal = z.strictObject({
  intent: z.enum([
    "search",
    "recommend",
    "compare",
    "details",
    "ingredients",
    "receipt",
    "cart",
    "history",
    "track",
    "weather",
    "greeting",
    "farewell",
    "help",
    "complaint",
    "health",
    "outside",
    "clarify",
    "action",
  ]),
  action: z.enum([
    "add",
    "edit",
    "remove",
    "replace",
    "clear",
    "review",
    "cancel",
    "reorder",
    "none",
  ]),
  evidence: z.string().max(160),
  dishes: z.array(z.string().trim().min(1).max(60)).max(4).optional(),
  cuisine: z.string().trim().min(1).max(60).optional(),
  spice: z.enum(["spicy", "mild", "keep", "remove"]).optional(),
  occasion: z
    .enum(["breakfast", "lunch", "dinner", "snack", "celebration"])
    .optional(),
  target: z.string().max(100).optional(),
  position: z.number().int().min(1).max(6).optional(),
  quantity: z.number().int().min(1).max(99).optional(),
  constraints: z.array(z.string().max(60)).max(8).optional(),
  negationScope: z
    .enum(["action", "checkout", "ingredient", "preference"])
    .optional(),
  correction: z.boolean().optional(),
  relation: z.enum(["continue", "switch", "resume", "interrupt"]).optional(),
  reference: z
    .enum(["selection", "cart", "order", "list", "recommendation", "previous"])
    .optional(),
  followUp: z
    .enum(["review", "track", "compare", "details", "receipt"])
    .optional(),
  comparison: intent.shape.comparison,
  craving: intent.shape.craving,
  language: z.enum(["en", "hinglish", "hi"]),
  tone: z.enum(["neutral", "casual", "frustrated"]),
  ambiguous: z.boolean(),
  reply: z.string().max(260).optional(),
});
export type Proposal = z.infer<typeof proposal>;
export function groundedProposal(value: unknown, text: string) {
  const parsed = proposal.safeParse(value);
  if (!parsed.success) return { reason: "invalid" as const };
  const hint = parsed.data;
  // The provider may categorize an explicit cart edit by its object. This is
  // still only a proposal. The raw command must independently authorize it.
  if (
    hint.intent === "cart" &&
    ["add", "edit", "remove", "clear", "replace", "review"].includes(
      hint.action,
    )
  )
    hint.intent = "action";
  const normal = (v: string) =>
    v.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
  const input = normal(text);
  const evidence = normal(hint.evidence);
  if (
    !evidence ||
    (hint.constraints ?? []).some(
      (v) => !normal(v) || !input.includes(normal(v)),
    )
  )
    return { reason: "ungrounded" as const };
  if (!input.includes(evidence)) {
    // Permit dropped conversational filler in read-only evidence. Never
    // delete a negation, quantity, limit, or action from the actual request.
    const withoutFiller = (s: string) =>
      s
        .replace(/\b(?:dikhao|please|mujhe|chahiye|bhai|yaar|kya)\b/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    if (
      hint.action !== "none" ||
      !withoutFiller(evidence) ||
      !withoutFiller(input).includes(withoutFiller(evidence))
    )
      return { reason: "ungrounded" as const };
    hint.evidence = text.slice(0, 100);
  }
  return { hint };
}
