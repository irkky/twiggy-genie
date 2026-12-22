import { readdirSync, readFileSync } from "node:fs";
import sharp from "sharp";
import { expect, it } from "vitest";
import dishes from "../../data/original/dishes.json";
import photos from "../../data/food-images.json";
import { base, photo, photoCredit } from "../../src/frontend/utils/food-images";

it("maps every dish to a credited file and keeps distinct dish families separate", () => {
  const missing = dishes.filter((d) => !photo(d));
  expect(missing).toEqual([]);
  const families = new Set(dishes.map(base));
  expect(new Set([...families].map((name) => photo({ name }))).size).toBe(
    families.size,
  );
  const used = new Set(dishes.map((d) => photo(d)?.split("/").pop()));
  expect(used).toEqual(new Set(readdirSync("public/food")));
  expect(used.size).toBe(Object.keys(photos).length);
});
it("uses reviewed dish and variant photos without guessing from partial names", () => {
  expect(photo({ name: "Kadai Paneer (Combo)" })).toBe("/food/12737816.jpg");
  expect(photo({ name: "Kadai Paneer" })).not.toBe(
    photo({ name: "Paneer Butter Masala" }),
  );
  expect(photo({ name: "Vada Pav (Combo)" })).not.toBe(
    photo({ name: "Vada Pav" }),
  );
  expect(photo({ name: "Veg Thali (Coastal) (Regular)" })).toBe(
    "/food/32797056.jpg",
  );
  expect(photo({ name: "Paneer" })).toBeUndefined();
  expect(photo({ name: "constructor" })).toBeUndefined();
});
it("decodes every local photograph and checks the credit register", async () => {
  const register = readFileSync("docs/reports/IMAGE_CREDITS.md", "utf8");
  for (const name of Object.keys(photos)) {
    const credit = photoCredit({ name })!;
    expect(register).toContain(
      "[" + credit.photographer + "](" + credit.source + ")",
    );
    if (credit.license) expect(register).toContain(credit.license);
    const file = sharp("public" + photo({ name }));
    expect((await file.metadata()).format).toBe("jpeg");
    await file.resize(64).toBuffer();
  }
});
