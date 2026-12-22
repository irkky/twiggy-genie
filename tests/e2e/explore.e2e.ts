import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
test("Open the playground, call MCP, browse and navigate back", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".dish").first().waitFor();
  await page.getByText("MCP Playground").click();
  await page.getByText("Generate token").click();
  await page.getByRole("combobox", { name: "Tool" }).selectOption("get_menu");
  await page.getByText("Run tool").click();
  await expect(page.locator("pre")).toContainText("D0001");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Explore", exact: true }).click();
  await page.getByPlaceholder("Search for dishes or restaurants").fill("D0001");
  await expect(page.locator(".dish")).toHaveCount(1);
  await page.locator(".dish").click();
  await expect(page.getByRole("dialog")).toContainText("Mysore Masala Dosa");
  await page.keyboard.press("Escape");
  await page.goBack();
  await expect(page.locator(".hero")).toBeVisible();
  await page.locator(".avatar").click();
  await page.getByText("Dark appearance").click();
  await page.keyboard.press("Escape");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(axe.violations.map((x) => x.id)).toEqual([]);
  await page.locator(".avatar").click();
  await page.getByText("Light appearance").click();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 995 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator(".hero").click();
  await page.screenshot({ path: ".local/mobile-preview.png" });
});

test("Kadai Paneer uses the reviewed photo", async ({ page }) => {
  await page.goto("/");
  await page.locator(".dish").first().waitFor();
  await page.getByRole("button", { name: "Explore", exact: true }).click();
  const search = page.getByPlaceholder("Search for dishes or restaurants");
  await search.fill("Kadai Paneer");
  const dish = page
    .locator(".dish")
    .filter({ hasText: "Kadai Paneer" })
    .first();
  const img = dish.locator("img");
  await expect(img).toHaveAttribute("src", /12737816\.jpg/);
  await expect
    .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);
  await dish.click();
  await expect(page.getByRole("dialog").locator(".photoCredit a")).toHaveText(
    "dhiraj jain",
  );
  await page.keyboard.press("Escape");
});
test("a failed image leaves the dish usable", async ({ page }) => {
  await page.route("**/*", (route) =>
    route.request().resourceType() === "image"
      ? route.abort()
      : route.continue(),
  );
  await page.goto("/");
  await page.locator(".dish").first().waitFor();
  await page.getByRole("button", { name: "Explore", exact: true }).click();
  await page.getByPlaceholder("Search for dishes or restaurants").fill("D0001");
  await expect(page.locator(".dish .noPhoto")).toBeVisible();
  await page.locator(".dish").click();
  await expect(page.getByRole("dialog")).toContainText("Mysore Masala Dosa");
});
