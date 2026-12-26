import { it, expect } from "vitest";
import { parseTurn } from "../../src/backend/application/nlu/parse";
import { orderEvidence } from "../../src/backend/application/nlu/selection";
import { readJson } from "../../src/frontend/services/api-client";

it.each([
  "Show me idli instead",
  "Find dosa instead",
  "Suggest dessert instead",
])("keeps %s read only", (text) => {
  const parsed = parseTurn(text);
  expect(parsed.action.swap).toBe(false);
  expect(parsed.action.edit).toBe(false);
  expect(orderEvidence(text)).toBeUndefined();
});
it.each([
  "actually just two?",
  "not actually just one",
  "actually only 3 if cheap",
  "actually only ₹200",
])("never extracts an edit from %s", (text) =>
  expect(orderEvidence(text)).toBeUndefined(),
);
it.each([
  [401, "Session expired"],
  [429, "Too many requests"],
  [502, "Couldn’t reach Genie"],
] as const)("hides non-JSON errors for %i", async (status, message) => {
  await expect(
    readJson(new Response("<h1>internal details</h1>", { status })),
  ).rejects.toThrow(message);
});
