import { expect, it } from "vitest";
import { quoteOffer } from "../../src/shared/offers";
import { feedback } from "../../src/shared/schemas/order";
it("enforces offer thresholds, rounding and caps", () => {
  expect(quoteOffer("GENIE10", 249)).toBeUndefined();
  expect(quoteOffer("GENIE10", 259)?.discount).toBe(25);
  expect(quoteOffer("GENIE10", 800)?.discount).toBe(50);
  expect(quoteOffer("FLAT60", 599)).toBeUndefined();
  expect(quoteOffer("FLAT60", 600)?.discount).toBe(60);
  expect(quoteOffer("unknown", 800)).toBeUndefined();
});
it("only accepts bounded order feedback", () => {
  for (const rating of [0, 1.5, 6])
    expect(feedback.safeParse({ rating }).success).toBe(false);
  expect(
    feedback.safeParse({ rating: 5, comment: "a".repeat(301) }).success,
  ).toBe(false);
  expect(feedback.parse({ rating: 5, comment: " nice " })).toEqual({
    rating: 5,
    comment: "nice",
  });
});
