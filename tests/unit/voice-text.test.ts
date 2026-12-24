import { expect, it } from "vitest";
import {
  appendSpeech,
  dishSuggestion,
  incomplete,
  spokenText,
} from "../../src/frontend/features/chat/voice-text";
it.each([
  ["mujhe kadhai panir dikhao", "mujhe kadai paneer dikhao"],
  ["show me pan ear under ₹300", "show me paneer under ₹300"],
  ["paAni poori", "pani puri"],
  ["मुझे बिरियानी दिखाओ", "मुझे बिरयानी दिखाओ"],
  ["show me dossaa within 25 minutes", "show me dosa within 25 minutes"],
  ["gulab jam moon", "gulab jamun"],
  ["two biryni please", "two biryani please"],
])("offers only a dish correction for %s", (before, after) => {
  expect(dishSuggestion(before)?.text).toBe(after);
});
it.each([
  "confirm",
  "no panir",
  "add panir",
  "order paani poori",
  "show panir without peanuts",
  "panir mat",
  "cancel",
  "हाँ",
  "मुझे बिना पनीर के",
  "dosa",
  "sushi",
  "panir sushi",
  "panir kar do",
])("keeps the raw wording of %s", (text) => {
  expect(dishSuggestion(text)).toBeUndefined();
});
it("keeps constraints and actions across recordings", () => {
  expect(dishSuggestion("panir", "order")).toBeUndefined();
  expect(appendSpeech("two dosa under...", "300, no peanuts")).toBe(
    "two dosa under 300, no peanuts",
  );
  expect(appendSpeech("मुझे कुछ।", "तीखा चाहिए")).toBe("मुझे कुछ तीखा चाहिए");
  expect(appendSpeech("no peanuts", "under 200")).toBe("no peanuts under 200");
  expect(appendSpeech("unfinished ", "")).toBe("unfinished ");
});
it.each([
  "dosa under.",
  "I want to order",
  "biryani without",
  "मैं चाहता हूँ बिना",
  "mujhe kuch",
  "masala dosa aur",
  "actually…",
])("flags an unfinished utterance %s", (text) =>
  expect(incomplete(text)).toBe(true),
);
it.each([
  "no",
  "yes",
  "stop",
  "under 200",
  "Where is my order?",
  "confirm order",
  "डोसा तीन सौ रुपये के अंदर",
  "pani puri dikhao",
  "मुझे डोसा चाहिए",
])("recognizes a complete phrase %s", (text) =>
  expect(incomplete(text)).toBe(false),
);
it("verbalizes catalogue shorthand while preserving prices and times", () => {
  expect(spokenText("2 × Dosa · ₹1,250, ETA 20–30 min · 4.7/5", false)).toBe(
    "2 portions of Dosa, 1250 rupees, estimated delivery time 20 to 30 minutes, 4.7 out of 5",
  );
  expect(spokenText("डोसा ₹150 · 4.5/5", true)).toBe("डोसा 150 रुपये, 5 में से 4.5");
});
