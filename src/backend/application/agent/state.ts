import { attributes } from "../../../shared/constants/food-search";
import {
  cravings,
  recommendationStyles,
} from "../../../shared/constants/recommendations";
import { z } from "zod";
import { filters, food } from "../../../shared/schemas/catalogue";
import { tools } from "../../../shared/contracts/mcp-tools";
import { intentId } from "../nlu/registry";
import { mention } from "../nlu/entity";

const count = z.number().int().nonnegative();
const rank = z.object({
  field: z.enum(["price", "eta", "rating", "spice_level"]),
  direction: z.union([z.literal(1), z.literal(-1)]),
  label: z.string().max(120),
});
export const searchFrame = z.object({
  suggestedId: z.string().optional(),
  casualSpice: z.boolean().optional(),
  choiceTask: z
    .object({
      kind: z.literal("add"),
      quantity: count.min(1).max(99),
      ids: z.array(z.string()).min(1).max(6),
      until: count,
      cartVersion: count,
    })
    .optional(),
  filters: filters.optional(),
  searchTerms: z.array(z.string().min(1).max(60)).max(4).optional(),
  alternativeFor: z.string().max(120).optional(),
  omitted: z.array(z.string().min(1).max(80)).max(12).optional(),
  awaiting: z
    .object({
      kind: z.enum([
        "budget",
        "delivery",
        "spice",
        "diet",
        "quantity",
        "dish",
        "allergen",
      ]),
      strict: z.boolean().optional(),
      until: count,
    })
    .optional(),
  cap: count.optional(),
  unitCap: count.optional(),
  options: z.array(food).max(6).optional(),
  focus: z.string().optional(),
  browse: z
    .object({
      rank: rank.optional(),
      style: z.enum(recommendationStyles).optional(),
      craving: z.enum(cravings).optional(),
      retrieval: z
        .object({
          tags: z.array(z.enum(attributes)).max(attributes.length),
          keyword: z.string().max(120).optional(),
          cuisine: z.string().max(60).optional(),
        })
        .optional(),
      bounds: z.array(rank.extend({ limit: z.number() })).max(8),
      seen: z.array(z.string().max(180)).max(60),
    })
    .optional(),
  qty: count.max(99).optional(),
  servings: count.optional(),
  occasion: z.string().max(40).optional(),
  display: z.object({ revision: count, until: count }).optional(),
});
const goal = z.enum([
  "discover",
  "restaurants",
  "compare",
  "cart",
  "checkout",
  "track",
  "information",
]);
const operation = z.enum([
  "initialize",
  "set",
  "update",
  "replace",
  "remove",
  "confirm",
  "reject",
  "suspend",
  "resume",
  "complete",
  "reset",
  "invalidate",
  "clarify",
]);
const outcome = z.object({
  tool: z.enum(
    Object.keys(tools) as [keyof typeof tools, ...(keyof typeof tools)[]],
  ),
  status: z.enum(["ok", "failed", "challenge"]),
  target: z.string().max(80).optional(),
});
const slot = mention
  .pick({
    kind: true,
    value: true,
    state: true,
    source: true,
    item: true,
    objective: true,
    scope: true,
    excluded: true,
  })
  .extend({ status: mention.shape.resolution.shape.status });
