import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
test("desktop and mobile", async ({ page }) => {
  mkdirSync(".local", { recursive: true });
  page.on("pageerror", (e) => console.log(e.message.slice(0, 300)));
  page.on("response", (r) => {
    if (r.status() >= 400) console.log(r.status(), r.url().slice(0, 120));
  });
  await page.goto("/");
  await page.locator(".dish").first().waitFor({ timeout: 30000 });
  await page.waitForTimeout(650);
  for (const width of [1440, 390, 320, 375, 768, 1024, 1366, 1920]) {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 980 });
    await page.waitForTimeout(220);
    if (width === 1440 || width === 390 || width === 1024)
      await page.screenshot({
        path: ".local/" + width + ".png",
        fullPage: true,
      });
    expect
      .soft(await page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
  }
  await expect(page.locator(".dish").first()).toBeVisible();
  const a = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  console.log(
    a.violations.map((x) => [x.id, x.nodes.slice(0, 2).map((n) => n.target)]),
  );
  expect(a.violations).toHaveLength(0);
});
