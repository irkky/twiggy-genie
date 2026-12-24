import { expect, test } from "@playwright/test";

test("new users get localised, read-only quick replies and city weather", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/weather?city=Bengaluru", (r) =>
    r.fulfill({ json: { weather: "rain" } }),
  );
  await page.goto("/");
  await expect(page.locator(".hero")).toContainText("Rainy · Bengaluru");
  await expect(page.locator(".hero a")).toHaveText("Open-Meteo");
  await expect(page.getByRole("button", { name: "My favourites" })).toHaveCount(
    0,
  );
  const budget = page.getByRole("button", { name: "Up to ₹300" });
  const input = page.getByLabel("Message Genie");
  await input.fill("unfinished");
  await expect(budget).toBeDisabled();
  await input.clear();
  await budget.click();
  await expect(page.locator(".assistant .dish")).toHaveCount(3);
  await page.getByRole("button", { name: "Cheapest" }).click();
  await expect(page.locator(".user").last()).toHaveText("Which is cheapest?");
  await expect(page.getByLabel("Send message")).toBeEnabled();
  await expect(page.getByLabel("Open cart")).toHaveText("");
  await page.getByRole("button", { name: "New chat" }).click();
  await page.getByLabel("Switch to Hindi").click();
  await page.getByRole("button", { name: "हल्का खाना" }).click();
  await expect(page.locator(".assistant .dish").first()).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
