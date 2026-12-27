import type { FailureCode } from "../nlu/contract";

export type Stage = "interpret" | "reply";
export type Result =
  | "accepted"
  | "invalid"
  | "ambiguous"
  | "ungrounded"
  | "skipped"
  | "disabled"
  | "no key"
  | "control"
  | "deadline"
  | "guarded"
  | "unused"
  | "unavailable"
  | FailureCode;
type StageRecord = {
  attempts: number;
  constrained?: boolean;
  ms: number;
  outcome: Result;
  input?: number;
  output?: number;
};
export type Routing = "hybrid" | "llm_first" | "local";
export type Diagnostics = {
  routing: Routing;
  proposal?: "accepted" | "ambiguous" | "invalid" | "ungrounded";
  resolution?: "semantic" | "local" | "guarded" | "control";
  source?: "voice" | "typed";
  uncertain?: boolean;
  reference?:
    | "pending"
    | "choice"
    | "conflict"
    | "cart"
    | "listing"
    | "earlier"
    | "recommendation"
    | "order";
  timing?: { retrievalMs: number; executionMs: number };
  interpret: StageRecord;
  reply: StageRecord;
};
const stage = (): StageRecord => ({ attempts: 0, ms: 0, outcome: "skipped" });
export function diagnostics(routing: Routing) {
  const data: Diagnostics = { routing, interpret: stage(), reply: stage() };
  return {
    data,
    attempt: (key: Stage) => {
      data[key].attempts++;
    },
    async time<T>(key: Stage, fn: () => Promise<T>) {
      const start = performance.now();
      try {
        return await fn();
      } finally {
        data[key].ms = Math.round(performance.now() - start);
      }
    },
  };
}
export type Monitor = ReturnType<typeof diagnostics>;
export function processingMode(d: Diagnostics) {
  const accepted = d.interpret.outcome === "accepted",
    written = d.reply.outcome === "accepted";
  const label =
    accepted && written
      ? "Groq · interpretation + reply"
      : accepted
        ? "Groq · interpretation"
        : written
          ? "Groq · reply"
          : "Local";
  const failed = [d.interpret, d.reply].find(
    (x) =>
      !["accepted", "skipped", "disabled", "control", "unused"].includes(
        x.outcome,
      ),
  );
  if (!failed) return label;
  const stage = failed === d.reply ? "wording" : "interpretation";
  const reason = failed.outcome === "invalid" ? "rejected" : failed.outcome;
  return label + " · " + stage + " " + reason;
}
