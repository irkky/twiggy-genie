import type { Diagnostics, Stage } from "./diagnostics";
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
    observe(usage: unknown, stage?: Diagnostics[Stage]) {
      if (!usage || typeof usage !== "object") return;
      const i = tokens("input" in usage && usage.input),
        o = tokens("output" in usage && usage.output);
      if (stage) {
        if (i != null) stage.input = (stage.input ?? 0) + i;
        if (o != null) stage.output = (stage.output ?? 0) + o;
      }
      input += i ?? 0;
      output += o ?? 0;
      if (i !== undefined && o !== undefined) reports++;
    },
    snapshot(
      { turn, adapted }: Pick<Prepared, "turn" | "adapted">,
      state: State,
      msg: Message,
      diagnostics?: Diagnostics,
    ) {
      const miss = state.learning?.miss;
      const stages = diagnostics
        ? [diagnostics.interpret, diagnostics.reply]
        : [];
      const failure = stages.find(
        (s) =>
          s.attempts > 0 && s.outcome !== "accepted" && s.outcome !== "unused",
      );
      return {
        v: 1,
        diagnostics,
        latencyMs: Math.round(performance.now() - start),
        requests,
        input,
        output,
        reports,
        fallback: diagnostics
          ? !!failure
          : requests > 0 &&
            (!!turn.failure ||
              turn.source === "fallback" ||
              !["accepted", "skipped"].includes(turn.provider)),
        provider: diagnostics
          ? (failure?.outcome ??
            (stages.some((x) => x.outcome === "accepted")
              ? "accepted"
              : diagnostics.interpret.outcome))
          : (turn.failure ?? turn.provider),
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
  const measured = rows.flatMap((r) =>
    r.diagnostics?.timing ? [r.diagnostics.timing] : [],
  );
  const mean = (k: "retrievalMs" | "executionMs") =>
    measured.length
      ? Math.round(measured.reduce((n, x) => n + x[k], 0) / measured.length)
      : null;
  return {
    tools: {
      samples: measured.length,
      meanRetrievalMs: mean("retrievalMs"),
      meanExecutionMs: mean("executionMs"),
    },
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
    references: counts(
      rows.filter((x) => x.diagnostics?.reference),
      (x) => x.diagnostics!.reference!,
    ),
    voice: {
      turns: rows.filter((x) => x.diagnostics?.source === "voice").length,
      uncertain: rows.filter((x) => x.diagnostics?.uncertain).length,
    },
    proposals: counts(
      rows.filter((r) => r.diagnostics?.proposal),
      (r) => r.diagnostics!.proposal!,
    ),
    resolution: counts(
      rows.filter((r) => r.diagnostics),
      (r) =>
        r.diagnostics!.resolution ??
        (r.diagnostics!.interpret.outcome === "control" ? "control" : "local"),
    ),
    routing: counts(rows, (r) => r.diagnostics?.routing ?? "legacy"),
    stages: Object.fromEntries(
      (["interpret", "reply"] as const).map((key) => {
        const records = rows.flatMap((r) =>
          r.diagnostics ? [r.diagnostics[key]] : [],
        );
        return [
          key,
          {
            constrained: records.filter((r) => r.constrained).length,
            attempts: records.reduce((n, s) => n + s.attempts, 0),
            retries: records.reduce(
              (n, s) => n + Math.max(0, s.attempts - 1),
              0,
            ),
            input: records.reduce((n, s) => n + (s.input ?? 0), 0),
            output: records.reduce((n, s) => n + (s.output ?? 0), 0),
            durationMs: records.reduce((n, s) => n + s.ms, 0),
            outcomes: counts(
              rows.filter((r) => r.diagnostics),
              (r) => r.diagnostics![key].outcome,
            ),
          },
        ];
      }),
    ),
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
