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
