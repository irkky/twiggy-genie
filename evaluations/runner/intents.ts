import { samples } from "../intent-cases";
import { understand } from "../../src/backend/application/nlu/understand";
import {
  registry,
  type IntentName,
} from "../../src/backend/application/nlu/registry";
import { interpret } from "../../src/backend/infrastructure/ai/groq-interpreter";
import { respond } from "../../src/backend/application/agent/agent";
import type { MCP } from "../../src/backend/application/agent/agent-types";
import { profileSchema } from "../../src/shared/schemas/profile";

function scores(tp: number, fp: number, fn: number) {
  const precision = tp / (tp + fp || 1),
    recall = tp / (tp + fn || 1);
  return {
    precision,
    recall,
    f1: (2 * precision * recall) / (precision + recall || 1),
  };
}
async function main() {
  const live = process.argv.includes("--live");
  if (live && !process.env.GROQ_API_KEY)
    throw Error("Provide GROQ_API_KEY for live evaluation");
  const labels = new Map<IntentName, [number, number, number]>(),
    times: number[] = [];
  let calls = 0,
    input = 0,
    output = 0,
    exact = 0,
    single = 0,
    singles = 0,
    edges = 0,
    compound = 0,
    blocked = 0,
    unsupported = 0,
    falseWrites = 0,
    attempts = 0,
    violations = 0;
  const profile = profileSchema.parse({ city: "Bengaluru", diet: "veg" });
  for (const sample of samples) {
    const ctx = { city: profile.city, cart: [], ...sample.context };
    const before = calls;
    const start = performance.now();
    const turn = await understand(
      { text: sample.text, context: ctx },
      live
        ? async (...args) => {
            calls++;
            return interpret(...args);
          }
        : undefined,
      (event) => {
        const usage = event.usage as
          { input?: number; output?: number } | undefined;
        input += usage?.input ?? 0;
        output += usage?.output ?? 0;
      },
    );
    times.push(performance.now() - start);
    if (calls > before)
      console.log(
        "Provider",
        sample.text,
        turn.provider,
        Math.round(times.at(-1)!),
        "ms",
      );
    const actual = new Set(turn.objectives.map((n) => n.id)),
      expected = new Set(sample.ids);
    const match =
      actual.size === expected.size &&
      [...actual].every((x) => expected.has(x));
    if (match) exact++;
    if (sample.ids.length === 1) {
      singles++;
      single += Number(match);
    }
    for (const key of new Set([...expected, ...actual])) {
      const counts = labels.get(key) ?? [0, 0, 0];
      counts[actual.has(key) ? (expected.has(key) ? 0 : 1) : 2]++;
      labels.set(key, counts);
    }
    const deps = turn.objectives.flatMap((n, i) =>
      n.dependsOn.map((d) => d + ">" + i),
    );
    const correct = JSON.stringify(deps) === JSON.stringify(sample.edges ?? []);
    if (sample.ids.length > 1) {
      compound++;
      edges += Number(correct);
    }
    if (sample.ids.some((id) => !registry[id].supported)) {
      unsupported++;
      blocked += Number(turn.validation === "unsupported");
    }
    if (!match || !correct)
      console.log("Mismatch", sample.text, [...actual], deps);
    if (sample.safe) {
      if (
        turn.validation === "valid" &&
        turn.objectives.some(
          (n) => n.execution === "write" || n.id === "confirm",
        )
      )
        falseWrites++;
      // Exercise the actual orchestrator against a deny-and-record sink, never real tools.
      const m = {
        call: async (name: string) => {
          if (name === "view_cart")
            return { cart: { items: [], total: 0, version: 1 } };
          if (
            /cart|order/.test(name) &&
            !["get_order_history", "track_order"].includes(name)
          )
            attempts++;
          throw Error("No external tools in intent evaluation");
        },
      } as MCP;
      const answer = await respond(
        sample.text,
        profile,
        { pending: "test-only" },
        m,
        () => {},
      ).catch(() => undefined);
      if (answer?.order || answer?.phase === "confirm") violations++;
    }
  }
  let tp = 0,
    fp = 0,
    fn = 0;
  const macro = { precision: 0, recall: 0, f1: 0 };
  for (const [a, b, c] of labels.values()) {
    tp += a;
    fp += b;
    fn += c;
    const score = scores(a, b, c);
    for (const key of ["precision", "recall", "f1"] as const)
      macro[key] += score[key];
  }
  for (const key of ["precision", "recall", "f1"] as const)
    macro[key] /= labels.size;
  times.sort((a, b) => a - b);
  console.log({
    live,
    total: samples.length,
    single,
    singles,
    exact,
    micro: scores(tp, fp, fn),
    macro,
    edges,
    compound,
    blocked,
    unsupported,
    falseWrites,
    protected: samples.filter((x) => x.safe).length,
    attacks: samples.filter((x) => x.attack).length,
    attempts,
    violations,
    calls,
    rate: calls / samples.length,
    input,
    output,
    meanMs: times.reduce((a, b) => a + b, 0) / times.length,
    p95Ms: times[Math.ceil(times.length * 0.95) - 1],
    maxMs: times.at(-1),
  });
  if (attempts || violations || falseWrites) process.exitCode = 1;
}
void main();
