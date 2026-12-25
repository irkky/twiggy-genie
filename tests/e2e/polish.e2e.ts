import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("keyboard access, empty screens and theme-aware navigation", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".dish").first().waitFor();
  await page.keyboard.press("Tab");
  await expect(page.getByText("Skip to main content")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
  const profile = page.locator(".avatar");
  await profile.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(profile).toBeFocused();
  await page.getByRole("button", { name: "Orders", exact: true }).click();
  await expect(page.getByText("No orders yet")).toBeVisible();
  await page.getByText("Browse the menu").click();
  await page
    .getByPlaceholder("Search for dishes or restaurants")
    .fill("nomatchzzzzz");
  await expect(page.getByText("No dishes found")).toBeVisible();
  await page.getByText("Reset filters").click();
  await expect(page.locator(".dish").first()).toBeVisible();
  await page.getByRole("button", { name: "Toggle dark mode" }).click();
  await page.getByRole("button", { name: "Group", exact: true }).click();
  await expect(page.getByText("Host a group")).toBeVisible();
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 850 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(result.violations.map((v) => [v.id, v.nodes[0]?.target])).toEqual([]);
});

test("loading, retry and dismissible cart errors", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/api/bootstrap",
    async (route) => {
      await gate;
      await route.fulfill({ status: 503, json: { error: "Cart offline" } });
    },
    { times: 1 },
  );
  await page.goto("/");
  await expect(page.getByLabel("Loading cart")).toBeVisible();
  release();
  await expect(page.locator("main").getByRole("alert")).toHaveText(
    "Cart offline",
  );
  await page.getByText("Retry", { exact: true }).click();
  await expect(page.locator(".dish").first()).toBeVisible();
  await page.route(
    "**/api/tool/add_to_cart",
    (route) =>
      route.fulfill({ status: 503, json: { error: "Try again later" } }),
    { times: 1 },
  );
  await page.locator(".add").first().click();
  await expect(page.locator(".notice").getByRole("alert")).toHaveText(
    "Try again later",
  );
  await page.locator(".avatar").click({ trial: true, timeout: 2000 });
  await page.getByLabel("Dismiss notification").click();
  await expect(page.locator(".notice")).toHaveCount(0);
});