const tracking = z.object({
  version: z.literal(1),
  revision: count,
  updated: count,
  operation,
  goal: goal.optional(),
  status: z.enum(["active", "clarifying", "completed", "cancelled", "waiting"]),
  intents: z.array(intentId).max(6),
  progress: z.enum([
    "requested",
    "completed",
    "skipped",
    "failed",
    "partial",
    "cancelled",
    "confirmed",
  ]),
  clarification: z.string().max(100).optional(),
  unresolved: z.array(slot).max(12).optional(),
  suspended: z
    .array(
      z.object({
        goal,
        until: count,
        frame: searchFrame,
        slots: z.array(slot).max(16),
      }),
    )
    .max(2),
  slots: z.array(slot).max(16),
  outcomes: z.array(outcome).max(10),
});
const fingerprint = z.string().regex(/^[0-9a-f]{64}$/);
export const dialogueState = searchFrame.extend({
  quantityChoice: z
    .object({
      id: z.string(),
      count: count.min(1).max(99),
      version: count,
      until: count,
    })
    .optional(),
  earlier: z
    .object({
      options: z.array(food).max(6),
      until: count,
      suggestedId: z.string().optional(),
      focus: z.string().optional(),
    })
    .optional(),
  removal: z
    .object({ revision: count, key: fingerprint, until: count })
    .optional(),
  lastLanguage: z.enum(["hi", "hinglish", "en"]).optional(),
  orderRef: z
    .object({ id: z.string().uuid(), until: count, revision: count.optional() })
    .optional(),
  trackAfterApproval: z.boolean().optional(),
  spiceOffer: z
    .object({
      query: z.string().max(120),
      quantity: count.max(99),
      revision: count,
      until: count,
    })
    .optional(),
  learning: z
    .object({
      aliases: z
        .array(z.object({ key: fingerprint, dish: z.string().max(80) }))
        .max(8),
      miss: z
        .object({
          key: fingerprint,
          until: count,
          learnable: z.boolean(),
          repeated: z.boolean(),
        })
        .optional(),
    })
    .optional(),
  taste: z
    .object({
      cuisine: z.string().max(50).optional(),
      spice: z.number().int().min(0).max(5).optional(),
    })
    .optional(),
  topic: z.enum(["cart", "offers"]).optional(),
  city: z.string().max(80).optional(),
  pending: z.string().max(100).optional(),
  second: z.boolean().optional(),
  approval: z
    .object({ version: count, until: count, revision: count })
    .optional(),
  ref: z.string().optional(),
  swap: z.string().optional(),
  replacement: z
    .object({
      cartKey: z.string(),
      until: count,
      milder: z.boolean(),
      cheaper: z.boolean(),
      sources: z.array(z.string()).min(1).max(100),
      quantity: count.min(1).max(99).optional(),
      choices: z.array(food).max(3),
    })
    .optional(),
  edit: z
    .object({
      request: z.string().max(1500),
      ids: z.array(z.string()).max(100),
      version: count,
    })
    .optional(),
  tracking: tracking.optional(),
});
export type State = z.infer<typeof dialogueState>;
export type Tracking = z.infer<typeof tracking>;
export type Outcome = z.infer<typeof outcome>;
export const lifetime = 30 * 60_000,
  freshness = 5 * 60_000;
export function invalidate(s: State) {
  s.pending = undefined;
  s.second = false;
  s.approval = undefined;
  delete s.trackAfterApproval;
}
export function expire(previous: State, city: string, now: number): State {
  const prior = previous.tracking;
  if (
    (previous.city && previous.city !== city) ||
    (prior && now >= prior.updated + lifetime)
  )
    return {
      city,
      tracking: prior && {
        ...prior,
        operation: "invalidate",
        goal: undefined,
        status: "cancelled",
        progress: "cancelled",
        slots: [],
        unresolved: [],
        outcomes: [],
        intents: [],
        suspended: [],
        clarification: undefined,
      },
    };
  const s = structuredClone(previous);
  s.city = city;
  if (s.tracking)
    s.tracking.suspended = s.tracking.suspended.filter((g) => g.until > now);
  if (
    s.spiceOffer &&
    (s.spiceOffer.until <= now ||
      s.spiceOffer.revision !== s.tracking?.revision)
  )
    delete s.spiceOffer;
  if (s.quantityChoice && s.quantityChoice.until <= now)
    delete s.quantityChoice;
  if (s.replacement && s.replacement.until <= now) delete s.replacement;
  if (s.earlier && now >= s.earlier.until) delete s.earlier;
  if (
    s.removal &&
    (s.removal.until <= now || s.removal.revision !== prior?.revision)
  )
    delete s.removal;
  if (s.orderRef && s.orderRef.until <= now) delete s.orderRef;
  if (
    s.choiceTask &&
    (!s.display || s.choiceTask.until <= now || s.display.until <= now)
  )
    delete s.choiceTask;
  if (s.awaiting && s.awaiting.until <= now) s.awaiting = undefined;
  if (s.display && s.display.until <= now) {
    s.options = undefined;
    s.focus = undefined;
    s.display = undefined;
    delete s.suggestedId;
    s.swap = undefined;
    s.browse = undefined;
  }
  if (
    !s.pending ||
    !s.approval ||
    s.approval.until <= now ||
    s.approval.revision !== prior?.revision
  ) {
    if (s.tracking?.status === "waiting") {
      s.tracking.status = "cancelled";
      s.tracking.operation = "invalidate";
      s.tracking.progress = "cancelled";
    }
    invalidate(s);
  }
  return s;
}
// Legacy rows may retain search criteria, never unverifiable approvals or references.
export function loadState(raw: unknown, city: string, now: number) {
  const s = dialogueState.parse(raw ?? {});
  if (!s.tracking)
    return expire(
      { city: s.city, filters: s.filters, cap: s.cap, unitCap: s.unitCap },
      city,
      now,
    );
  return expire(s, city, now);
}
export function persistable(s: State) {
  const clean = dialogueState.parse(s);
  if (Buffer.byteLength(JSON.stringify(clean)) > 65536)
    throw Error("Dialogue state exceeds limit");
  return clean;
}
