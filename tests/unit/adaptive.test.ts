import { expect, it } from "vitest";
import {
  recall,
  remember,
} from "../../src/backend/application/agent/adaptation";
import {
  turnMeter,
  summarize,
} from "../../src/backend/application/agent/metrics";
import {
  expire,
  freshness,
  type State,
} from "../../src/backend/application/agent/state";
import { parseTurn } from "../../src/backend/application/nlu/parse";
import { resolveTurn } from "../../src/backend/application/nlu/understand";
import { ProviderFailure } from "../../src/backend/application/nlu/contract";
import type { Message } from "../../src/shared/types/message";
const unclear: Message = {
  role: "assistant",
  phase: "clarify",
  text: "Please clarify",
};
const ctx = { cart: [], city: "Pune" };
async function missed(text = "crispylicious", s: State = {}) {
  const turn = await resolveTurn(parseTurn(text), ctx);
  const next: State = { city: ctx.city };
  remember(s, next, turn, unclear, undefined, 0);
  return { turn, next };
}
it("scopes explicit repairs to a recent, uninterrupted miss", async () => {
  const { next, turn } = await missed();
  expect(JSON.stringify(next)).not.toContain(turn.original);
  for (const phrase of [
    "I meant dosa",
    "mera matlab dosa tha",
    "मेरा मतलब dosa था",
  ]) {
    expect(recall(phrase, next, 1)?.dish).toBe("dosa");
  }
  for (const state of [
    expire(next, "Delhi", 2),
    { ...next, pending: "pending" },
    { ...next, edit: { request: "replace", ids: [], version: 1 } },
  ]) {
    expect(recall("I meant dosa", state, 1)).toBeUndefined();
  }
  expect(recall("I meant dosa", next, freshness)).toBeUndefined();
  for (const phrase of [
    "I meant confirm",
    "I meant dosa and checkout",
    "I meant dosa under 100",
    "dosa",
  ]) {
    expect(recall(phrase, next, 1)).toBeUndefined();
  }
  const attempt = recall("I meant dosa", next, 1);
  const failed: State = {};
  remember(
    next,
    failed,
    turn,
    { ...unclear, phase: "alternative" },
    attempt,
    2,
  );
  expect(failed.learning).toBeUndefined();
});
it("tracks repeated misses without treating multiword requests as aliases", async () => {
  const { next } = await missed("flurbled garplex");
  const again = await missed("flurbled garplex", next);
  expect(again.next.learning?.miss).toMatchObject({
    learnable: false,
    repeated: true,
  });
  expect(recall("I meant dosa", again.next, 1)).toBeUndefined();
  expect(
    (await missed("crispylicious", next)).next.learning?.miss?.repeated,
  ).toBe(false);
});
it("counts reported usage across retries and separates skipped calls from outages", async () => {
  const { turn, next } = await missed();
  const local = turnMeter().snapshot(
    { turn, adapted: undefined },
    next,
    unclear,
  );
  expect(summarize([local]).provider.fallbackRate).toBeNull();
  expect(summarize([]).latencyMs.p95).toBeNull();
  const meter = turnMeter();
  const failed = await resolveTurn(
    parseTurn("crispylicious"),
    ctx,
    async () => {
      meter.request();
      throw new ProviderFailure("timeout");
    },
  );
  const fallback = meter.snapshot(
    { turn: failed, adapted: undefined },
    next,
    unclear,
  );
  const other = turnMeter();
  other.request();
  other.observe({ input: 120, output: 10 });
  other.observe({ input: 100, output: 5 });
  other.observe({ input: -1, output: NaN });
  const accepted = other.snapshot(
    {
      turn: { ...turn, provider: "accepted", source: "hybrid" },
      adapted: undefined,
    },
    {},
    unclear,
  );
  const report = summarize([
    { ...fallback, latencyMs: 20 },
    { ...local, latencyMs: 1 },
    { ...accepted, latencyMs: 5 },
  ]);
  expect(report).toMatchObject({
    provider: { attemptedTurns: 2, fallbackRate: 0.5, reasons: { timeout: 1 } },
    tokens: { input: 220, output: 15, completeReports: 2 },
    latencyMs: { p50: 5, p95: 20 },
  });
  expect(JSON.stringify(fallback)).not.toContain(turn.original);
  expect(JSON.stringify(fallback)).not.toContain(next.learning!.miss!.key);
});
