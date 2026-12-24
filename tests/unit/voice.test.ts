import { it, expect, afterEach, vi } from "vitest";
import {
  hindiRequest,
  hindiReply,
} from "../../src/backend/application/agent/hindi";
import { transcribe } from "../../src/backend/infrastructure/ai/transcribe";
import { preferences } from "../../src/backend/application/agent/preferences";
import type { State } from "../../src/backend/application/agent/agent-types";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("understands spoken amounts, delivery time and allergen exclusions", () => {
  const state: State = {};
  preferences(
    hindiRequest("तीन सौ रुपये से कम में शाकाहारी खाना ३० मिनट में बिना मूंगफली के"),
    state,
  );
  expect(state.cap).toBe(299);
  expect(state.filters).toMatchObject({
    diet: "veg",
    max_eta: 30,
    exclude_allergens: ["peanut"],
  });
});
it("requires an explicit confirmation and handles negation", () => {
  expect(hindiRequest("हाँ।")).toBe("yes");
  expect(hindiRequest("हाँ लेकिन ऑर्डर मत करो")).toBe("no");
  expect(hindiRequest("मेरा कार्ट दिखाओ")).toBe("show cart");
  expect(hindiRequest("सबसे महंगा कौन सा है")).toContain("most expensive");
  expect(hindiRequest("इसे कार्ट में जोड़ दो")).toBe("add that");
  expect(hindiRequest("मेरा ऑर्डर रद्द कर दो")).toBe("cancel my order");
  expect(hindiRequest("क्या मेरा ऑर्डर रद्द कर सकते हो")).not.toBe(
    "cancel my order",
  );
  expect(
    hindiReply(
      { role: "assistant", text: "Hi! What sounds good?" },
      {},
      "hello",
    ),
  ).toContain("नमस्ते");
});
function audio(type = "audio/webm", body = "data", lang = "hi") {
  return new Request("http://localhost/api/voice?language=" + lang, {
    method: "POST",
    body,
    headers: { "content-type": type },
  });
}
it("checks audio format, size and language before forwarding", async () => {
  vi.stubEnv("GROQ_API_KEY", "test");
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  await expect(transcribe(audio("text/plain"))).rejects.toMatchObject({
    status: 415,
  });
  await expect(
    transcribe(audio("audio/webm", "x".repeat(2000001))),
  ).rejects.toMatchObject({ status: 413 });
  await expect(
    transcribe(audio("audio/webm", "hello", "fr")),
  ).rejects.toThrow();
  await expect(
    transcribe(audio("audio/wav", "RIFF0000WAVEdata0000" + "\0".repeat(128))),
  ).rejects.toMatchObject({ status: 422 });
  expect(send).not.toHaveBeenCalled();
});
it("passes the selected locale to Whisper and rejects silence", async () => {
  vi.stubEnv("GROQ_API_KEY", "test");
  const send = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ text: " नमस्ते ", segments: [{ no_speech_prob: 0.1 }] }),
    )
    .mockResolvedValueOnce(
      Response.json({ text: "yes", segments: [{ no_speech_prob: 0.99 }] }),
    );
  vi.stubGlobal("fetch", send);
  expect(await transcribe(audio())).toEqual({ text: "नमस्ते" });
  expect(send.mock.calls[0][1].body.get("language")).toBe("hi");
  await expect(transcribe(audio())).rejects.toMatchObject({ status: 422 });
});

it("uses a bounded Hinglish vocabulary prompt and marks uncertain segments for review", async () => {
  vi.stubEnv("GROQ_API_KEY", "test");
  const fetch = vi.fn().mockResolvedValue(
    Response.json({
      text: "Mujhe panir dikhao",
      segments: [{ avg_logprob: -1.3, no_speech_prob: 0.15 }],
    }),
  );
  vi.stubGlobal("fetch", fetch);
  expect(await transcribe(audio("audio/webm", "data", "en"))).toEqual({
    text: "Mujhe panir dikhao",
    review: true,
  });
  const body = fetch.mock.calls[0][1].body as FormData;
  expect(body.has("language")).toBe(false);
  expect(body.get("prompt")).toMatch(/Mujhe.*paneer.*biryani/);
  expect(body.get("prompt")).not.toMatch(/confirm|checkout|place order|\d/i);
  expect(body.get("temperature")).toBe("0");
  expect(fetch).toHaveBeenCalledOnce();
});
it("rejects a vocabulary prompt echoed back as a transcript", async () => {
  vi.stubEnv("GROQ_API_KEY", "test");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_, req) => Response.json({ text: req.body.get("prompt") })),
  );
  await expect(transcribe(audio())).rejects.toMatchObject({ status: 422 });
});
