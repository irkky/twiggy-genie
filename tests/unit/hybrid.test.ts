import { afterEach, expect, it, vi } from "vitest";
import { understand } from "../../src/backend/application/nlu/understand";
import { ProviderFailure } from "../../src/backend/application/nlu/contract";
import {
  safeInvitation,
  replyLanguage,
} from "../../src/backend/application/agent/wording";
import { groqRequest } from "../../src/backend/infrastructure/ai/groq-request";

const context = { city: "Pune", cart: [] };
const hint = { query: "", cuisine: "", ambiguous: false };
afterEach(() => {
  vi.restoreAllMocks();
});

it.each([
  ["I'm broke, what can I eat?", "value", "en"],
  ["I am in a hurry, suggest something", "quick", "en"],
  ["Kuch ghar jaisa", "comfort", "hinglish"],
  ["Pet bhar ke khana hai", "hearty", "hinglish"],
  ["कुछ चटपटा चाहिए", "tangy", "hi"],
  ["मुझे भूख लगी है", "ideas", "hi"],
] as const)(
  "keeps a local reading of %s during an outage",
  async (text, craving, lang) => {
    const result = await understand({ text, context }, async () => {
      throw new ProviderFailure("timeout");
    });
    expect(result).toMatchObject({
      primary: "search",
      craving,
      validation: "valid",
      failure: "timeout",
    });
    expect(result.objectives).toHaveLength(1);
    expect(replyLanguage(text)).toBe(lang);
  },
);
it("treats a quoted price as a cap, not a portion count", async () => {
  const provider = vi.fn();
  const r = await understand(
    { text: "What can I get for ₹300?", context },
    provider,
  );
  expect(r.limits.amount).toBe(300);
  expect(r.action.quantity).toBeUndefined();
  expect(r.validation).toBe("valid");
  expect(provider).not.toHaveBeenCalled();
});
it("requires evidence for new moods and prioritizes named dishes", async () => {
  const text = "I'm hungry for momos";
  const r = await understand({ text, context }, async () => ({
    ...hint,
    query: "momos",
    craving: "ideas",
    evidence: "hungry",
  }));
  expect(r.inferred?.query).toBe("momos");
  expect(r.craving).toBeUndefined();
  expect((await understand({ text, context })).validation).toBe("clarify");
  const ungrounded = await understand(
    { text: "I need a pick me up", context },
    async () => ({ ...hint, craving: "quick", evidence: "in a rush" }),
  );
  expect(ungrounded.provider).toBe("ungrounded");
  expect(ungrounded.craving).toBeUndefined();
});
it("keeps time qualifiers on searches without collapsing deferred orders", async () => {
  expect(
    (
      await understand({
        text: "Something comforting after a long day",
        context,
      })
    ).objectives,
  ).toHaveLength(1);
  expect(
    (await understand({ text: "Order dosa after work", context })).validation,
  ).not.toBe("valid");
});
it("rejects invented facts, wrong scripts and actions around the dish slot", () => {
  expect(safeInvitation("Aaj {pick} ho jaye?", "hinglish")).toBeTruthy();
  expect(safeInvitation("क्या आप {pick} आज़माना चाहेंगे?", "hi")).toBeTruthy();
  expect(safeInvitation("How does {pick} sound?", "hinglish")).toBeUndefined();
  expect(safeInvitation("Aaj {pick} हो जाए?", "hinglish")).toBeUndefined();
  for (const s of [
    "How about {pick} at Burger Hut?",
    "Add {pick} to cart?",
    "{pick} or {pick}?",
    "{pick} is safe?",
    "Try {pick} for ₹10?",
    "<i>{pick}</i>?",
    "Order confirmed!",
    "How about dosa?",
  ])
    expect(safeInvitation(s, "en")).toBeUndefined();
});

it.each([
  [
    { statusCode: 429, responseHeaders: { "retry-after": "15" } },
    "rate limited",
  ],
  [{ statusCode: 401 }, "authentication"],
  [{ statusCode: 404 }, "model unavailable"],
  [{ statusCode: 400 }, "request rejected"],
  [{ name: "TimeoutError" }, "timeout"],
] as const)(
  "classifies errors without leaking details or retrying %o",
  async (details, code) => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const run = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error("private prompt"), details));
    await expect(groqRequest("interpret", run)).rejects.toMatchObject({ code });
    expect(run).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(
      JSON.stringify({ event: "groq.interpret", code, attempt: 1 }),
    );
  },
);
it("shares a deadline and retries a transient failure at most once", async () => {
  const err = { statusCode: 503, responseHeaders: { "retry-after": "0" } };
  const run = vi.fn().mockRejectedValueOnce(err).mockResolvedValueOnce("ok");
  expect(await groqRequest("reply", run, 2500)).toBe("ok");
  expect(run.mock.calls[0][0]).toBe(run.mock.calls[1][0]);
  const log = vi.spyOn(console, "warn").mockImplementation(() => {});
  const failing = vi.fn().mockRejectedValue(err);
  await expect(groqRequest("interpret", failing, 2500)).rejects.toMatchObject({
    code: "service unavailable",
  });
  expect(failing).toHaveBeenCalledTimes(2);
  expect(log).toHaveBeenCalledOnce();
});

it("retries a missing tool call once with the reduced interpretation request", async () => {
  const run = vi
    .fn()
    .mockRejectedValueOnce(
      Object.assign(
        new Error("Tool choice is required, but model did not call a tool"),
        { statusCode: 400 },
      ),
    )
    .mockResolvedValueOnce(hint);
  expect(await groqRequest("interpret", run, 2500)).toEqual(hint);
  expect(run.mock.calls.map(([, attempt]) => attempt)).toEqual([1, 2]);
});

it("leaves fully specified spicy orders on the local path", async () => {
  const provider = vi.fn();
  const turn = await understand({ text: "Add spicy dosa", context }, provider);
  expect(turn.primary).toBe("add");
  expect(turn.validation).toBe("valid");
  expect(provider).not.toHaveBeenCalled();
});
