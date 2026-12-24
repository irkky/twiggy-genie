import { verified } from "./adaptation";
import type { Prepared } from "./turn";
import type { State } from "./state";
import type { Message } from "../../../shared/types/message";

function tokens(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : undefined;
}
export function turnMeter() {
  const start = performance.now();
  let requests = 0,
    input = 0,
    output = 0,
    reports = 0;
  return {
    request() {
      requests++;
    },
    observe(usage: unknown) {
      if (!usage || typeof usage !== "object") return;
      const i = tokens("input" in usage && usage.input),
        o = tokens("output" in usage && usage.output);
      input += i ?? 0;
      output += o ?? 0;
      if (i !== undefined && o !== undefined) reports++;
    },
    snapshot(
      { turn, adapted }: Pick<Prepared, "turn" | "adapted">,
      state: State,
      msg: Message,
    ) {
      const miss = state.learning?.miss;
      return {
        v: 1,
        latencyMs: Math.round(performance.now() - start),
        requests,
        input,
        output,
        reports,
        fallback:
          requests > 0 &&
          (!!turn.failure ||
            turn.source === "fallback" ||
            !["accepted", "skipped"].includes(turn.provider)),
        provider: turn.failure ?? turn.provider,
        intent: turn.primary,
        outcome:
          msg.phase === "alternative"
            ? "no match"
            : miss
              ? "misunderstood"
              : (msg.phase ?? "other"),
        repeated: !!miss?.repeated,
        adaptation: verified(adapted, msg) ? adapted.kind : undefined,
      };
    },
  };
}
export type Metric = ReturnType<ReturnType<typeof turnMeter>["snapshot"]>;
export function summarize(rows: Metric[]) {
  const times = rows.map((r) => r.latencyMs).sort((a, b) => a - b);
  const percentile = (p: number) =>
    times[Math.ceil(times.length * p) - 1] ?? null;
  const attempted = rows.filter((r) => r.requests > 0);
  const failures = attempted.filter((r) => r.fallback);
  const sum = (
    key: "requests" | "input" | "output" | "reports" | "latencyMs",
  ) => rows.reduce((n, r) => n + r[key], 0);
  const counts = (items: Metric[], key: (r: Metric) => string) =>
    Object.fromEntries(
      Object.entries(Object.groupBy(items, key)).map(([k, v]) => [
        k,
        v?.length,
      ]),
    );
  return {
    turns: rows.length,
    latencyMs: {
      mean: rows.length ? Math.round(sum("latencyMs") / rows.length) : null,
      p50: percentile(0.5),
      p95: percentile(0.95),
    },
    provider: {
      attemptedTurns: attempted.length,
      requests: sum("requests"),
      fallbacks: failures.length,
      fallbackRate: attempted.length
        ? failures.length / attempted.length
        : null,
      reasons: counts(failures, (r) => r.provider),
    },
    tokens: {
      input: sum("input"),
      output: sum("output"),
      completeReports: sum("reports"),
    },
    outcomes: counts(rows, (r) => r.outcome),
    difficulties: counts(
      rows.filter((r) =>
        ["misunderstood", "no match", "blocked", "clarify"].includes(r.outcome),
      ),
      (r) => r.intent + " / " + r.outcome,
    ),
    repeated: counts(
      rows.filter((r) => r.repeated),
      (r) => r.intent + " / " + r.outcome,
    ),
    adaptations: counts(
      rows.filter((r) => r.adaptation),
      (r) => r.adaptation!,
    ),
  };
}
